// Stock and ETF prices from Twelve Data, asked from the visitor's browser with the visitor's own free key.
const change = (now, then) => then ? Math.round((now / then - 1) * 10000) / 100 : null;

export function parseSeries(data) {
  const closes = data?.values?.map(v => Number(v.close));
  if (!closes?.length || !(closes[0] > 0)) return null;
  const since = days => change(closes[0], closes[days]); // trading days back
  return {price:closes[0], date:data.values[0].datetime, day:since(1), week:since(5), month:since(21), year:since(252)};
}

const symbol = ticker => ticker.replace('-', '.');

// Returns {ticker: quote, or null when Twelve Data has none}. Throws the error code (401 bad key, 429 too many).
export async function fetchQuotes(tickers, key, fetchImpl = (...a) => fetch(...a)) {
  const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(tickers.map(symbol).join(','))}&interval=1day&outputsize=253&apikey=${encodeURIComponent(key)}`;
  const res = await fetchImpl(url);
  const data = await res.json();
  if (!res.ok || (data.status === 'error' && [401, 403, 429].includes(data.code))) throw new Error(data.code ?? res.status);
  return Object.fromEntries(tickers.map(t => [t, parseSeries(tickers.length === 1 ? data : data[symbol(t)])]));
}
