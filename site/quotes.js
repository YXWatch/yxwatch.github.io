// US stock and ETF prices from Finnhub, with the visitor's own free key (its plans are for personal use).
// The key and the prices stay in this browser and are never part of a backup.
const read = k => { try { return localStorage.getItem(k); } catch { return null; } };

export const getKey = () => read('yx.fhkey') ?? '';
export function setKey(key) {
  try {
    if (key.trim()) localStorage.setItem('yx.fhkey', key.trim());
    else { localStorage.removeItem('yx.fhkey'); localStorage.removeItem('yx.fhquotes'); localStorage.removeItem('yx.history'); } // their terms: data goes with the key
  } catch {}
}
export function getQuotes() { try { return JSON.parse(read('yx.fhquotes')) ?? {}; } catch { return {}; } }
export function saveQuotes(q) { try { localStorage.setItem('yx.fhquotes', JSON.stringify(q)); } catch {} }

// Finnhub only accepts the key in the address for calls from a web page.
export async function fetchQuotes(tickers, key, fetchImpl = fetch, now = Date.now()) {
  const quotes = {};
  for (const ticker of tickers) {
    let r, data;
    try {
      r = await fetchImpl(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(ticker.replace('-', '.'))}&token=${encodeURIComponent(key)}`);
      if (r.ok) data = await r.json();
    } catch { return {quotes, error:'network'}; }
    if (!r.ok) return {quotes, error:r.status === 401 || r.status === 403 ? 'key' : r.status === 429 ? 'limit' : 'network'};
    quotes[ticker] = {price:data.c > 0 ? data.c : null, day:data.c > 0 && typeof data.dp === 'number' ? data.dp : null, at:now};
  }
  return {quotes, error:null};
}
