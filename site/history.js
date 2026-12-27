// The portfolio's total, one point a day, kept in this browser.
export function addPoint(list, point) {
  return [...list.filter(p => p.d !== point.d), point].sort((a, b) => a.d.localeCompare(b.d)).slice(-730);
}

export function getHistory() {
  try {
    const v = JSON.parse(localStorage.getItem('yx.history'));
    return Array.isArray(v) ? v.filter(p => typeof p?.d === 'string' && p.v > 0 && p.c > 0) : [];
  } catch { return []; }
}
export function saveHistory(list) { try { localStorage.setItem('yx.history', JSON.stringify(list)); } catch {} }

// Only a complete total with today's prices is worth keeping.
export function complete(summary, today) {
  return summary.rows.length > 0 && summary.unpriced === 0
    && summary.rows.every(r => !r.quote?.at || new Date(r.quote.at).toLocaleDateString('sv-SE') === today);
}

// Yearly dividends for the stocks held. dps: (ticker) -> dollars per share, or undefined.
export function yearlyDividends(rows, dps) {
  const paying = rows.filter(r => !r.kind && !r.etf && dps(r.ticker) > 0);
  return {total:paying.reduce((s, r) => s + r.shares * dps(r.ticker), 0), count:paying.length};
}
