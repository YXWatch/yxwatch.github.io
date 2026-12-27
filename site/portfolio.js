// Portfolio arithmetic. Holdings are in USD or EUR; totals are in USD.
export function parseNumber(text) {
  const s = String(text).trim();
  // "1,000" could mean one or a thousand, so it is refused.
  if (!/^\d+([.,]\d+)?$/.test(s) || /^[1-9]\d{0,2},\d{3}$/.test(s)) return null;
  const n = Number(s.replace(',', '.'));
  return n > 0 && Number.isFinite(n) ? n : null;
}

// price is in the holding's own currency. Crypto is priced live, so no price is stored for it.
export function makeHolding({mode, amount, price, ...rest}) {
  return {...rest, shares:mode === 'money' ? amount / rest.buy : amount, price:rest.kind === 'crypto' ? null : price};
}

const percent = (gain, cost) => cost ? gain / cost * 100 : null;

// fx: US dollars per euro. live: {coin id: {price in USD}}.
export function summarize(holdings, {fx = null, live = {}} = {}) {
  const rows = holdings.map(h => {
    const rate = h.currency === 'EUR' ? fx : 1;
    const price = h.kind === 'crypto' ? live[h.id]?.price : h.price && rate ? h.price * rate : null;
    const cost = rate ? h.buy * h.shares * rate : null;
    const value = price && cost !== null ? price * h.shares : null;
    const gain = value === null ? null : value - cost;
    return {...h, cost, value, gain, percent:gain === null ? null : percent(gain, cost)};
  });
  const priced = rows.filter(r => r.value !== null);
  const value = priced.reduce((s, r) => s + r.value, 0), cost = priced.reduce((s, r) => s + r.cost, 0);
  return {rows, value, cost, gain:value - cost, percent:percent(value - cost, cost), unpriced:rows.length - priced.length};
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
    const split = Object.entries(r.countries ?? {}).filter(([, w]) => w > 0);
    const sum = split.reduce((s, [, w]) => s + w, 0);
    return sum ? split.map(([c, w]) => [c, r.value * w / sum]) : [[r.country ?? 'Unknown', r.value]];
  };
  return {holdings:group(r => [[r.ticker, r.value]]), countries:group(byCountry)};
}
