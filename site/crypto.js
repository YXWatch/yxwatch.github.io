// CoinGecko's keyless API, asked from the visitor's browser. Nothing is stored (their terms).
const BASE = 'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&price_change_percentage=24h,7d,30d,1y';

const parse = list => list.map(c => ({id:c.id, ticker:String(c.symbol).toUpperCase(), name:c.name, price:c.current_price,
  day:c.price_change_percentage_24h_in_currency, week:c.price_change_percentage_7d_in_currency, month:c.price_change_percentage_30d_in_currency, year:c.price_change_percentage_1y_in_currency}));

async function get(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(r.status);
  return parse(await r.json());
}

export const loadCoins = () => get(`${BASE}&order=market_cap_desc&per_page=250&page=1`);
export const fetchLive = ids => get(`${BASE}&ids=${ids.map(encodeURIComponent).join(',')}`);

export function searchCoins(coins, text, limit = 8) {
  const s = text.trim().toLowerCase();
  if (!s) return [];
  const rank = c => c.ticker.toLowerCase() === s ? 0 : c.name.toLowerCase().startsWith(s) ? 1 : c.name.toLowerCase().includes(s) ? 2 : null;
  return coins.map(c => [rank(c), c]).filter(x => x[0] !== null).sort((a, b) => a[0] - b[0]).slice(0, limit).map(x => x[1]);
}
