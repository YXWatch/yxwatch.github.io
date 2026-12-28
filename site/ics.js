// A calendar file (.ics) the phone or computer can add to its calendar.
const escape = s => s.replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n');
const compact = date => date.replaceAll('-', '');
const after = date => new Date(Date.parse(date) + 86400000).toISOString().slice(0, 10);
const bytes = s => new TextEncoder().encode(s).length;

// The format allows 75 bytes a line; longer ones continue after a space.
function fold(line) {
  const out = [''];
  for (const ch of line) {
    if (bytes(out.at(-1) + ch) > 75) out.push(' ');
    out[out.length - 1] += ch;
  }
  return out.join('\r\n');
}

export function icsFile(events, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//YXWatch//EN', 'CALSCALE:GREGORIAN',
    ...events.flatMap(e => ['BEGIN:VEVENT', `UID:${e.id}-${compact(e.date)}@yxwatch`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(e.date)}`, `DTEND;VALUE=DATE:${compact(after(e.date))}`,
      `SUMMARY:${escape(e.title)}`, 'TRANSP:TRANSPARENT', 'END:VEVENT']),
    'END:VCALENDAR', ''].map(fold).join('\r\n');
}

const FED = 'US central bank rate decision';
export function stockEvents(companies, calendar, today, t) {
  return [
    ...companies.filter(c => c.next >= today).map(c => ({date:c.next, id:`report-${c.ticker}`, title:t('{ticker} report (estimated)', {ticker:c.ticker})})),
    ...calendar.filter(e => e.what === FED && e.date >= today).map(e => ({date:e.date, id:'fed', title:t(FED)}))
  ].sort((a, b) => a.date.localeCompare(b.date));
}
