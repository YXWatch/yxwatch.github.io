const short = n => '$' + new Intl.NumberFormat('en-US', {notation:'compact', maximumFractionDigits:1}).format(Math.abs(n));
const change = (now, before) => {
  const pct = Math.round((now - before) / before * 100);
  return pct === 0 ? 'about the same as a year earlier' : `${pct > 0 ? 'up' : 'down'} ${Math.abs(pct)}% on a year earlier`;
};

export function describe(r) {
  const lines = [];
  if (r?.sales) {
    const [now, before] = r.sales;
    lines.push(`Sales ${short(now)}${before > 0 && now >= 0 ? `, ${change(now, before)}` : ''}`);
  }
  if (r?.profit) {
    const [now, before] = r.profit;
    if (now >= 0 && before > 0) lines.push(`Profit ${short(now)}, ${change(now, before)}`);
    else if (now >= 0) lines.push(`Profit ${short(now)}, after ${before < 0 ? `a loss of ${short(before)}` : 'no profit'} a year earlier`);
    else lines.push(`Loss ${short(now)}, ${before < 0 ? `against a loss of ${short(before)}` : `after a profit of ${short(before)}`} a year earlier`);
  }
  return lines;
}
