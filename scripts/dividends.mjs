// Dividends declared per share in a company's last full year, from SEC XBRL "frames".
export const DIVIDENDS = ['CommonStockDividendsPerShareDeclared','CommonStockDividendsPerShareCashPaid'];
export const years = now => [1, 2].map(back => `CY${now.getUTCFullYear() - back}`);

// frames: {"<tag>/<year>": rows}. Returns {cik: {dps, end}}; the newest year wins, then the first tag.
export function buildDividends(frames, years, ciks) {
  const out = {};
  for (const year of years) for (const tag of DIVIDENDS)
    for (const r of frames[`${tag}/${year}`] ?? [])
      if (ciks.has(r.cik) && !out[r.cik] && r.val > 0) out[r.cik] = {dps:r.val, end:r.end};
  return out;
}
