// When a company will probably report next, from the dates of its earlier results announcements
// (SEC form 8-K, item 2.02). It is an estimate: companies announce the real date themselves.
const DAY = 86400000;

export function nextReport(recent, now = new Date()) {
  const past = (recent?.form ?? []).map((form, i) => form === '8-K' && String(recent.items?.[i]).includes('2.02') ? Date.parse(recent.filingDate[i]) : null)
    .filter(Boolean).sort((a, b) => b - a);
  const last = past[0];
  if (!last || now - last > 200 * DAY) return null;
  // The same quarter a year ago, if it fits about three months after the latest report.
  const next = past.map(d => d + 364 * DAY).filter(d => d > last + 45 * DAY && d < last + 135 * DAY).sort((a, b) => a - b)[0] ?? last + 91 * DAY;
  return next < now - 14 * DAY ? null : new Date(next).toISOString().slice(0, 10);
}
