// Extra facts per company from the SEC: warnings in its filings and five years of figures.
import {SALES, PROFIT} from './results.mjs';

const WARN_ITEMS = ['1.03', '3.01', '4.01', '4.02']; // bankruptcy, listing notice, new auditor, accounts restated
const WARN_FORMS = ['NT 10-K', 'NT 10-Q']; // a report will be late

export function warnings(recent, now) {
  const since = new Date(now - 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const found = new Map();
  for (let i = 0; i < (recent?.form?.length ?? 0); i++) {
    if (recent.filingDate[i] < since) continue;
    const codes = WARN_FORMS.includes(recent.form[i]) ? ['late']
      : recent.form[i] === '8-K' ? String(recent.items?.[i] ?? '').split(',').filter(x => WARN_ITEMS.includes(x)) : [];
    for (const code of codes) if (!found.has(code)) found.set(code, recent.filingDate[i]);
  }
  return [...found];
}

export const fiveYears = now => [5, 4, 3, 2, 1].map(back => now.getUTCFullYear() - back);
// [field, tag, unit, instant]. The first tag that has a value wins.
export const SERIES = [
  ...SALES.map(tag => ['sales', tag, 'USD']), ['profit', PROFIT, 'USD'],
  ['cashflow', 'NetCashProvidedByUsedInOperatingActivities', 'USD'],
  ['dps', 'CommonStockDividendsPerShareDeclared', 'USD-per-shares'], ['dps', 'CommonStockDividendsPerShareCashPaid', 'USD-per-shares'],
  ['shares', 'WeightedAverageNumberOfDilutedSharesOutstanding', 'shares'], ['eps', 'EarningsPerShareDiluted', 'USD-per-shares'],
  ['cash', 'CashAndCashEquivalentsAtCarryingValue', 'USD', true],
  ['debt', 'LongTermDebtNoncurrent', 'USD', true], ['debt', 'LongTermDebt', 'USD', true]
];
export const framesFor = now => fiveYears(now).flatMap(y => SERIES.flatMap(([, tag, unit, instant]) =>
  (instant ? [1, 2, 3, 4].map(q => `CY${y}Q${q}I`) : [`CY${y}`]).map(period => `${tag}/${unit}/${period}`)));

// frames: {"<tag>/<unit>/<period>": rows}. Returns {cik: [{year, end, sales, ...}]}, oldest first.
export function buildYears(frames, now, ciks) {
  const out = {};
  const rowsOf = key => (frames[key] ?? []).filter(r => ciks.has(r.cik));
  for (const year of fiveYears(now)) {
    const found = new Map();
    for (const [field, tag, unit, instant] of SERIES) {
      if (instant) continue;
      for (const r of rowsOf(`${tag}/${unit}/CY${year}`)) {
        const e = found.get(r.cik) ?? {year, end:r.end};
        e[field] ??= r.val;
        found.set(r.cik, e);
      }
    }
    // Cash and debt are taken on the day the company's year ended.
    for (const [field, tag, unit, instant] of SERIES) {
      if (!instant) continue;
      for (const q of [1, 2, 3, 4]) for (const r of rowsOf(`${tag}/${unit}/CY${year}Q${q}I`)) {
        const e = found.get(r.cik);
        if (e && Math.abs(Date.parse(r.end) - Date.parse(e.end)) < 6 * 86400000) e[field] ??= r.val;
      }
    }
    for (const [cik, e] of found) (out[cik] ??= []).push(e);
  }
  return out;
}
