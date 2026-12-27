// Portfolio arithmetic. Prices are typed in by the user, in USD.
export function parseNumber(text) {
  const s = String(text).trim();
  // "1,000" could mean one or a thousand, so it is refused.
  if (!/^\d+([.,]\d+)?$/.test(s) || /^[1-9]\d{0,2},\d{3}$/.test(s)) return null;
  const n = Number(s.replace(',', '.'));
  return n > 0 && Number.isFinite(n) ? n : null;
}

export function makeHolding({ticker, buy, mode, amount, price}) {
  if (mode === 'value' && !price) return null;
  return {ticker, buy, shares:mode === 'value' ? amount / price : amount, price};
}

const percent = (gain, cost) => cost ? gain / cost * 100 : null;

export function summarize(holdings) {
  const rows = holdings.map(h => {
    const cost = h.buy * h.shares;
    const value = h.price ? h.price * h.shares : null;
    const gain = value === null ? null : value - cost;
    return {...h, cost, value, gain, percent:gain === null ? null : percent(gain, cost)};
  });
  const priced = rows.filter(r => r.value !== null);
  const value = priced.reduce((s, r) => s + r.value, 0), cost = priced.reduce((s, r) => s + r.cost, 0);
  return {rows, value, cost, gain:value - cost, percent:percent(value - cost, cost), unpriced:rows.length - priced.length};
}
