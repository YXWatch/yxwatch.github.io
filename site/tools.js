// Stock page extras and portfolio tools.
import {addLot} from './yours.js';
import {health, similar, lookThrough, sinceLast, margins, priceEarnings} from './insight.js';
import {getKey, getQuotes, saveQuotes, fetchQuotes} from './quotes.js';
import {WARNINGS} from './events.js';
import {readCsv} from './csv.js';
import {addBuy, allocation, parseNumber} from './portfolio.js';
import {getHoldings, saveHoldings, getSold, practising, setPractice} from './store.js';
import {searchCompanies} from './search.js';
import {t, number, locale} from './i18n.js';

const signed = n => `${n < 0 ? '−' : '+'}${number(Math.abs(n))}%`;

function quarterChange({el, day}, r) {
  const lines = sinceLast(r);
  if (!lines.length) return null;
  return el('div', {}, el('h2', {textContent:t('What changed since the quarter before')}), el('div', {className:'card'},
    ...lines.map(x => el('div', {textContent:t('{what}: {now} on a year earlier, after {before} in the quarter to {date}', {what:t(x.what), now:signed(x.now), before:signed(x.before), date:day(r.prev.end)})}))));
}

// Uses the visitor's own Finnhub key, the same way the portfolio does.
function peCard({el}, c, years) {
  const out = el('div', {className:'card'});
  const say = text => out.replaceChildren(el('strong', {textContent:t('Price compared with earnings (P/E)')}), el('div', {textContent:text}),
    el('div', {className:'meta', textContent:t('The share price divided by last year’s earnings per share. A stock split since then would distort it. High or low is not good or bad on its own.')}));
  const show = price => {
    const pe = priceEarnings(price, years);
    say(pe === null ? t('Not enough data for this company.') : pe <= 0 ? t('No P/E: the company made a loss last year.') : number(pe));
  };
  const key = getKey(), saved = getQuotes()[c.ticker];
  if (years.at(-1)?.eps === undefined) say(t('Not enough data for this company.'));
  else if (!key) say(t('Add your Finnhub key under Portfolio to see this.'));
  else if (Date.now() - saved?.at < 600000) show(saved.price);
  else {
    say(t('Loading price…'));
    fetchQuotes([c.ticker], key).then(({quotes}) => {
      if (getKey() !== key) return;
      saveQuotes({...getQuotes(), ...quotes});
      quotes[c.ticker]?.price ? show(quotes[c.ticker].price) : say(t('Stock prices could not be loaded. Reload to try again.'));
    });
  }
  return out;
}

const big = n => n === undefined ? '–' : n.toLocaleString(locale(), {style:'currency', currency:'USD', notation:'compact', maximumFractionDigits:1});

export function warningCard({el, day}, c) {
  if (!c.flags?.length) return null;
  return el('div', {className:'card warn'}, el('strong', {textContent:t('Worth a look in the last year')}),
    ...c.flags.map(([code, date]) => el('div', {textContent:`${t(WARNINGS[code])} (${day(date)})`})));
}

export function about({el, link}, c) {
  return el('p', {className:'meta'}, c.what ? el('span', {textContent:t('Industry as registered with the SEC: {what}', {what:c.what})}) : null,
    link(`https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(c.name)}`, t('Look it up on Wikipedia')));
}

export async function deepDive(ctx, c) {
  const {el, json, companies} = ctx;
  const all = await json('data/years.json').catch(() => ({}));
  const years = all[Number(c.cik)] ?? [];
  const checks = health(years);
  const chart = (field, label) => {
    if (!years.some(y => y[field] !== undefined)) return null;
    const top = Math.max(...years.map(y => Math.abs(y[field] ?? 0))) || 1;
    return el('div', {className:'card'}, el('strong', {textContent:t(label)}), ...years.map(y => {
      const fill = el('i', {className:(y[field] ?? 0) < 0 ? 'neg' : ''});
      fill.style.width = `${Math.abs(y[field] ?? 0) / top * 100}%`;
      const shown = field === 'dps' ? (y.dps === undefined ? '–' : `$${number(y.dps, 2)}`)
        : field === 'shares' ? (y.shares === undefined ? '–' : y.shares.toLocaleString(locale(), {notation:'compact', maximumFractionDigits:2})) : big(y[field]);
      return el('div', {className:'bar year'}, el('span', {textContent:String(y.year)}), el('span', {}, fill), el('span', {textContent:shown}));
    }));
  };
  const near = similar(companies, c);
  const kept = margins(years), widest = Math.max(1, ...kept.map(x => Math.abs(x.margin)));
  const marginCard = !kept.length ? null : el('div', {className:'card'}, el('strong', {textContent:t('Profit margin: what is left of each 100 in sales')}), ...kept.map(x => {
    const fill = el('i', {className:x.margin < 0 ? 'neg' : ''});
    fill.style.width = `${Math.min(100, Math.abs(x.margin) / widest * 100)}%`;
    return el('div', {className:'bar year'}, el('span', {textContent:String(x.year)}), el('span', {}, fill), el('span', {textContent:`${x.margin < 0 ? '−' : ''}${number(Math.abs(x.margin))}%`}));
  }));
  return [
    quarterChange(ctx, ctx.figures[Number(c.cik)]),
    peCard(ctx, c, years),
    checks.length ? el('h2', {textContent:t('Health check')}) : null,
    checks.length ? el('ul', {className:'list'}, ...checks.map(([text, yes]) => el('li', {className:'line2'}, el('strong', {className:yes ? 'up' : 'down', textContent:yes ? t('Yes') : t('No')}), el('span', {textContent:t(text)})))) : null,
    years.length ? el('h2', {textContent:t('Five years')}) : null,
    chart('sales', 'Sales'), chart('profit', 'Profit'), marginCard, chart('debt', 'Long-term debt'), chart('cash', 'Cash'), chart('dps', 'Dividends per share'),
    chart('shares', 'Number of shares'),
    years.some(y => y.shares !== undefined) ? el('p', {className:'meta', textContent:t('Fewer shares usually means buybacks, more means new shares were issued. A stock split also makes this jump.')}) : null,
    years.length ? el('p', {className:'meta', textContent:t('Yearly figures from SEC filings. A company’s year may not match the calendar year, and a dash means the figure was not found, not that it is zero.')}) : null,
    near.length ? el('h2', {textContent:t('Similar companies')}) : null,
    near.length ? el('div', {className:'chips'}, ...near.map(x => el('a', {className:'tag', href:`#/compare/${c.ticker}/${x.ticker}`, textContent:`${x.ticker} · ${x.name}`}))) : null
  ];
}

function importCard(ctx) {
  const {el, companies, render} = ctx;
  const out = el('div', {role:'status'});
  const file = el('input', {type:'file', accept:'.csv,.txt,text/csv', hidden:true});
  file.onchange = async () => {
    const found = readCsv(await file.files[0].text(), companies);
    file.value = '';
    if (!found) return out.replaceChildren(el('p', {className:'error', textContent:t('The columns were not recognised. The first row needs a ticker or name, a number of shares and a price.')}));
    const add = el('button', {type:'button', textContent:t('Add {n} purchases', {n:found.rows.length})});
    add.onclick = () => {
      const list = getHoldings();
      for (const r of found.rows) {
        const i = list.findIndex(h => !h.kind && h.ticker === r.ticker && (h.currency ?? 'USD') === r.currency);
        if (i < 0) list.push({ticker:r.ticker, currency:r.currency, buy:r.buy, shares:r.shares, price:null, added:new Date().toLocaleDateString('sv-SE')});
        // The file gives no day for these, so the exchange rate split is left out for this holding.
        else list[i] = addBuy(addLot(list[i], r.shares, r.buy), r.shares, r.buy);
      }
      saveHoldings(list);
      render();
    };
    out.replaceChildren(
      el('ul', {className:'list'}, ...found.rows.slice(0, 30).map(r => el('li', {textContent:`${r.ticker}: ${number(r.shares, 4)} × ${number(r.buy, 2)} ${r.currency}`}))),
      found.skipped.length ? el('p', {className:'meta', textContent:t('Skipped {n}: not a purchase, not on the US list, or unreadable. {list}', {n:found.skipped.length, list:found.skipped.slice(0, 8).join(', ')})}) : null,
      found.rows.length ? add : null);
  };
  const pick = el('button', {type:'button', textContent:t('Choose a CSV file')});
  pick.onclick = () => file.click();
  return el('div', {className:'card'}, el('p', {className:'help', textContent:t('Bring in purchases from your broker’s export. Prices without a currency column are read as euros. Check the list before adding, and do not import the same file twice.')}), pick, file, out);
}

function whatIf(ctx, rows) {
  const {el, companies, bars, etfs, shownRate, currency} = ctx;
  const input = el('input', {type:'search', autocomplete:'off', placeholder:t('Stock or ETF'), ariaLabel:t('Stock or ETF')});
  const money = el('input', {inputMode:'decimal', autocomplete:'off', placeholder:t('Amount ({cur})', {cur:currency}), ariaLabel:t('Amount ({cur})', {cur:currency})});
  const hits = el('ul', {className:'chips plain'}), out = el('div');
  let picked = null;
  const paint = () => {
    const n = parseNumber(money.value);
    if (!picked || !n) return out.replaceChildren(money.value.trim() && !n ? el('p', {className:'error', textContent:t('Enter positive numbers without thousands separators, for example 1000 or 12,50.')}) : '');
    const fund = etfs.find(e => e.ticker === picked.ticker);
    const extra = {ticker:picked.ticker, value:n * shownRate, etf:!!fund, countries:fund?.countries, country:picked.country, sector:picked.sector};
    const a = allocation([...rows, extra]);
    out.replaceChildren(el('h3', {textContent:t('By industry')}), bars(a.sectors.map(x => ({...x, name:t(x.label)}))),
      el('h3', {textContent:t('By holding')}), bars(a.holdings.slice(0, 8).map(x => ({...x, name:x.label === 'Cash' ? t('Cash') : x.label}))));
  };
  input.oninput = () => {
    picked = null;
    hits.replaceChildren(...searchCompanies(companies, input.value, 5).map(c => {
      const b = el('button', {type:'button', textContent:`${c.ticker} · ${c.name}`});
      b.onclick = () => { picked = c; input.value = c.ticker; hits.replaceChildren(); paint(); };
      return el('li', {}, b);
    }));
    paint();
  };
  money.oninput = paint;
  return el('div', {className:'card add'}, el('p', {className:'help', textContent:t('See how your mix would change. Nothing is saved.')}), input, hits, money, out);
}

function inside(ctx, rows) {
  const {el, json, companies, shown} = ctx;
  const held = rows.filter(r => r.etf && r.value !== null);
  if (!held.length) return null;
  const out = el('div');
  Promise.all(held.map(r => json(`data/etf/${encodeURIComponent(r.ticker)}.json`).then(d => [r.ticker, d.holdings]).catch(() => null))).then(found => {
    const top = lookThrough(rows, Object.fromEntries(found.filter(Boolean)), companies).slice(0, 10);
    out.replaceChildren(el('ul', {className:'list'}, ...top.map(x => el('li', {className:'line2'}, el('span', {textContent:x.name}),
      el('span', {}, el('strong', {textContent:shown(x.value)}), el('div', {className:'meta', textContent:x.via.map(v => v === 'direct' ? t('directly') : v).join(', ')}))))));
  });
  return el('div', {}, el('h2', {textContent:t('What you really own')}), out,
    el('p', {className:'meta', textContent:t('Your shares plus your slice of each fund’s 50 largest holdings, so smaller positions are missing.')}));
}

function soldCard(ctx) {
  const {el, money, day, hidden} = ctx;
  const sold = getSold();
  if (!sold.length) return null;
  return el('div', {}, el('h2', {textContent:t('Sold')}), el('ul', {className:'list'}, ...[...sold].reverse().map(x => {
    const gain = (x.sell - x.buy) * x.shares;
    return el('li', {className:'line2'}, el('span', {textContent:`${x.ticker}: ${hidden ? '•••' : number(x.shares, 4)} · ${day(x.date)}`}),
      el('strong', {className:gain < 0 ? 'down' : 'up', textContent:`${gain < 0 ? '−' : '+'}${hidden ? '•••' : money(Math.abs(gain), x.currency)}`}));
  })), el('p', {className:'meta', textContent:t('Realised gain before fees and taxes, in the currency you bought in.')}));
}

export function practiceSwitch({el, render}) {
  const on = practising();
  const b = el('button', {type:'button', textContent:on ? t('Back to my real portfolio') : t('Try a practice portfolio'), ariaPressed:String(on)});
  b.onclick = () => { setPractice(!on); render(); };
  return el('div', {className:on ? 'card warn' : 'practice'}, on ? el('p', {textContent:t('Practice mode: nothing here is real money, and your real portfolio is untouched.')}) : null, b);
}

export function portfolioTools(ctx, rows) {
  const {el} = ctx;
  return [inside(ctx, rows), rows.length ? el('h2', {textContent:t('What if')}) : null, rows.length ? whatIf(ctx, rows) : null];
}
export function holdingTools(ctx) {
  const {el} = ctx;
  return [soldCard(ctx), el('h2', {textContent:t('Import from your broker')}), importCard(ctx)];
}
