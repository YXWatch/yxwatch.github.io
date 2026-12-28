const FORMS = {'8-K':'Company event','10-Q':'Quarterly report','10-K':'Annual report','6-K':'Foreign company update',
  '20-F':'Annual report','S-1':'New share registration','DEF 14A':'Shareholder meeting','NT 10-K':'Late report notice','NT 10-Q':'Late report notice'};

export const parseTickers = json => Object.values(json ?? {}).map(r => (
  {ticker:r.ticker, cik:String(r.cik_str).padStart(10,'0'), name:r.title}));

export function parseFilings(json, limit = 20) {
  const r = json?.filings?.recent;
  if (!r) return [];
  const cik = Number(json.cik);
  const out = [];
  for (let i = 0; i < r.form.length && out.length < limit; i++) {
    const label = FORMS[r.form[i]];
    if (!label) continue;
    const folder = r.accessionNumber[i].replaceAll('-','');
    out.push({form:r.form[i], label, date:r.filingDate[i], ...(r.items?.[i] ? {items:r.items[i]} : {}),
      url:`https://www.sec.gov/Archives/edgar/data/${cik}/${folder}/${r.primaryDocument[i] ?? ''}`});
  }
  return out;
}

export function parseArticles(json) {
  const items = (json?.articles ?? [])
    .filter(a => a.title && /^https?:\/\//i.test(a.url ?? ''))
    .map(a => ({title:a.title.trim(), url:a.url, source:a.domain ?? '',
      time:String(a.seendate ?? '').replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z')}))
    .sort((a,b) => b.time.localeCompare(a.time));
  const seen = new Set();
  return items.filter(a => {
    const k = a.title.toLowerCase();
    return !seen.has(k) && seen.add(k);
  });
}

// Names that are also everyday words only match with their legal suffix ("Target Corp").
const COMMON = new Set(['target','gap','block','match','visa','ford','ball','best','all','key','snap','unity','service','first','global','national','american','general','united']);
const SUFFIX = /[\s,]+(inc|corp|corporation|co|company|ltd|plc|holdings?|group|sa|nv|ag|se)\.?$|\s*\/[a-z]{2,3}\/?$/i;
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function shortName(name) {
  let n = name.trim(), prev;
  do { prev = n; n = n.replace(SUFFIX, '').replace(/\.com$/i, ''); } while (n !== prev);
  return n;
}

export function tagTickers(title, companies) {
  const found = [], used = new Set();
  for (const c of companies) {
    if (used.has(c.cik)) continue;
    const short = shortName(c.name);
    const term = short.length < 3 || COMMON.has(short.toLowerCase()) ? c.name.replace(/\.$/, '') : short;
    // Require a capital first letter so "apple pie" is not Apple.
    const m = title.match(new RegExp(`(?<![A-Za-z0-9])${escape(term)}(?![A-Za-z0-9])`, 'i'));
    if (m && m[0][0] === m[0][0].toUpperCase()) { found.push(c.ticker); used.add(c.cik); }
  }
  return found;
}

// GDELT separates punctuation with spaces ("$7 . 25B").
export const cleanTitle = t => t.replace(/(\d) \. (\d)/g, '$1.$2').replace(/ ([.,:;?!%])/g, '$1')
  .replace(/(\$\d{1,3}(?:,\d{3})*), (\d{3})\b/g, '$1,$2').replace(/\( /g, '(').replace(/ \)/g, ')')
  // Apostrophes and hyphens get split or lost too. Only clear cases are repaired: a lone " - " can be a real dash.
  .replace(/(\w) ?(['’]) ?(s|t|re|ve|ll)\b/g, '$1$2$3').replace(/\bHere (How|Why|What)\b/g, "Here's $1")
  .replace(/\b(year|quarter|month) - (end|over|to|long)\b( - )?/gi, (m, a, b, c) => `${a}-${b}${c ? '-' : ''}`);

const MARKET = /\b(stocks?|wall street|nasdaq|dow jones|s&p ?500|nyse|earnings|ipo|federal reserve|investors?|shares (of|rose|fell|jump|surge|slide|drop|gain))\b/i;
// Stock tips and opinion pieces are not news, and this site gives no advice.
const TIPS = [
  /\bstocks? to (buy|sell|hold|watch|own)\b/i, /\bshould (you|i|investors) (buy|sell|hold)\b/i, /\binvestors should\b/i,
  /\b(is|are) (a )?(screaming )?buys?\b/i, /\b(time|too late) to (buy|sell)\b/i, /^prediction\b/i,
  /\b(could|will) be worth\b/i, /\bif you (buy|bought|invest)/i, /\b(turned|invested today).*\$|\$[\d,]+ invested\b/i,
  /\b\d+ .*(dividend|growth|value|top|monster|best|ai)\b.*\bstocks?\b/i, /\b(top|best|monster|value|millionaire[- ]maker) .*stocks?\b/i,
  /\bstocks? (is|are) likely to\b/i, /\bshare tips\b/i, /\bstock\b.*what to expect\b/i, /\bdividend (stocks?|kings?)\b/i, /\bstocks? .*(historically )?cheap\b/i,
];

export const isMarketNews = a => !TIPS.some(r => r.test(a.title)) && (a.tickers.length > 0 || MARKET.test(a.title));

// The same rules for German headlines.
const MARKET_DE = /aktie|börse|\b(dax|mdax|wall street|nasdaq|dow jones)\b|s&p ?500|quartalszahlen|anleger|notenbank|zinsentscheid|leitzins/i;
const TIPS_DE = [
  /\b(jetzt|noch) (noch )?(kaufen|verkaufen|einsteigen)\b/i, /\bkaufen oder verkaufen\b/i, /aktientipp|kaufempfehlung/i,
  /(?<!\p{L})wer (vor|damals|in) .*(investiert|gekauft|angelegt)/iu, /\bso viel .*(hätte|gewinn|verlust|investment|wert)/i,
  /\btop[- ]?aktien\b/i, /\b\d+ .*aktien\b.*\b(kaufen|depot|dividende)/i,
];
export const isMarketNewsDe = a => !TIPS_DE.some(r => r.test(a.title)) && (a.tickers.length > 0 || MARKET_DE.test(a.title));
// German writes decimals with a comma, which GDELT also splits.
export const cleanTitleDe = t => cleanTitle(t.replace(/(\d) , (\d)/g, '$1,$2').replace(/(\d) %/g, '$1%'));

// The European Central Bank's daily reference rate.
export function parseRate(xml) {
  const date = xml.match(/time=['"](\d{4}-\d\d-\d\d)['"]/)?.[1];
  const rate = Number(xml.match(/currency=['"]USD['"]\s+rate=['"]([\d.]+)['"]/)?.[1]);
  const rates = Object.fromEntries([...xml.matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)].map(m => [m[1], Number(m[2])]));
  return date && rate > 0 ? {usdPerEur:rate, date, rates} : null;
}

// The ECB's full history, grouped by year: {2026: {'2026-01-02': {USD: 1.1, ...}}}.
export function parseHistory(xml) {
  const years = {};
  for (const [, date, body] of xml.matchAll(/<Cube time=['"]([\d-]+)['"]>([\s\S]*?)<\/Cube>/g)) {
    const rates = {};
    for (const [, currency, rate] of body.matchAll(/currency=['"]([A-Z]{3})['"] rate=['"]([\d.]+)['"]/g)) rates[currency] = Number(rate);
    (years[date.slice(0, 4)] ??= {})[date] = rates;
  }
  return years;
}
