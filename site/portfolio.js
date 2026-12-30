// Portfolio arithmetic. Holdings are in USD or EUR; totals are in USD.
import {lang} from './i18n.js';
export function parseNumber(text, german = lang === 'de') {
  const s = String(text).trim();
  // "1,000" in English and "1.000" in German could mean one or a thousand, so it is refused.
  const grouped = german ? /^[1-9]\d{0,2}\.\d{3}$/ : /^[1-9]\d{0,2},\d{3}$/;
  if (!/^\d+([.,]\d+)?$/.test(s) || grouped.test(s)) return null;
  const n = Number(s.replace(',', '.'));
  return n > 0 && Number.isFinite(n) ? n : null;
}

// price is in the holding's own currency. Crypto is priced live, so no price is stored for it.
export function makeHolding({mode, amount, price, ...rest}) {
  return {...rest, shares:mode === 'money' ? amount / rest.buy : amount, price:rest.kind === 'crypto' ? null : price};
}

// US dollars for one unit of a currency. fx: dollars per euro; rates: units per euro, from the ECB.
export const rateOf = (currency, fx, rates) => !currency || currency === 'USD' ? 1 : currency === 'EUR' ? fx || null
  : fx && rates?.[currency] ? fx / rates[currency] : null;

// Another purchase of something already held: the price becomes the average.
export function addBuy(h, shares, price) {
  const total = h.shares + shares;
  return {...h, shares:total, buy:(h.shares * h.buy + shares * price) / total};
}

const percent = (gain, cost) => cost ? gain / cost * 100 : null;

// fx: US dollars per euro. live: {coin id: quote in USD}. quotes: {ticker: quote in USD}.
// Without a quote, the price typed in (in the holding's currency) is used.
export function summarize(holdings, {fx = null, rates = {}, live = {}, quotes = {}} = {}) {
  const rows = holdings.map(h => {
    const rate = rateOf(h.currency, fx, rates);
    const quote = h.kind === 'crypto' ? live[h.id] : !h.kind && quotes[h.ticker]?.price ? quotes[h.ticker] : null;
    const price = quote ? quote.price : h.kind === 'crypto' ? null : h.price && rate ? h.price * rate : null;
    const cost = rate ? h.buy * h.shares * rate : null;
    const value = price && cost !== null ? price * h.shares : null;
    const gain = value === null ? null : value - cost;
    return {...h, quote, cost, value, gain, percent:gain === null ? null : percent(gain, cost)};
  });
  const priced = rows.filter(r => r.value !== null);
  const value = priced.reduce((s, r) => s + r.value, 0), cost = priced.reduce((s, r) => s + r.cost, 0);
  // Cash gains nothing, so it stays out of the percentage.
  const invested = priced.reduce((s, r) => s + (r.kind === 'cash' ? 0 : r.cost), 0);
  return {rows, value, cost, gain:value - cost, percent:percent(value - cost, invested), unpriced:rows.length - priced.length};
}

export function allocation(rows) {
  const priced = rows.filter(r => r.value !== null);
  const total = priced.reduce((s, r) => s + r.value, 0);
  const group = parts => {
    const sums = new Map();
    for (const r of priced) for (const [label, value] of parts(r)) sums.set(label, (sums.get(label) ?? 0) + value);
    return [...sums].map(([label, value]) => ({label, value, share:value / total * 100})).sort((a, b) => b.value - a.value);
  };
  // An ETF is split over the countries of what it holds.
  const byCountry = r => {
    if (r.kind === 'crypto') return [['Crypto', r.value]];
    if (r.kind === 'cash') return [['Cash', r.value]];
    const split = Object.entries(r.countries ?? {}).filter(([, w]) => w > 0);
    const sum = split.reduce((s, [, w]) => s + w, 0);
    return sum ? split.map(([c, w]) => [c, r.value * w / sum]) : [[r.country ?? 'Unknown', r.value]];
  };
  const bySector = r => [[r.kind === 'crypto' ? 'Crypto' : r.kind === 'cash' ? 'Cash' : r.etf ? 'Funds' : r.sector ?? 'Unknown', r.value]];
  return {holdings:group(r => [[r.ticker, r.value]]), countries:group(byCountry), sectors:group(bySector)};
}

// What today's holdings did over a past period (day, week, month or year), bought then or not.
export function periodChange(rows, period) {
  const held = rows.filter(r => r.value !== null && typeof r.quote?.[period] === 'number' && r.quote[period] > -100);
  if (!held.length) return null;
  const now = held.reduce((s, r) => s + r.value, 0), before = held.reduce((s, r) => s + r.value / (1 + r.quote[period] / 100), 0);
  const round = n => Math.round(n * 100) / 100;
  return {gain:round(now - before), percent:round((now / before - 1) * 100), count:held.length};
}
