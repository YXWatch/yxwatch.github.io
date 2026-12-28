// What a few well-known investors held in their last two quarterly reports (Form 13F).
export const FUNDS = [['0001067983', 'Berkshire Hathaway', /berkshire/i], ['0001336528', 'Pershing Square', /pershing/i], ['0001350694', 'Bridgewater Associates', /bridgewater/i]];

const unescape = s => s.replace(/&(amp|lt|gt|quot|apos);/g, (_, e) => ({amp:'&', lt:'<', gt:'>', quot:'"', apos:"'"}[e]));
const tag = (block, name) => block.match(new RegExp(`<(?:\\w+:)?${name}>([^<]*)<`))?.[1]?.trim() ?? '';

export function parseInfoTable(xml) {
  const held = new Map();
  for (const block of xml.match(/<(?:\w+:)?infoTable>[\s\S]*?<\/(?:\w+:)?infoTable>/g) ?? []) {
    if (tag(block, 'putCall')) continue; // options are left out
    const id = tag(block, 'cusip'), h = held.get(id) ?? {id, name:unescape(tag(block, 'nameOfIssuer')), value:0, shares:0};
    h.value += Number(tag(block, 'value')) || 0;
    h.shares += Number(tag(block, 'sshPrnamt')) || 0;
    held.set(id, h);
  }
  return held;
}

export function changes(now, before, limit = 25) {
  const total = [...now.values()].reduce((s, h) => s + h.value, 0);
  const holdings = [...now.values()].sort((a, b) => b.value - a.value).slice(0, limit).map(h => {
    const old = before.get(h.id);
    const change = !old ? 'new' : h.shares > old.shares * 1.005 ? 'more' : h.shares < old.shares * 0.995 ? 'less' : 'same';
    return {name:h.name, value:h.value, weight:total ? Math.round(h.value / total * 1000) / 10 : 0, change};
  });
  const sold = [...before.values()].filter(h => !now.has(h.id)).sort((a, b) => b.value - a.value).slice(0, 10).map(h => h.name);
  return {holdings, sold, count:now.size};
}

export async function updateFunds({list = FUNDS, get, getText, previous, save, wait, headers}) {
  const before = (await previous('funds.json'))?.items ?? [];
  const items = [];
  for (const [cik, name, expect] of list) {
    const old = before.find(f => f.name === name);
    await wait(150);
    const json = await get(`https://data.sec.gov/submissions/CIK${cik}.json`, {headers});
    const r = expect.test(json?.name ?? '') ? json.filings?.recent : null;
    const reports = r ? r.form.map((form, i) => ({form, i})).filter(x => x.form === '13F-HR').slice(0, 2)
      .map(({i}) => ({id:r.accessionNumber[i], date:r.filingDate[i], quarter:r.reportDate?.[i]})) : [];
    if (reports.length < 2 || old?.id === reports[0].id) { if (old) items.push(old); continue; }
    const tables = [];
    for (const report of reports) {
      const folder = `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${report.id.replaceAll('-', '')}`;
      await wait(150);
      const index = await get(`${folder}/index.json`, {headers});
      const file = index?.directory?.item?.map(x => x.name).find(x => x.endsWith('.xml') && x !== 'primary_doc.xml');
      await wait(150);
      const table = file ? parseInfoTable((await getText(`${folder}/${file}`)) ?? '') : new Map();
      tables.push(table);
    }
    if (tables.every(x => x.size)) items.push({name, id:reports[0].id, date:reports[0].date, quarter:reports[0].quarter,
      url:`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${cik}&type=13F`, ...changes(...tables)});
    else if (old) items.push(old);
  }
  await save('funds.json', {items});
  return items.length;
}

// New registrations (Form S-1) by companies that have no US ticker yet.
export function parseRegistrations(atom, listed) {
  return [...(atom ?? '').matchAll(/<entry>[\s\S]*?<\/entry>/g)].flatMap(([entry]) => {
    const title = unescape(entry.match(/<title>([^<]*)<\/title>/)?.[1] ?? '');
    const m = title.match(/^S-1 - (.*?) \((\d{10})\) \(Filer\)/);
    const date = entry.match(/<updated>(\d{4}-\d\d-\d\d)/)?.[1];
    const url = entry.match(/href="(https:\/\/www\.sec\.gov\/[^"]+)"/)?.[1];
    return m && date && url && !listed.has(m[2]) ? [{name:m[1], cik:m[2], date, url}] : [];
  });
}
