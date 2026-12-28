// Sales and profit per company from SEC XBRL "frames": one request covers every filer for one quarter.
// Order matters: the total first, then the narrower tags some companies use instead.
export const SALES = ['Revenues','RevenueFromContractWithCustomerExcludingAssessedTax','RevenuesNetOfInterestExpense'];
export const PROFIT = 'NetIncomeLoss';

export function quarters(now) {
  let y = now.getUTCFullYear(), q = Math.floor(now.getUTCMonth() / 3) + 1;
  const recent = [];
  for (let i = 0; i < 5; i++) {
    recent.push(`CY${y}Q${q}`);
    if (--q === 0) { q = 4; y--; }
  }
  const yearBefore = f => `CY${Number(f.slice(2, 6)) - 1}${f.slice(6)}`;
  return {recent, yearBefore, all:[...new Set([...recent, ...recent.map(yearBefore)])]};
}

// frames: {"<tag>/<quarter>": rows}. Returns {cik: {end, sales:[now, before], profit:[now, before]}}.
export function buildResults(frames, q, ciks) {
  const byCik = key => new Map((frames[key] ?? []).map(r => [r.cik, r]));
  const out = {};
  // q.recent is newest first: the first quarter found is the latest, the second is kept as "the one before".
  for (const quarter of q.recent) {
    const found = new Map();
    for (const [field, tag] of [...SALES.map(t => ['sales', t]), ['profit', PROFIT]]) {
      const before = byCik(`${tag}/${q.yearBefore(quarter)}`);
      for (const [cik, r] of byCik(`${tag}/${quarter}`)) {
        if (!ciks.has(cik) || out[cik]?.prev || !before.has(cik)) continue;
        const entry = found.get(cik) ?? {end:r.end};
        entry[field] ??= [r.val, before.get(cik).val];
        found.set(cik, entry);
      }
    }
    for (const [cik, entry] of found) {
      if (!out[cik]) out[cik] = entry;
      else out[cik].prev = entry;
    }
  }
  return out;
}
