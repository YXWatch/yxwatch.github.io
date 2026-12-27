import {t, lang} from './i18n.js';

const short = n => new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'en-US', {style:'currency', currency:'USD', notation:'compact', minimumFractionDigits:0, maximumFractionDigits:1}).format(Math.abs(n));
const change = (now, before) => {
  const pct = Math.round((now - before) / before * 100);
  return pct === 0 ? t('about the same as a year earlier') : t(pct > 0 ? 'up {n}% on a year earlier' : 'down {n}% on a year earlier', {n:Math.abs(pct)});
};

export function describe(r) {
  const lines = [];
  if (r?.sales) {
    const [now, before] = r.sales;
    lines.push(before > 0 && now >= 0 ? t('Sales {sum}, {change}', {sum:short(now), change:change(now, before)}) : t('Sales {sum}', {sum:short(now)}));
  }
  if (r?.profit) {
    const [now, before] = r.profit, sum = short(now);
    if (now >= 0 && before > 0) lines.push(t('Profit {sum}, {change}', {sum, change:change(now, before)}));
    else if (now >= 0) lines.push(before < 0 ? t('Profit {sum}, after a loss of {loss} a year earlier', {sum, loss:short(before)}) : t('Profit {sum}, after no profit a year earlier', {sum}));
    else lines.push(before < 0 ? t('Loss {sum}, against a loss of {loss} a year earlier', {sum, loss:short(before)}) : t('Loss {sum}, after a profit of {profit} a year earlier', {sum, profit:short(before)}));
  }
  return lines;
}
