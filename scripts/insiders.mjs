// Company insiders buying or selling their own shares on the market (SEC Form 4).
const value = (block, name) => block.match(new RegExp(`<${name}>\\s*(?:<value>)?([^<]*)`))?.[1]?.trim() ?? '';
const yes = s => s === '1' || s === 'true';
const unescape = s => s.replace(/&(amp|lt|gt|quot|apos);/g, (_, e) => ({amp:'&', lt:'<', gt:'>', quot:'"', apos:"'"}[e]));

export function parseForm4(xml) {
  const owner = unescape(value(xml, 'rptOwnerName'));
  const role = unescape(value(xml, 'officerTitle')) || (yes(value(xml, 'isDirector')) ? 'Director' : yes(value(xml, 'isTenPercentOwner')) ? 'Owner of over 10%' : 'Insider');
  const sums = new Map();
  for (const block of xml.match(/<nonDerivativeTransaction>[\s\S]*?<\/nonDerivativeTransaction>/g) ?? []) {
    const type = {P:'bought', S:'sold'}[value(block, 'transactionCode')]; // awards, gifts and tax withholding are left out
    const shares = Number(value(block, 'transactionShares')), price = Number(value(block, 'transactionPricePerShare'));
    if (!type || !(shares > 0)) continue;
    const t = sums.get(type) ?? {date:value(block, 'transactionDate'), owner, role, type, shares:0, value:0, planned:yes(value(xml, 'aff10b5One'))};
    t.shares += shares;
    t.value += shares * (price || 0);
    sums.set(type, t);
  }
  return [...sums.values()].map(t => ({...t, value:Math.round(t.value)}));
}

// state: {ticker: {seen, items}}, kept between runs so each report is downloaded once. budget.left caps one run.
export async function updateInsiders({company, recent, state, getText, wait, budget, now}) {
  const since = new Date(now - 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const old = state[company.ticker] ?? {seen:[], items:[]};
  if (!recent) return old.items; // download failed: keep what we had
  const seen = new Set(old.seen), current = [], items = [...old.items];
  for (let i = 0; i < (recent?.form?.length ?? 0) && current.length < 15; i++) {
    if (recent.form[i] !== '4' || recent.filingDate[i] < since) continue;
    const id = recent.accessionNumber[i];
    current.push(id);
    if (seen.has(id) || budget.left <= 0) continue;
    budget.left--;
    const folder = `https://www.sec.gov/Archives/edgar/data/${Number(company.cik)}/${id.replaceAll('-', '')}`;
    await wait(150);
    const xml = await getText(`${folder}/${recent.primaryDocument[i].replace(/^xsl[^/]*\//, '')}`);
    if (xml === null) continue;
    seen.add(id);
    items.push(...parseForm4(xml).map(t => ({...t, id, url:`${folder}/${recent.primaryDocument[i]}`})));
  }
  const kept = items.filter(t => t.date >= since).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20);
  state[company.ticker] = {seen:current.filter(id => seen.has(id)), items:kept};
  // null: reports are still waiting to be read, so "none" would be wrong
  return !kept.length && current.some(id => !seen.has(id)) ? null : kept;
}
