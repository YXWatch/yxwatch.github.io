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
  if (mode === 'value' && !price) return null;
  return {...rest, shares:mode === 'value' ? amount / price : amount, price:rest.kind === 'crypto' ? null : price};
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
  const group = key => {
    const sums = new Map();
    for (const r of priced) sums.set(key(r), (sums.get(key(r)) ?? 0) + r.value);
    return [...sums].map(([label, value]) => ({label, value, share:value / total * 100})).sort((a, b) => b.value - a.value);
  };
  return {holdings:group(r => r.ticker), countries:group(r => r.kind === 'crypto' ? 'Crypto' : r.country ?? 'Unknown')};
}
