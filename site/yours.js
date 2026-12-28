// Sums about your own holdings: share splits, exchange rates, notes, concentration and a stock's timeline.
import {allocation} from './portfolio.js';
import {lookThrough} from './insight.js';

const DAY = 86400000;
const shift = (date, days) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);

// Splits that happened after the numbers were typed in (or after the buy date, if given).
export function splitsFor(h, splits, today) {
  if (h.kind) return [];
  const since = h.date || h.added || shift(today, -365);
  return (splits[h.ticker] ?? []).filter(s => s.date > since && s.date <= today && !h.splits?.includes(s.date));
}
export const dismissSplit = (h, date) => ({...h, splits:[...(h.splits ?? []), date]});
// shares: what the broker shows now. The money paid stays the same.
export const applySplit = (h, shares, date) => dismissSplit({...h, shares, buy:h.buy * h.shares / shares, price:null}, date);

// history: {day: {USD: per euro, ...}}. The last rate on or before the day, if it is close enough.
export function rateOn(history, date) {
  for (let back = 0; back < 10; back++) { const found = history[shift(date, -back)]; if (found) return found; }
  return null;
}
const usdPer = (currency, rates) => currency === 'USD' ? 1 : !rates?.USD ? null : currency === 'EUR' ? rates.USD : rates[currency] ? rates.USD / rates[currency] : null;

// Each purchase with its day, so later buys are converted at their own rate.
const lotsOf = h => h.lots ?? [{date:h.date, cost:h.buy * h.shares}];
export const addLot = (h, shares, price, date) => ({...h, lots:[...lotsOf(h), {date, cost:shares * price}]});
export const lotDates = h => lotsOf(h).map(l => l.date);

// The gain in your own currency, split into what the price did and what the exchange rate did.
export function fxParts(row, shown, history, now) {
  const own = row.currency ?? 'USD', home = shown !== 'USD' ? shown : own;
  if (home === 'USD' || row.value === null) return null;
  const lots = lotsOf(row), all = lots.reduce((s, l) => s + l.cost, 0), today = usdPer(home, now);
  let dollars = 0, paid = 0;
  for (const lot of lots) {
    const then = lot.date ? rateOn(history, lot.date) : null;
    const from = then && usdPer(own, then), to = then && usdPer(home, then);
    if (!from || !to || !today) return null;
    const cost = row.buy * row.shares * lot.cost / all;
    dollars += cost * from;
    paid += own === home ? cost : cost * from / to;
  }
  const share = (row.value - dollars) / today, currency = dollars / today - paid;
  return {share, currency, total:share + currency, home};
}

export const noteDue = (h, today) => {
  const since = h.note?.seen ?? h.date ?? h.added;
  return Boolean(h.note?.text && since) && Date.parse(today) - Date.parse(since) >= 183 * DAY;
};

const TOO_MUCH = {company:25, sector:50};
export function concentration(rows, funds, companies) {
  const priced = rows.filter(r => r.value !== null), total = priced.reduce((s, r) => s + r.value, 0);
  if (!total) return {companies:[], sectors:[]};
  const fundNames = new Set(priced.filter(r => r.etf).map(r => r.ticker));
  const parts = [...lookThrough(rows, funds, companies).filter(x => !fundNames.has(x.name)),
    ...priced.filter(r => r.kind).map(r => ({name:r.name ?? r.ticker, value:r.value}))];
  return {
    companies:parts.map(x => ({name:x.name, share:x.value / total * 100})).filter(x => x.share >= TOO_MUCH.company).sort((a, b) => b.share - a.share),
    sectors:allocation(rows).sectors.filter(x => x.share >= TOO_MUCH.sector && !['Funds', 'Unknown', 'Crypto'].includes(x.label))
  };
}

export function timeline(company, news, filings, trades, today) {
  const items = [
    ...news.filter(a => a.tickers.includes(company.ticker)).map(a => ({kind:'news', date:a.time.slice(0, 10), item:a})),
    ...(filings ?? []).map(f => ({kind:'filing', date:f.date, item:f})),
    ...(trades ?? []).map(x => ({kind:'trade', date:x.date, item:x})),
    ...(company.next >= today ? [{kind:'next', date:company.next, item:null}] : [])
  ];
  return items.sort((a, b) => b.date.localeCompare(a.date));
}
