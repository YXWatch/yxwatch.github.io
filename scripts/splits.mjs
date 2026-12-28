// Share splits companies reported to the SEC (XBRL frames). They appear once the company files its next report.
export const SPLIT_TAG = 'StockholdersEquityNoteStockSplitConversionRatio1';

export function splitPeriods(now) {
  let y = now.getUTCFullYear(), q = Math.floor(now.getUTCMonth() / 3) + 1;
  const out = [];
  for (let i = 0; i < 6; i++) {
    out.push(`CY${y}Q${q}`, `CY${y}Q${q}I`);
    if (--q === 0) { q = 4; y--; }
  }
  return out;
}

// The same split is often reported several times with nearby dates.
const same = (a, b) => a.ratio === b.ratio && Math.abs(Date.parse(a.date) - Date.parse(b.date)) < 150 * 86400000;

export function mergeSplits(previous, found) {
  const out = {...previous};
  for (const [ticker, list] of Object.entries(found)) {
    const have = [...(out[ticker] ?? [])];
    for (const s of list) if (!have.some(x => same(x, s))) have.push(s);
    out[ticker] = have;
  }
  return out;
}

export function buildSplits(frames, companies) {
  const byCik = new Map();
  for (const r of frames.flat()) if (r.val > 0 && r.val !== 1) (byCik.get(r.cik) ?? byCik.set(r.cik, []).get(r.cik)).push({date:r.end, ratio:r.val});
  const out = {};
  for (const c of companies) {
    const list = byCik.get(Number(c.cik));
    if (!list) continue;
    out[c.ticker] = [...list].sort((a, b) => a.date.localeCompare(b.date)).reduce((kept, s) => kept.some(x => same(x, s)) ? kept : [...kept, s], []);
  }
  return out;
}
