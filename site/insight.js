// Small sums behind the Discover page, stock pages and portfolio tools.
import {plainName} from './csv.js';

export function health(years) {
  const now = years?.at(-1), before = years?.at(-2);
  if (!now) return [];
  const out = [];
  if (now.profit !== undefined) out.push(['Made a profit last year', now.profit > 0]);
  if (now.sales !== undefined && before?.sales !== undefined) out.push(['Sold more than the year before', now.sales > before.sales]);
  if (now.cashflow !== undefined) out.push(['The business brought in more cash than it spent', now.cashflow > 0]);
  if (now.cash !== undefined && now.debt !== undefined) out.push(['Holds more cash than long-term debt', now.cash > now.debt]);
  return out;
}

const change = pair => pair && pair[1] > 0 && pair[0] !== undefined ? (pair[0] - pair[1]) / pair[1] * 100 : null;
// How year-on-year growth moved between the two latest quarters we have. [{what, now, before}]
export function sinceLast(r) {
  if (!r?.prev) return [];
  return [['sales', 'Sales'], ['profit', 'Profit']].map(([field, what]) => ({what, now:change(r[field]), before:change(r.prev[field])}))
    .filter(x => x.now !== null && x.before !== null);
}

export const margins = years => (years ?? []).filter(y => y.sales > 0 && y.profit !== undefined).map(y => ({year:y.year, margin:y.profit / y.sales * 100}));

// Price divided by the last full year's earnings per share. null: no figure; 0 or less: a loss.
export function priceEarnings(price, years) {
  const eps = years?.at(-1)?.eps;
  if (!price || eps === undefined) return null;
  return eps > 0 ? price / eps : 0;
}

export const similar = (companies, c, limit = 6) => !c?.sic ? [] : companies.filter(x => x.sic === c.sic && x.ticker !== c.ticker).slice(0, limit);

const growth = (figures, c) => { const s = figures[Number(c.cik)]?.sales; return s && s[1] > 0 ? (s[0] - s[1]) / s[1] * 100 : null; };
export function screen(companies, figures, dividends, {sector = '', profit = false, growing = false, dividend = false, sort = 'size'} = {}) {
  const list = companies.filter(c => !c.etf && c.sector && (!sector || c.sector === sector)
    && (!profit || figures[Number(c.cik)]?.profit?.[0] > 0) && (!growing || growth(figures, c) > 0) && (!dividend || dividends[Number(c.cik)]))
    .map(c => ({...c, growth:growth(figures, c)}));
  if (sort === 'growth') list.sort((a, b) => (b.growth ?? -Infinity) - (a.growth ?? -Infinity));
  return list;
}

// Stocks where two or more different insiders bought in the last 90 days.
export function clusters(trades, now = new Date()) {
  const since = new Date(now - 90 * 86400000).toISOString().slice(0, 10);
  return Object.entries(trades ?? {}).map(([ticker, x]) => {
    const bought = (x.items ?? []).filter(t => t.type === 'bought' && t.date >= since);
    return {ticker, people:new Set(bought.map(t => t.owner)).size, value:bought.reduce((s, t) => s + (t.value || 0), 0), date:bought.map(t => t.date).sort().at(-1)};
  }).filter(x => x.people >= 2).sort((a, b) => b.people - a.people || b.value - a.value);
}

export function busyIndustries(news, companies) {
  const of = new Map(companies.map(c => [c.ticker, c.sector]));
  const count = new Map();
  for (const item of news) for (const s of new Set(item.tickers.map(t => of.get(t)).filter(Boolean))) count.set(s, (count.get(s) ?? 0) + 1);
  const total = [...count.values()].reduce((a, b) => a + b, 0);
  return [...count].map(([label, n]) => ({label, n, share:n / total * 100})).sort((a, b) => b.n - a.n);
}

// What you own of each company once your funds are opened up. funds: {ticker: [{name, weight}]}.
export function lookThrough(rows, funds, companies) {
  const names = new Map(companies.filter(c => !c.etf).map(c => [c.ticker, c.name]));
  const sums = new Map();
  const add = (name, value, via) => {
    const key = plainName(name), e = sums.get(key) ?? {name, value:0, via:new Set()};
    e.value += value; e.via.add(via); sums.set(key, e);
  };
  const priced = rows.filter(r => r.value !== null && !r.kind);
  for (const r of priced) {
    if (funds[r.ticker]) for (const h of funds[r.ticker]) add(h.name, r.value * h.weight / 100, r.ticker);
    else add(names.get(r.ticker) ?? r.ticker, r.value, 'direct');
  }
  return [...sums.values()].sort((a, b) => b.value - a.value).map(e => ({...e, via:[...e.via]}));
}

// US Federal Reserve rate decisions and US consumer price (inflation) releases.
export const CALENDAR = [
  ...['2027-01-27', '2027-03-17', '2027-04-28', '2027-06-09', '2027-07-28', '2027-09-15', '2027-10-27', '2027-11-17'].map(date => ({date, what:'US central bank rate decision'})),
  ...['2027-01-13', '2027-02-11', '2027-03-10', '2027-04-13', '2027-05-12', '2027-06-10', '2027-07-14', '2027-08-11', '2027-09-14', '2027-10-14', '2027-11-10', '2027-12-10'].map(date => ({date, what:'US inflation figures'}))
].sort((a, b) => a.date.localeCompare(b.date));

export const TERMS = [
  ['Share', 'A small piece of a company. Its price is what buyers and sellers agree on right now.'],
  ['ETF', 'A fund you can buy like a share. It holds many companies at once.'],
  ['Dividend', 'Money a company pays its owners, usually a few times a year.'],
  ['Sales', 'All the money a company took in from customers, before costs.'],
  ['Profit', 'What is left after all costs and taxes. Below zero means a loss.'],
  ['Cash flow', 'Cash that actually came in or went out, which can differ from profit.'],
  ['Long-term debt', 'Borrowed money due more than a year from now.'],
  ['8-K', 'A short report a US company must file when something important happens.'],
  ['10-Q', 'The report for one quarter of the year.'],
  ['10-K', 'The big yearly report, with audited accounts.'],
  ['S-1', 'The paperwork a company files before it first sells shares to the public.'],
  ['Form 4', 'Filed when a boss or director buys or sells shares of their own company.'],
  ['13F', 'A list large investors must publish every quarter of the US shares they held.'],
  ['Insider', 'Someone who runs the company or owns a large part of it.'],
  ['Short selling', 'Borrowing shares to sell them, hoping to buy them back cheaper.'],
  ['Buyback', 'A company buying its own shares, so each remaining share owns a bit more.'],
  ['Market cap', 'What all of a company’s shares are worth together.'],
  ['Inflation', 'How fast prices in general are rising.']
];
