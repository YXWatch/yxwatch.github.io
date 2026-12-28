// The cards for yours.js: split warning, "why I bought it", exchange rate effect, concentration and the timeline.
import {t, lang, locale} from './i18n.js';
import {splitsFor, applySplit, dismissSplit, noteDue, concentration, fxParts, lotDates, timeline, indexCompare} from './yours.js';
import {parseNumber} from './portfolio.js';
import {describe} from './results.js';
import {eventLabels} from './events.js';

const month = date => new Date(`${date}T12:00:00Z`).toLocaleDateString(locale(), {month:'long', year:'numeric'});
const number = (n, digits = 1) => n.toLocaleString(locale(), {maximumFractionDigits:digits});

export function splitCards({el, day}, holdings, splits, today, save) {
  return holdings.flatMap((h, i) => splitsFor(h, splits, today).slice(0, 1).map(s => {
    const input = el('input', {inputMode:'decimal', autocomplete:'off', value:String(+(h.shares * s.ratio).toFixed(6)), ariaLabel:t('Shares you hold now')});
    const error = el('p', {className:'error', role:'alert'});
    const form = el('form', {className:'pair'}, el('label', {}, el('span', {textContent:t('Shares you hold now')}), input), el('button', {type:'submit', textContent:t('Use this number')}));
    const put = next => save(holdings.map((x, j) => j === i ? next : x));
    form.onsubmit = e => {
      e.preventDefault();
      const n = parseNumber(input.value);
      if (!n) return error.textContent = t('Enter positive numbers without thousands separators, for example 1000 or 12,50.');
      put(applySplit(h, n, s.date));
    };
    const fine = el('button', {type:'button', textContent:t('My numbers are already right')});
    fine.onclick = () => put(dismissSplit(h, s.date));
    return el('div', {className:'card warn add'}, el('p', {textContent:t('{ticker} reported a share split (ratio {n}) around {date}. Check how many shares your broker shows now.', {ticker:h.ticker, n:number(s.ratio, 4), date:day(s.date)})}), form, error, el('div', {}, fine));
  }));
}

export function noteCards({el, day}, holdings, resultsFor, today, save) {
  return holdings.flatMap((h, i) => {
    if (!noteDue(h, today)) return [];
    const latest = describe(resultsFor(h));
    const keep = el('button', {type:'button', textContent:t('Still true')});
    keep.onclick = () => save(holdings.map((x, j) => j === i ? {...x, note:{...x.note, seen:today}} : x));
    return [el('div', {className:'card warn'}, el('p', {textContent:t('Your reason for buying {ticker}, written {date}:', {ticker:h.ticker, date:day(h.note.date ?? h.date ?? h.added)})}),
      el('p', {className:'note', textContent:h.note.text}),
      latest.length ? el('p', {className:'meta', textContent:`${t('Latest results:')} ${latest.join(' · ')}`}) : null, keep)];
  });
}

// Years whose exchange rates are needed, including the year before for purchases in early January.
export const yearsNeeded = holdings => [...new Set(holdings.flatMap(h => lotDates(h).filter(Boolean).flatMap(d => [Number(d.slice(0, 4)), Number(d.slice(0, 4)) - 1])))];

const signedIn = (money, hidden, n, currency) => `${n < 0 ? '−' : '+'}${hidden ? '•••' : money(Math.abs(n), currency)}`;

export function fxLine({el, money, hidden}, parts) {
  return el('span', {textContent:t('In {cur}, with the rate of the day you bought: {total} (share price {share}, exchange rate {rate})',
    {cur:parts.home, total:signedIn(money, hidden, parts.total, parts.home), share:signedIn(money, hidden, parts.share, parts.home), rate:signedIn(money, hidden, parts.currency, parts.home)})});
}

export function fxSummary({el, money, hidden}, rows, shownCurrency, history, now) {
  const found = rows.map(r => fxParts(r, shownCurrency, history, now));
  const counted = found.filter(Boolean);
  const possible = rows.filter(r => r.value !== null && (shownCurrency !== 'USD' || (r.currency ?? 'USD') !== 'USD'));
  if (!possible.length) return null;
  if (!counted.length) return el('p', {className:'meta', textContent:t('Add the date you bought (Edit, then Fix a mistake) to see how much the exchange rate changed your gain.')});
  if (new Set(counted.map(p => p.home)).size > 1) return null;
  const home = counted[0].home, sum = k => counted.reduce((s, p) => s + p[k], 0);
  const box = (label, n) => el('div', {className:'card'}, el('div', {className:'meta', textContent:t(label)}), el('span', {className:n < 0 ? 'down' : 'up', textContent:signedIn(money, hidden, n, home)}));
  return el('div', {}, el('h2', {textContent:t('Share price or exchange rate?')}),
    el('div', {className:'periods'}, box('From share prices', sum('share')), box('From exchange rates', sum('currency')), box('Together', sum('total'))),
    el('p', {className:'meta', textContent:t('In {cur}, for {n} of {all} holdings: those with a purchase date. Uses ECB rates of those days, not your broker’s.', {cur:home, n:counted.length, all:rows.length})}));
}

export function crowded({el, json, companies}, rows) {
  const out = el('div');
  const funds = rows.filter(r => r.etf && r.value !== null);
  Promise.all(funds.map(r => json(`data/etf/${encodeURIComponent(r.ticker)}.json`).then(d => [r.ticker, d.holdings]).catch(() => null))).then(found => {
    const c = concentration(rows, Object.fromEntries(found.filter(Boolean)), companies);
    const lines = [...c.companies.map(x => t('{name} is about {n}% of your portfolio.', {name:x.name, n:number(x.share, 0)})),
      ...c.sectors.map(x => t('{name} is about {n}% of your portfolio.', {name:t(x.label), n:number(x.share, 0)}))];
    if (lines.length) out.replaceChildren(el('div', {className:'card warn'}, el('strong', {textContent:t('A lot in one place')}), ...lines.map(x => el('p', {textContent:x})),
      el('p', {className:'meta', textContent:t('Counts your shares and the largest holdings of your funds. Industries count only shares held directly. Not advice to buy or sell.')})));
  });
  return out;
}

const KINDS = [['all', 'All'], ['news', 'News'], ['filing', 'Filings'], ['trade', 'Insiders']];
export function timelineCard({el, link, day, news, today}, company, filings, trades) {
  const items = timeline(company, news, filings, trades, today);
  const list = el('ul', {className:'list'}), more = el('button', {type:'button', textContent:t('Show more')});
  let kind = 'all', count = 15;
  const row = x => {
    const what = x.kind === 'news' ? link(x.item.url, x.item.title)
      : x.kind === 'filing' ? link(x.item.url, `${eventLabels(x.item.items).map(l => t(l)).join(', ') || t(x.item.label)} (${x.item.form})`)
      : x.kind === 'trade' ? link(x.item.url, `${x.item.owner}: ${t(x.item.type === 'bought' ? 'Bought' : 'Sold')}`)
      : el('span', {textContent:t('Next report (estimated)')});
    return el('li', {}, what, el('div', {className:'meta', textContent:`${day(x.date)}${x.kind === 'news' ? ` · ${x.item.source}` : ''}`}));
  };
  const chips = el('div', {className:'chips'}, ...KINDS.map(([k, label]) => {
    const b = el('button', {type:'button', textContent:t(label)});
    b.dataset.kind = k;
    b.onclick = () => { kind = k; count = 15; paint(); };
    return b;
  }));
  const paint = () => {
    const shown = items.filter(x => kind === 'all' || x.kind === kind);
    list.replaceChildren(...(shown.length ? shown.slice(0, count).map(row) : [el('li', {className:'empty', textContent:t('Nothing here yet.')})]));
    more.hidden = shown.length <= count;
    for (const b of chips.children) b.setAttribute('aria-pressed', String(b.dataset.kind === kind));
  };
  more.onclick = () => { count += 30; paint(); };
  paint();
  return el('div', {}, chips, list, more);
}

export function benchmarkCard({el}, rows, bench, history) {
  if (!bench || !rows.some(r => r.value !== null)) return null;
  const c = indexCompare(rows, bench, history);
  const title = el('h2', {textContent:t('Compared with the S&P 500')});
  if (!c.count) return el('div', {}, title, el('p', {className:'meta', textContent:t('Add purchase dates to your holdings to compare. A purchase also has to be older than the fund’s latest figures, which run to {month}.', {month:month(c.asOf)})}));
  const box = (label, n) => el('div', {className:'card'}, el('div', {className:'meta', textContent:label}), el('span', {className:n < 0 ? 'down' : 'up', textContent:`${n < 0 ? '−' : '+'}${number(Math.abs(n))}%`}));
  return el('div', {}, title,
    el('div', {className:'periods'}, box(t('Your holdings, until today'), c.yours), box(t('S&P 500 fund, until {month}', {month:month(c.asOf)}), c.index)),
    el('p', {className:'meta', textContent:t('The same money put into the SPY fund on the days you bought, for {n} of {all} holdings. The two do not end on the same day, so this is a rough guide. Both in US dollars, by whole months. The fund figure includes dividends, yours does not.', {n:c.count, all:c.of})}));
}
