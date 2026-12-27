// US ETFs from their SEC fund reports (Form N-PORT): holdings, countries and recent monthly returns.
export const ETFS = [
  ['VOO','Vanguard S&P 500'], ['SPY','SPDR S&P 500'], ['IVV','iShares Core S&P 500'], ['VTI','Vanguard Total US Stock Market'],
  ['QQQ','Invesco QQQ (Nasdaq-100)'], ['DIA','SPDR Dow Jones Industrial Average'], ['VT','Vanguard Total World Stock'],
  ['VXUS','Vanguard Total International Stock'], ['VEA','Vanguard Developed Markets'], ['VWO','Vanguard Emerging Markets'],
  ['IEFA','iShares Core MSCI EAFE'], ['IEMG','iShares Core Emerging Markets'], ['EFA','iShares MSCI EAFE'],
  ['VUG','Vanguard Growth'], ['VTV','Vanguard Value'], ['SCHG','Schwab US Large-Cap Growth'], ['SCHD','Schwab US Dividend Equity'],
  ['VYM','Vanguard High Dividend Yield'], ['VIG','Vanguard Dividend Appreciation'], ['JEPI','JPMorgan Equity Premium Income'],
  ['IWM','iShares Russell 2000'], ['IJH','iShares Core S&P Mid-Cap'], ['IJR','iShares Core S&P Small-Cap'],
  ['VGT','Vanguard Information Technology'], ['XLK','Technology Select Sector SPDR'], ['XLF','Financial Select Sector SPDR'],
  ['XLE','Energy Select Sector SPDR'], ['XLV','Health Care Select Sector SPDR'], ['SMH','VanEck Semiconductor'],
  ['SOXX','iShares Semiconductor'], ['ARKK','ARK Innovation'], ['BND','Vanguard Total Bond Market'], ['AGG','iShares Core US Aggregate Bond'],
];
// Older "unit trust" ETFs are not in the SEC's fund ticker list.
const TRUSTS = {SPY:'0000884394', DIA:'0001041130'};

const RENAME = {'Türkiye':'Turkey', 'Hong Kong SAR China':'Hong Kong', 'Macao SAR China':'Macao', 'Myanmar (Burma)':'Myanmar', 'Bosnia & Herzegovina':'Bosnia and Herz.'};
const regions = new Intl.DisplayNames(['en'], {type:'region'});
const countryName = code => {
  if (!/^[A-Z]{2}$/.test(code ?? '') || code === 'XX') return 'Unknown';
  const n = regions.of(code);
  return n === code ? 'Unknown' : RENAME[n] ?? n;
};
const unescape = s => s.replace(/&(amp|lt|gt|quot|apos);/g, (_, e) => ({amp:'&', lt:'<', gt:'>', quot:'"', apos:"'"}[e]));
const tag = (block, name) => block.match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1]?.trim();
const round = n => Math.round(n * 1000) / 1000;

export function parseNport(xml, classId, limit = 50) {
  const asOf = tag(xml, 'repPdDate');
  const blocks = xml.match(/<invstOrSec>[\s\S]*?<\/invstOrSec>/g);
  if (!asOf || !blocks) return null;
  const byName = new Map(), byId = new Map(), countries = {};
  for (const b of blocks) {
    const weight = Number(tag(b, 'pctVal'));
    if (!Number.isFinite(weight)) continue;
    const name = unescape(tag(b, 'name') || tag(b, 'title') || 'Unnamed');
    const country = countryName(tag(b, 'invCountry') ?? b.match(/<invCountryConditional[^>]*invCountry="(\w\w)"/)?.[1]);
    const id = b.match(/<isin value="([^"]+)"/)?.[1] ?? tag(b, 'cusip') ?? name;
    const same = byId.get(id) ?? [id, 0, name];
    same[1] += weight;
    byId.set(id, same);
    const held = byName.get(name) ?? {name, weight:0, country};
    held.weight += weight;
    byName.set(name, held);
    countries[country] = (countries[country] ?? 0) + weight;
  }
  for (const c of Object.keys(countries)) countries[c] = round(countries[c]);
  const classes = xml.match(/<monthlyTotReturn [^>]*>/g) ?? [];
  const row = classes.find(r => r.includes(`"${classId}"`)) ?? (classId ? null : classes[0]);
  const returns = [1, 2, 3].map(i => { const v = row?.match(new RegExp(`rtn${i}="([^"]*)"`))?.[1]; return v && Number.isFinite(Number(v)) ? Number(v) : null; });
  const holdings = [...byName.values()].sort((a, b) => b.weight - a.weight);
  const all = [...byId.values()].filter(x => x[1] >= 0.01).map(([id, w, name]) => [id, round(w), name]);
  return {asOf, all, count:holdings.length, returns, countries, holdings:holdings.slice(0, limit).map(h => ({...h, weight:round(h.weight)}))};
}

export function latestFiling(atom) {
  const href = atom?.match(/<filing-href>([^<]+)<\/filing-href>/)?.[1];
  return href ? href.replace(/[^/]+$/, 'primary_doc.xml') : null;
}

export async function updateEtfs({list = ETFS, mf, getText, previous, save, wait}) {
  const before = (await previous('etfs.json'))?.items;
  const known = new Map((Array.isArray(before) ? before : []).map(e => [e.ticker, e]));
  const items = [];
  for (const [ticker, name] of list) {
    const fund = mf?.data?.find(r => r[3] === ticker);
    const id = fund?.[1] ?? TRUSTS[ticker];
    const old = known.get(ticker);
    let url = null;
    if (id) {
      await wait(150);
      url = latestFiling(await getText(`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${id}&type=NPORT-P&count=10&output=atom`));
    }
    let data = null;
    if (old && (!url || old.source === url)) data = await previous(`etf/${ticker}.json`);
    if (data && !data.all && url) data = null; // written before overlap existed
    if (!data && url) {
      await wait(150);
      const parsed = parseNport((await getText(url)) ?? '', fund?.[2]);
      if (parsed) data = {ticker, name, source:url, ...parsed};
    }
    if (!data && old) data = await previous(`etf/${ticker}.json`);
    if (!data?.holdings) continue;
    await save(`etf/${ticker}.json`, data);
    items.push({ticker, name, asOf:data.asOf, source:data.source, countries:data.countries});
  }
  await save('etfs.json', {items});
  return items.length;
}
