// Reads a spreadsheet export from a broker into purchases. Nothing leaves the browser.
const HEADS = {
  ticker:['ticker', 'symbol', 'kürzel'], name:['name', 'security', 'instrument', 'wertpapier', 'bezeichnung', 'description', 'company'],
  shares:['shares', 'quantity', 'qty', 'units', 'anzahl', 'stück', 'stuck', 'menge'],
  price:['price', 'buy price', 'average price', 'purchase price', 'kurs', 'preis', 'kaufkurs', 'einstandskurs', 'cost per share'],
  currency:['currency', 'währung', 'waehrung'], type:['type', 'action', 'side', 'typ', 'art', 'transaction type']
};

export function cells(line, sep) {
  const out = [''];
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { if (quoted && line[i + 1] === '"') { out[out.length - 1] += '"'; i++; } else quoted = !quoted; }
    else if (ch === sep && !quoted) out.push('');
    else out[out.length - 1] += ch;
  }
  return out.map(x => x.trim());
}

// decimal: the decimal mark this file is likely to use. "1.000" against it could mean two things, so it is refused.
export function amount(text, decimal) {
  let s = String(text ?? '').replace(/[^\d.,-]/g, '');
  if (s.includes('.') && s.includes(',')) {
    const mark = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',';
    s = s.split(mark === '.' ? ',' : '.').join('').replace(mark, '.');
  } else {
    const mark = s.includes(',') ? ',' : '.';
    if (mark !== decimal && /^-?[1-9]\d{0,2}([.,]\d{3})+$/.test(s)) return null;
    s = s.replace(',', '.');
  }
  const n = Math.abs(Number(s));
  return n > 0 && Number.isFinite(n) ? n : null;
}

const plain = s => s.toLowerCase().replace(/&/g, ' and ').replace(/\/[a-z]{2,3}\/?$/, '').replace(/[.,]/g, ' ')
  .replace(/\b(inc|incorporated|corp|corporation|co|company|ltd|plc|nv|ag|sa|se|holdings?|group|class [abc]|the)\b/g, ' ').replace(/\s+/g, ' ').trim();
export const plainName = plain;

export function findCompany(companies, ticker, name) {
  const t = String(ticker ?? '').toUpperCase().trim();
  const byTicker = t && companies.find(c => c.ticker === t);
  if (byTicker) return byTicker;
  const n = plain(String(name ?? ''));
  return n ? companies.find(c => plain(c.name) === n) ?? null : null;
}

// Returns {rows:[{ticker, shares, buy, currency}], skipped:[text]}, or null if the columns are not recognised.
export function readCsv(text, companies, fallback = 'EUR') {
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) return null;
  const sep = [';', '\t', ','].sort((a, b) => lines[0].split(b).length - lines[0].split(a).length)[0];
  const head = cells(lines[0], sep).map(x => x.toLowerCase());
  const col = Object.fromEntries(Object.entries(HEADS).map(([k, names]) => [k, head.findIndex(h => names.includes(h))]));
  if ((col.ticker < 0 && col.name < 0) || col.shares < 0 || col.price < 0) return null;
  const decimal = sep === ';' ? ',' : '.';
  const rows = [], skipped = [];
  for (const line of lines.slice(1)) {
    const v = cells(line, sep), type = (v[col.type] ?? '').toLowerCase();
    const company = findCompany(companies, v[col.ticker], v[col.name]);
    const shares = amount(v[col.shares], decimal), buy = amount(v[col.price], decimal);
    const currency = (v[col.currency] || fallback).toUpperCase().replace('€', 'EUR').replace('$', 'USD');
    // Only purchases are taken: sales and dividends would be counted wrongly.
    if (!company || !shares || !buy || (type && !/buy|kauf|purchase|savings|sparplan/.test(type)) || /verkauf|sell/.test(type)) skipped.push(v[col.name] || v[col.ticker] || line.slice(0, 40));
    else rows.push({ticker:company.ticker, shares, buy, currency});
  }
  return {rows, skipped};
}
