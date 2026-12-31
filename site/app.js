import {getFollows, toggleFollow, getHoldings, saveHoldings, saveFollows, getSold, saveSold, practising} from './store.js';
import {discover} from './discover.js';
import {warningCard, about, deepDive, practiceSwitch, portfolioTools, holdingTools} from './tools.js';
import {eventLabels} from './events.js';
import {CALENDAR} from './insight.js';
import {notifyCard, syncPush} from './notify.js';
import {makeBackup, readBackup} from './backup.js';
import {overlap} from './overlap.js';
import {fetchQuotes, getKey, setKey, getQuotes, saveQuotes} from './quotes.js';
import {parseNumber, makeHolding, summarize, allocation, periodChange, addBuy, rateOf} from './portfolio.js';
import {getHistory, saveHistory, addPoint, complete, yearlyDividends} from './history.js';
import {MAP} from './world.js';
import {loadCoins, fetchLive} from './crypto.js';
import {describe} from './results.js';
import {searchCompanies, searchAssets} from './search.js';
import {t, place, number, lang, setLang, locale} from './i18n.js';
import {fxParts, addLot, yearly, backupDue} from './yours.js';
import {icsFile, stockEvents} from './ics.js';
import {splitCards, noteCards, fxLine, fxSummary, crowded, timelineCard, yearsNeeded, benchmarkCard} from './yours-ui.js';

const view = document.querySelector('#view');
const q = document.querySelector('#q');
const results = document.querySelector('#results');
let companies = [], news = {items:[]}, allNews = [], latest = {items:[]}, figures = {}, dividends = {}, fx = null, coins = [], live = {}, addForm = null, etfs = [];

// All outside text goes in through textContent, never as HTML.
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(c => c != null));
  return node;
}
const link = (url, text) => el('a', {href:url, textContent:text, target:'_blank', rel:'noopener noreferrer'});
const when = iso => iso ? new Date(iso).toLocaleString(locale(), {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'}) : '';
const json = async url => { const r = await fetch(url, {cache:'no-cache'}); if (!r.ok) throw new Error(r.status); return r.json(); };

const badge = () => el('span', {className:'new', textContent:t('New')});
// News sites you chose not to see, kept in this browser.
const mutedSources = () => { try { const list = JSON.parse(localStorage.getItem('yx.muted')); return Array.isArray(list) ? list : []; } catch { return []; } };
function mute(list) {
  write('yx.muted', JSON.stringify(list));
  news.items = allNews.filter(a => !list.includes(a.source));
  render();
}
const muteButton = source => { const b = el('button', {type:'button', className:'mute', textContent:t('Hide this site'), title:t('Hide {source}', {source})}); b.onclick = () => mute([...mutedSources(), source]); return b; };
const mutedList = () => !mutedSources().length ? null : el('div', {className:'chips'}, el('span', {className:'meta', textContent:t('Hidden sites (tap to show again):')}),
  ...mutedSources().map(source => { const b = el('button', {type:'button', className:'mute', textContent:source}); b.onclick = () => mute(mutedSources().filter(x => x !== source)); return b; }));
const newsList = (items, empty, isNew = () => false) => !items.length ? el('p', {className:'empty', textContent:empty}) :
  el('ul', {className:'list'}, ...items.map(a => el('li', {}, isNew(a.url) ? badge() : null, link(a.url, a.title),
    el('div', {className:'meta'}, el('span', {textContent:`${a.source} · ${when(a.time)}`}),
      ...a.tickers.map(x => el('a', {className:'tag', href:`#/stock/${x}`, textContent:x})), a.source ? muteButton(a.source) : null))));

const filingList = (items, isNew = () => false) => !items.length ? el('p', {className:'empty', textContent:t('No recent filings.')}) :
  el('ul', {className:'list'}, ...items.map(f => el('li', {}, isNew(f.url) ? badge() : null, link(f.url, `${f.prefix ?? ''}${eventLabels(f.items).map(x => t(x)).join(', ') || t(f.label)} (${f.form})`),
    el('div', {className:'meta', textContent:f.date}))));

function followButton(ticker) {
  const b = el('button', {type:'button'});
  const paint = () => { const on = getFollows().includes(ticker); b.textContent = on ? t('Following') : t('Follow'); b.setAttribute('aria-pressed', on); };
  b.onclick = () => { toggleFollow(ticker); paint(); keepPushCurrent(); };
  paint();
  return b;
}

// From a stock's page straight to the form, with it already picked.
let toAdd = null, showForm = false;
function addButton(asset) {
  const b = el('button', {type:'button', textContent:t('Add to portfolio')});
  b.onclick = () => { addForm = null; toAdd = asset; location.hash = '#/portfolio/holdings'; };
  return b;
}

function chart(ticker, extra = {}) {
  const box = el('div', {className:'chart'});
  const b = el('button', {type:'button', textContent:t('Load price chart')});
  b.onclick = () => {
    const holder = el('div', {className:'tradingview-widget-container'}, el('div', {className:'tradingview-widget-container__widget'}),
      el('div', {className:'tradingview-widget-copyright'}, link('https://www.tradingview.com/', t('Chart by TradingView'))));
    const s = el('script', {src:'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js', async:true});
    s.textContent = JSON.stringify({symbol:ticker.replace('-', '.'), interval:'D', theme:(document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')), width:'100%', height:400, ...extra});
    holder.append(s);
    box.replaceChildren(holder);
  };
  box.append(b, el('p', {className:'meta'}, t('Loading the chart connects your browser to TradingView, which may store cookies. Data is delayed.'), ' ', el('a', {href:'#/privacy', textContent:t('Privacy')})));
  return box;
}

// Splits and old exchange rates, for the holdings.
let splits = {}, benchmark = null;
const past = {}, askedYears = new Set();
function needRates(holdings) {
  const missing = yearsNeeded(holdings).filter(y => !askedYears.has(y));
  if (!missing.length) return;
  missing.forEach(y => askedYears.add(y));
  Promise.all(missing.map(y => json(`data/fxhist/${y}.json`).then(d => Object.assign(past, d)).catch(() => null)))
    .then(found => { if (found.some(Boolean) && location.hash.startsWith('#/portfolio')) render(); });
}
const ratesNow = () => ({...fx?.rates, USD:fx?.usdPerEur});

const resultsOf = c => figures[Number(c?.cik)];
const dividendOf = c => dividends[Number(c?.cik)];
const day = d => new Date(d).toLocaleDateString(locale(), {day:'numeric', month:'short', year:'numeric'});

function resultsCard(c) {
  const r = resultsOf(c), lines = describe(r);
  return el('div', {className:'card'},
    ...(lines.length ? lines.map(t => el('div', {textContent:t})) : [el('div', {className:'empty', textContent:t('Not enough data for this company.')})]),
    lines.length ? el('div', {className:'meta', textContent:t('Quarter ended {date}, from SEC filings. This is how the business did, not where the price is going.', {date:day(r.end)})}) : null);
}

const insiderList = items => !items?.length ? el('p', {className:'empty', textContent:items ? t('No market buys or sells by insiders in the last 90 days.') : t('Not collected yet.')}) :
  el('div', {}, el('ul', {className:'list'}, ...items.slice(0, 8).map(x => el('li', {},
    el('div', {}, el('strong', {className:x.type === 'bought' ? 'up' : 'down', textContent:x.type === 'bought' ? t('Bought') : t('Sold')}),
      ' ' + t(x.value ? '{n} shares for {sum}' : '{n} shares', {n:number(x.shares, 0), sum:usd(x.value)})),
    el('div', {className:'meta'}, el('span', {textContent:`${x.owner}, ${t(x.role)}`}), el('span', {textContent:day(x.date)}),
      x.planned ? el('span', {textContent:t('Set up in advance')}) : null, link(x.url, t('SEC report')))))),
    el('p', {className:'meta', textContent:t('Sales often have ordinary reasons, such as taxes or a house. Not a signal on its own.')}));

function comparePicker(ticker) {
  const input = el('input', {type:'search', autocomplete:'off', placeholder:t('Compare with another stock'), ariaLabel:t('Compare with another stock')});
  const list = el('ul', {className:'chips plain'});
  input.oninput = () => list.replaceChildren(...searchCompanies(companies.filter(c => !c.etf && c.ticker !== ticker), input.value).map(c =>
    el('li', {}, el('a', {className:'tag', href:`#/compare/${ticker}/${c.ticker}`, textContent:`${c.ticker} · ${c.name}`}))));
  return el('div', {}, input, list);
}

function versus(x, y) {
  const a = companies.find(c => c.ticker === x && !c.etf), b = companies.find(c => c.ticker === y && !c.etf);
  if (!a || !b) return [el('p', {textContent:t('Stock not found. Try the search.')})];
  const big = n => n.toLocaleString(locale(), {style:'currency', currency:'USD', notation:'compact', maximumFractionDigits:1});
  const figure = (c, k) => resultsOf(c)?.[k] ? big(resultsOf(c)[k][0]) : '–';
  const growth = c => { const s = resultsOf(c)?.sales; return s && s[1] > 0 ? pct((s[0] - s[1]) / s[1] * 100) : '–'; };
  const rows = [[t('Industry'), c => c.sector ? t(c.sector) : '–'], [t('Country'), c => c.country ? place(c.country) : '–'],
    [t('Sales, latest quarter'), c => figure(c, 'sales')], [t('Sales on a year earlier'), growth], [t('Profit, latest quarter'), c => figure(c, 'profit')],
    [t('Quarter ended'), c => resultsOf(c) ? day(resultsOf(c).end) : '–'], [t('Dividends per share, last year'), c => dividendOf(c) ? usd(dividendOf(c).dps) : '–'],
    [t('Next report (estimated)'), c => c.next ? day(c.next) : '–']];
  const head = c => el('a', {className:'tag', href:`#/stock/${c.ticker}`, textContent:c.ticker});
  return [el('h1', {textContent:`${a.ticker} · ${b.ticker}`}),
    el('ul', {className:'list'}, el('li', {className:'versus'}, el('span'), head(a), head(b)),
      ...rows.map(([label, value]) => el('li', {className:'versus'}, el('span', {className:'meta', textContent:label}), el('span', {}, value(a)), el('span', {}, value(b))))),
    el('p', {className:'meta', textContent:t('From SEC filings. Companies end their quarters on different days. This is not a recommendation.')})];
}

const mineList = () => [...new Set([...getFollows(), ...getHoldings(true).filter(h => !h.kind).map(h => h.ticker)])];
// What the other page files need from this one.
const ui = () => ({el, link, json, day, usd, money, shown, bars, render, companies, figures, dividends, etfs, news:news.items, mine:mineList(),
  today:new Date().toLocaleDateString('sv-SE'), hidden:hidden(), currency:showCurrency(), shownRate:rate(showCurrency())});

// Report days of your stocks and Fed decision days, as a file for your calendar.
function calendarButton(tickers) {
  const events = stockEvents(tickers.map(x => companies.find(c => c.ticker === x)).filter(Boolean), CALENDAR, new Date().toLocaleDateString('sv-SE'), t);
  if (!events.length) return null;
  const b = el('button', {type:'button', textContent:t('Add dates to your calendar')});
  b.onclick = () => {
    const url = URL.createObjectURL(new Blob([icsFile(events)], {type:'text/calendar'}));
    el('a', {href:url, download:'yxwatch.ics'}).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  return el('div', {className:'calendar'}, b, el('p', {className:'meta', textContent:t('{n} dates: estimated report days of your stocks and Fed decision days. The file does not update itself.', {n:events.length})}));
}

async function today() {
  const mine = mineList(), {today:now} = ui();
  const weekAhead = new Date(Date.now() + 7 * 86400000).toLocaleDateString('sv-SE'), since = new Date(Date.now() - 4 * 86400000).toLocaleDateString('sv-SE');
  const reports = mine.map(x => companies.find(c => c.ticker === x)).filter(c => c?.next && c.next >= now && c.next <= weekAhead);
  const events = CALENDAR.filter(e => e.date >= now && e.date <= weekAhead);
  const filed = (await Promise.all(mine.slice(0, 40).map(async ticker => {
    const d = await json(`data/filings/${encodeURIComponent(ticker)}.json`).catch(() => null);
    return (d?.items ?? []).filter(f => f.date >= since).map(f => ({...f, prefix:`${ticker}: `}));
  }))).flat().sort((a, b) => b.date.localeCompare(a.date));
  const due = [...reports.map(c => ({date:c.next, what:t('{ticker} report (estimated)', {ticker:c.ticker})})), ...events.map(e => ({date:e.date, what:t(e.what)}))].sort((a, b) => a.date.localeCompare(b.date));
  return [el('h1', {textContent:t('Your briefing')}), el('p', {className:'meta', textContent:day(now)}),
    el('h2', {textContent:t('Coming this week')}),
    due.length ? el('ul', {className:'list'}, ...due.map(e => el('li', {className:'line2'}, el('strong', {textContent:day(e.date)}), el('span', {textContent:e.what})))) : el('p', {className:'empty', textContent:t('Nothing coming up.')}),
    calendarButton(mine),
    !mine.length ? el('p', {className:'empty', textContent:t('Follow a stock or add it to your portfolio and its news shows up here. Your list stays in this browser.')}) : null,
    mine.length ? el('h2', {textContent:t('Filed in the last few days')}) : null, mine.length ? filingList(filed) : null,
    mine.length ? el('h2', {textContent:t('Headlines')}) : null, mine.length ? newsList(news.items.filter(a => a.tickers.some(x => mine.includes(x))).slice(0, 10), t('No headlines for your stocks in the last update.')) : null,
    el('h2', {textContent:t('Notifications')}), notifyCard(ui())];
}

// A list of tickers someone sent you.
function sharedList(text) {
  const found = text.split(',').map(x => companies.find(c => c.ticker === x)).filter(Boolean).slice(0, 50);
  const all = el('button', {type:'button', textContent:t('Follow all of these')});
  all.onclick = () => { saveFollows([...new Set([...getFollows(), ...found.map(c => c.ticker)])]); location.hash = '#/following'; };
  return [el('h1', {textContent:t('A list shared with you')}),
    found.length ? el('ul', {className:'list'}, ...found.map(c => el('li', {}, el('a', {className:'tag', href:`#/${c.etf ? 'etf' : 'stock'}/${c.ticker}`, textContent:c.ticker}), ` ${c.name}`))) : el('p', {className:'empty', textContent:t('Nothing here yet.')}),
    found.length ? all : null];
}

function shareButton(tickers) {
  const b = el('button', {type:'button', textContent:t('Share this list')});
  b.onclick = () => {
    const url = `${location.origin}/#/shared/${tickers.join(',')}`;
    (navigator.share ? navigator.share({url}) : navigator.clipboard.writeText(url).then(() => b.textContent = t('Link copied. Friends also need an invite code.'))).catch(() => {});
  };
  return b;
}

async function stock(ticker) {
  const c = companies.find(x => x.ticker === ticker);
  if (!c) return [el('p', {textContent:t('Stock not found. Try the search.')})];
  let filings = null;
  if (c.hasFilings) filings = await json(`data/filings/${c.ticker}.json`).then(d => d.items).catch(() => null);
  const insiders = c.hasFilings ? await json(`data/insiders/${c.ticker}.json`).then(d => d.items).catch(() => null) : null;
  return [
    el('div', {className:'title'}, el('h1', {textContent:`${c.ticker} · ${c.name}`}), el('div', {className:'actions'}, followButton(c.ticker), addButton({type:'stock', ticker:c.ticker, name:c.name}))),
    about(ui(), c), warningCard(ui(), c),
    comparePicker(c.ticker),
    chart(c.ticker),
    el('h2', {textContent:t('How the business is doing')}), resultsCard(c),
    c.next ? el('p', {}, t('Next report expected around {date}. An estimate from past reports, not an announced date.', {date:day(c.next)})) : null,
    dividendOf(c) ? el('p', {}, t('Dividends declared: {sum} per share in the year to {date}. A later stock split would change this.', {sum:usd(dividendOf(c).dps), date:day(dividendOf(c).end)})) : null,
    ...await deepDive(ui(), c),
    el('h2', {textContent:t('Insiders buying and selling')}), insiderList(insiders),
    el('h2', {textContent:t('Timeline')}), timelineCard(ui(), c, filings, insiders),
    el('p', {}, link(`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${c.cik}`, t('See filings on SEC EDGAR')))
  ];
}

const monthOf = (asOf, back) => { const d = new Date(`${asOf.slice(0, 7)}-15`); d.setMonth(d.getMonth() - back); return d.toLocaleDateString(locale(), {month:'short', year:'numeric'}); };

function etfList() {
  return [el('h1', {textContent:t('US ETFs')}),
    etfs.length ? el('ul', {className:'list'}, ...etfs.map(e => el('li', {}, el('a', {className:'tag', href:`#/etf/${e.ticker}`, textContent:e.ticker}), ` ${e.name}`)))
      : el('p', {className:'empty', textContent:t('ETF data is not available right now.')}),
    el('p', {className:'meta', textContent:t('A selection of popular US-listed ETFs. European ETFs do not file with the SEC, so they are not here.')})];
}

function compare(d) {
  if (!d.all) return el('p', {className:'empty', textContent:t('Not available for this ETF yet.')});
  const pick = el('select', {ariaLabel:t('ETF to compare with')}, el('option', {value:'', textContent:t('Compare with…')}),
    ...etfs.filter(e => e.ticker !== d.ticker).map(e => el('option', {value:e.ticker, textContent:`${e.ticker} · ${e.name}`})));
  const out = el('div');
  pick.onchange = async () => {
    const other = pick.value && await json(`data/etf/${pick.value}.json`).catch(() => null);
    if (!other?.all) return out.replaceChildren(pick.value ? el('p', {className:'empty', textContent:t('Could not load that ETF.')}) : '');
    const o = overlap(d, other);
    out.replaceChildren(
      el('p', {className:'total', textContent:t('{n}% overlap', {n:number(o.percent)})}),
      el('p', {className:'meta', textContent:t('{n} holdings are in both. Small positions (under 0.01%) are not counted.', {n:o.count})}),
      o.count ? el('ul', {className:'list'}, el('li', {className:'line meta'}, el('span', {textContent:t('Biggest in both')}), el('span', {textContent:d.ticker}), el('span', {textContent:other.ticker})),
        ...o.shared.map(x => el('li', {className:'line'}, el('span', {textContent:x.name}), el('span', {textContent:`${number(x.a, 2)}%`}), el('strong', {textContent:`${number(x.b, 2)}%`})))) : '');
  };
  return el('div', {}, pick, out);
}

async function etf(ticker) {
  const d = etfs.some(e => e.ticker === ticker) && await json(`data/etf/${encodeURIComponent(ticker)}.json`).catch(() => null);
  if (!d) return [el('p', {textContent:t('ETF not found.')}), el('a', {href:'#/etfs', textContent:t('All ETFs')})];
  const countries = Object.entries(d.countries).map(([label, share]) => ({label, share})).filter(c => c.share >= 0.05).sort((a, b) => b.share - a.share);
  return [
    el('div', {className:'title'}, el('h1', {textContent:`${d.ticker} · ${d.name}`}), el('div', {className:'actions'}, addButton({type:'etf', ticker:d.ticker, name:d.name}))),
    el('h2', {textContent:t('Past performance')}),
    chart(d.ticker, {range:'12M', withdateranges:true}),
    el('div', {className:'card'}, ...d.returns.map((r, i) => r === null ? null : el('div', {}, `${monthOf(d.asOf, 2 - i)}: `, pct(r))).filter(Boolean),
      el('div', {className:'meta', textContent:t('Monthly total returns as reported to the SEC. Past performance says nothing certain about the future.')})),
    el('h2', {textContent:t('Overlap with another ETF')}), compare(d),
    el('h2', {textContent:t('Countries')}), worldMap(countries), bars(countries.slice(0, 12)),
    el('h2', {textContent:t('Largest holdings ({shown} of {all})', {shown:d.holdings.length, all:d.count})}),
    el('ul', {className:'list'}, ...d.holdings.map(h => el('li', {className:'line'}, el('span', {textContent:h.name}), el('span', {className:'meta', textContent:place(h.country)}), el('strong', {textContent:`${number(h.weight, 2)}%`})))),
    el('p', {className:'meta'}, t('Holdings as of {date}. Funds publish these months later.', {date:day(d.asOf)}) + ' ', link(d.source.replace('primary_doc.xml', ''), t('SEC filing')))
  ];
}

function reportingSoon(tickers) {
  const soon = tickers.map(x => companies.find(c => c.ticker === x)).filter(c => c?.next).sort((a, b) => a.next.localeCompare(b.next));
  return !soon.length ? [] : [el('h2', {textContent:t('Next reports (estimated)')}),
    el('ul', {className:'list'}, ...soon.map(c => el('li', {}, el('a', {className:'tag', href:`#/stock/${c.ticker}`, textContent:c.ticker}), ` ${day(c.next)}`)))];
}

// A line for the total and a dashed one for what was paid.
function historyCard(points) {
  if (points.length < 2) return el('p', {className:'meta', textContent:t('Your history starts today. Come back another day to see a line.')});
  const ns = 'http://www.w3.org/2000/svg';
  const all = points.flatMap(p => [p.v, p.c]), low = Math.min(...all), span = Math.max(...all) - low || 1;
  const start = Date.parse(points[0].d), length = Date.parse(points.at(-1).d) - start || 1;
  const path = (field, name) => {
    const line = document.createElementNS(ns, 'polyline');
    line.setAttribute('points', points.map(p => `${(4 + (Date.parse(p.d) - start) / length * 592).toFixed(1)},${(156 - (p[field] - low) / span * 152).toFixed(1)}`).join(' '));
    line.setAttribute('class', name);
    return line;
  };
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 600 160');
  svg.setAttribute('class', 'history');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', t('Portfolio value over time'));
  svg.append(path('c', 'paid'), path('v', 'worth'));
  return el('div', {className:'card'}, svg,
    el('div', {className:'meta', textContent:t('{from} to {to}: {a} to {b}. Dashed line: what you paid. Adding or removing holdings moves both.', {from:day(points[0].d), to:day(points.at(-1).d), a:shown(points[0].v), b:shown(points.at(-1).v)})}));
}

// What was already on "My stocks" at the last visit. Nothing is marked on the very first one.
let seen = null;
function unseen(urls) {
  if (!seen) { try { seen = new Set(JSON.parse(read('yx.seen')) ?? []); } catch { seen = new Set(); } }
  write('yx.seen', JSON.stringify([...new Set([...urls, ...seen])].slice(0, 600)));
  return url => seen.size > 0 && !seen.has(url);
}

// Three steps for someone who is new. Shown until dismissed or something is followed or held.
function guideCard(always) {
  if (!always && (read('yx.guide') === '1' || mineList().length || getHoldings(true).length)) return null;
  const other = el('button', {type:'button', textContent:lang === 'de' ? 'Show in English' : 'Auf Deutsch anzeigen'});
  other.onclick = () => { setLang(lang === 'de' ? 'en' : 'de'); location.reload(); };
  const done = el('button', {type:'button', textContent:t('Got it')});
  done.onclick = () => { write('yx.guide', '1'); if (always) location.hash = '#/'; else render(); };
  const step = (title, text, go) => el('li', {}, el('strong', {textContent:t(title)}), el('div', {textContent:t(text)}), go);
  const to = (href, text) => el('a', {className:'tag', href, textContent:t(text)});
  return el('div', {className:'card guide'}, el('strong', {textContent:t('New here? Three steps')}),
    el('ol', {},
      step('Put YXWatch on your Home Screen', 'On iPhone, open this page in Safari, tap Share, then “Add to Home Screen”. Do this first: the Home Screen app keeps its own data.'),
      step('Follow a stock', 'Search for a company at the top, open it and tap Follow. Its news then shows under My stocks.', to('#/following', 'My stocks')),
      step('Add what you own', 'Open Portfolio, search for what you bought and enter how much. It stays on your device.', to('#/portfolio/holdings', 'Portfolio'))),
    el('div', {className:'chips'}, done, other));
}

const STALE_HOURS = 6;
const staleNote = () => Date.now() - Date.parse(news.updated) > STALE_HOURS * 3600000
  ? el('div', {className:'card warn', textContent:t('No new headlines since {when}. The news source or the updates may be stuck.', {when:when(news.updated)})}) : null;

function market() {
  const mine = mineList();
  const only = mine.length > 0 && read('yx.mineonly') === '1';
  const box = el('input', {type:'checkbox', checked:only});
  box.onchange = () => { write('yx.mineonly', box.checked ? '1' : ''); render(); };
  const items = only ? news.items.filter(a => a.tickers.some(x => mine.includes(x))) : news.items;
  const filings = only ? latest.items.filter(f => mine.includes(f.ticker)) : latest.items;
  return [el('h1', {textContent:t('Market news')}), news.updated ? el('p', {className:'meta', textContent:t('Updated {when}', {when:when(news.updated)})}) : null,
    staleNote(), guideCard(false),
    mine.length ? el('label', {className:'check'}, box, ` ${t('Only my stocks')}`) : null,
    mutedList(),
    newsList(items, only ? t('No headlines for your stocks in the last update.') : t('No market headlines right now.')),
    el('h2', {textContent:t('Latest company filings')}),
    filingList(filings.map(f => ({...f, prefix:`${f.ticker} · ${f.name}: `})))];
}

async function following() {
  const follows = mineList();
  if (!follows.length) return [el('h1', {textContent:t('My stocks')}), el('p', {className:'empty', textContent:t('Follow a stock or add it to your portfolio and its news shows up here. Your list stays in this browser.')})];
  const recent = await Promise.all(follows.map(async ticker => {
    const d = await json(`data/filings/${encodeURIComponent(ticker)}.json`).catch(() => null);
    return (d?.items ?? []).slice(0, 3).map(f => ({...f, prefix:`${ticker}: `}));
  }));
  const mine = news.items.filter(a => a.tickers.some(x => follows.includes(x)));
  const filed = recent.flat().sort((a, b) => b.date.localeCompare(a.date));
  const isNew = unseen([...mine, ...filed].map(x => x.url));
  return [
    el('h1', {textContent:t('My stocks')}),
    el('div', {className:'chips'}, ...follows.map(x => el('a', {className:'tag', href:`#/stock/${x}`, textContent:x}))),
    el('div', {className:'chips'}, el('a', {className:'tag', href:'#/today', textContent:t('Your briefing')}), shareButton(follows)),
    ...reportingSoon(follows),
    calendarButton(follows),
    el('h2', {textContent:t('News')}), newsList(mine, t('No headlines for your stocks in the last update.'), isNew),
    el('h2', {textContent:t('Latest filings')}), filingList(filed, isNew)
  ];
}

const TYPES = {stock:t('US-listed stock'), etf:t('US-listed ETF'), crypto:t('Crypto'), own:t('Added by you')};

// The currency totals are shown in. Falls back to dollars while its rate is not there.
const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
const currencies = () => ['EUR', 'USD', ...Object.keys(fx?.rates ?? {}).filter(c => c !== 'USD').sort()];
const rate = cur => rateOf(cur, fx?.usdPerEur, fx?.rates);
const showCurrency = () => { const c = read('yx.cur'); return c && rate(c) ? c : 'USD'; };
const inCurrency = dollars => money(dollars / rate(showCurrency()), showCurrency());
// "Hide amounts" covers what is yours; percentages and market prices stay.
const hidden = () => read('yx.hide') === '1';
const shown = dollars => hidden() ? '•••' : inCurrency(dollars);

const usd = n => n.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', {style:'currency', currency:'USD'});
const signed = (gain, pct) => el('span', {className:gain < 0 ? 'down' : 'up', textContent:`${gain < 0 ? '−' : '+'}${shown(Math.abs(gain))} (${number(Math.abs(pct))}%)`});

const money = (n, currency = 'USD') => n.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', {style:'currency', currency});
const pct = n => el('span', {className:n < 0 ? 'down' : 'up', textContent:`${n < 0 ? '−' : '+'}${number(Math.abs(n))}%`});

// Fetches coin prices once per visit (and for newly added coins), then redraws.
let coinsAsked = null, coinError = false;
function needCoins() {
  coinsAsked ??= loadCoins().then(list => { coins = list; coinError = false; for (const c of list) live[c.id] = c; })
    .catch(() => { coinError = true; coinsAsked = null; });
  return coinsAsked;
}
async function refreshHeld(holdings) {
  const ids = holdings.filter(h => h.kind === 'crypto' && !live[h.id]).map(h => h.id);
  if (!ids.length || coinError) return;
  await needCoins();
  const rest = ids.filter(id => !live[id]);
  if (rest.length) (await fetchLive(rest).catch(() => [])).forEach(c => live[c.id] = c);
  if (rest.every(id => live[id]) && location.hash.startsWith('#/portfolio')) render();
}

// Stock prices, only for visitors who added a Finnhub key. A price is asked for again after 10 minutes.
let quoteError = null, quoting = false;
async function refreshQuotes(holdings) {
  const key = getKey();
  if (!key || quoting || quoteError) return;
  const saved = getQuotes();
  const due = [...new Set(holdings.filter(h => !h.kind).map(h => h.ticker))].filter(x => !(Date.now() - saved[x]?.at < 600000)).slice(0, 50);
  if (!due.length) return;
  quoting = true;
  const {quotes, error} = await fetchQuotes(due, key);
  quoting = false;
  if (getKey() !== key) return; // removed or changed while we were asking
  quoteError = error;
  saveQuotes({...getQuotes(), ...quotes});
  if (location.hash.startsWith('#/portfolio')) render();
}

function keyCard() {
  if (getKey()) {
    const remove = el('button', {type:'button', textContent:t('Remove key')});
    remove.onclick = () => { setKey(''); quoteError = null; render(); };
    return el('div', {className:'card'}, el('p', {className:'help', textContent:t('Stock and ETF prices load with your Finnhub key. Removing it also deletes the saved prices and the history.')}), remove);
  }
  const input = el('input', {type:'password', name:'fhkey', autocomplete:'off', ariaLabel:t('Finnhub API key'), placeholder:t('Finnhub API key')});
  const form = el('form', {className:'card add'},
    el('p', {className:'help'}, t('To load US stock and ETF prices by themselves, create a free account at Finnhub and paste your own key here. It stays in this browser. Their free plan is for private, personal use only.') + ' ',
      link('https://finnhub.io/register', t('Get a free key'))),
    input, el('button', {type:'submit', textContent:t('Save key')}));
  form.onsubmit = e => { e.preventDefault(); if (!input.value.trim()) return; setKey(input.value); quoteError = null; render(); };
  return form;
}

const bars = items => el('div', {}, ...items.map(x => {
  const fill = el('i');
  fill.style.width = `${x.share}%`;
  return el('div', {className:'bar'}, el('span', {textContent:x.name ?? place(x.label)}), el('span', {}, fill), el('span', {textContent:`${number(x.share)}%`}));
}));

function worldMap(countries) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 720 280');
  svg.setAttribute('class', 'map');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', t('World map of the countries in your portfolio'));
  const shares = new Map(countries.map(c => [c.label, c.share]));
  const top = Math.max(1, ...countries.filter(c => MAP[c.label]).map(c => c.share));
  for (const [name, d] of Object.entries(MAP)) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    const share = shares.get(name);
    if (share) {
      path.setAttribute('class', 'held');
      path.style.fillOpacity = 0.35 + 0.65 * share / top;
      const title = document.createElementNS(ns, 'title');
      title.textContent = `${place(name)}: ${number(share)}%`;
      path.append(title);
    }
    svg.append(path);
  }
  return svg;
}

function breakdown(rows) {
  const a = allocation(rows);
  if (!a.holdings.length) return [];
  const offMap = a.countries.filter(c => !MAP[c.label] && !['Crypto', 'Cash', 'Unknown'].includes(c.label));
  return [
    el('h2', {textContent:t('By holding')}), bars(a.holdings.map(x => ({...x, name:x.label === 'Cash' ? t('Cash') : x.label}))),
    el('h2', {textContent:t('By industry')}), bars(a.sectors.map(x => ({...x, name:t(x.label)}))),
    el('h2', {textContent:t('By country')}), worldMap(a.countries), bars(a.countries),
    offMap.length ? el('p', {className:'meta', textContent:t('Too small to show on the map: {list}.', {list:offMap.map(c => place(c.label)).join(', ')})}) : null,
    el('p', {className:'meta', textContent:t('A stock’s country is where the company has its business address. An ETF is split by the countries of what it holds.')})
  ];
}

// The add form: search first; the other fields appear once something is picked.
function buildForm() {
  const select = (name, options, value) => {
    const node = el('select', {name}, ...options.map(([v, t]) => el('option', {value:v, textContent:t})));
    if (value) node.value = value;
    return node;
  };
  const labelled = (text, node) => el('label', {}, el('span', {textContent:text}), node);
  const input = el('input', {name:'asset', autocomplete:'off', placeholder:t('Name or ticker, e.g. Nvidia'), role:'combobox', ariaExpanded:'false', ariaAutoComplete:'list'});
  const list = el('ul', {className:'suggest', role:'listbox', hidden:true});
  const chosen = el('div', {className:'meta'});
  const country = select('country', Object.keys(MAP).map(n => [n, place(n)]).sort((a, b) => a[1].localeCompare(b[1])), 'Germany');
  const countryRow = labelled(t('Country'), country);
  const mode = select('mode', [['shares', t('How many I bought')], ['money', t('How much money I put in')]]);
  const amount = el('input', {name:'amount', inputMode:'decimal', autocomplete:'off'});
  const currency = select('currency', currencies().map(c => [c, c]), 'EUR');
  const amountLabel = el('span'), buyLabel = el('span');
  const buy = el('input', {name:'buy', inputMode:'decimal', autocomplete:'off'});
  const error = el('p', {className:'error', role:'alert'});
  const bought = el('input', {name:'date', type:'date', max:new Date().toLocaleDateString('sv-SE')});
  const why = el('textarea', {name:'note', rows:2, maxLength:500});
  const rest = el('div', {className:'steps', hidden:true}, countryRow, labelled(t('What do you know?'), mode),
    el('div', {className:'pair'}, el('label', {}, amountLabel, amount), labelled(t('Currency'), currency)),
    el('label', {}, buyLabel, buy), labelled(t('When did you buy it? (optional)'), bought), labelled(t('Why are you buying it? (optional)'), why),
    el('button', {type:'submit', textContent:t('Add to portfolio')}), error);

  let picked = null, hits = [], active = 0;
  const words = () => {
    const coin = picked?.type === 'crypto';
    amountLabel.textContent = mode.value === 'money' ? t('Money put in') : coin ? t('Number of coins') : t('Number of shares');
    buyLabel.textContent = t(coin ? 'Price per coin when you bought ({cur})' : 'Price per share when you bought ({cur})', {cur:currency.value});
  };
  mode.onchange = currency.onchange = words;
  const close = () => { list.hidden = true; input.ariaExpanded = 'false'; };
  const choose = a => {
    picked = a;
    input.value = a.type === 'own' ? a.name : `${a.ticker} · ${a.name}`;
    chosen.textContent = a.type === 'own' ? t('Not on the US list.') : TYPES[a.type];
    countryRow.hidden = a.type !== 'own';
    rest.hidden = false;
    error.textContent = '';
    words(); close();
  };
  const paint = () => {
    list.replaceChildren(...hits.map((a, i) => el('li', {role:'option', ariaSelected:String(i === active), onpointerdown:e => e.preventDefault(), onclick:() => choose(a)},
      el('span', {textContent:a.type === 'own' ? t('Not listed? Add “{name}” yourself', {name:a.name}) : `${a.ticker} · ${a.name}`}),
      a.type === 'own' ? null : el('small', {textContent:TYPES[a.type]}))));
    list.hidden = !hits.length;
    input.ariaExpanded = String(!!hits.length);
  };
  const find = () => {
    const text = input.value.trim();
    hits = text ? [...searchAssets(companies, coins, text), {type:'own', name:text.slice(0, 60)}] : [];
    paint();
  };
  input.onfocus = () => { if (!coins.length) needCoins().then(() => { if (!picked && document.activeElement === input) find(); }); };
  input.oninput = () => { picked = null; rest.hidden = true; chosen.textContent = ''; active = 0; find(); };
  input.onblur = close;
  input.onkeydown = e => {
    if (e.key === 'Enter' && !picked) e.preventDefault();
    if (list.hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); active = (active + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; paint(); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(hits[active]); }
    else if (e.key === 'Escape') close();
  };

  const form = el('form', {className:'card add'}, el('div', {className:'picker'}, labelled(t('What did you buy?'), input), list), chosen, rest);
  form.onsubmit = e => {
    e.preventDefault();
    if (!picked) return;
    if (!rate(currency.value)) return error.textContent = t('That exchange rate is not available right now. Please use USD.');
    const a = parseNumber(amount.value), b = parseNumber(buy.value);
    if (!a || !b) return error.textContent = t('Enter positive numbers without thousands separators, for example 1000 or 12,50.');
    const what = picked.type === 'own' ? {kind:'own', ticker:picked.name, name:picked.name, country:country.value}
      : picked.type === 'crypto' ? {kind:'crypto', ticker:picked.ticker, id:picked.id, name:picked.name} : {ticker:picked.ticker};
    const today = new Date().toLocaleDateString('sv-SE'), text = why.value.trim();
    if (bought.value > today) return error.textContent = t('That date is in the future.');
    Object.assign(what, {added:today}, bought.value ? {date:bought.value} : null, text ? {note:{text, date:today}} : null);
    saveHoldings([...getHoldings(), makeHolding({...what, currency:currency.value, buy:b, mode:mode.value, amount:a, price:null})]);
    addForm = null;
    render();
  };
  form.choose = choose;
  return form;
}

const isoToday = () => new Date().toLocaleDateString('sv-SE');
function saveBackup() {
  const url = URL.createObjectURL(new Blob([makeBackup(getHoldings(true), getFollows(), showCurrency(), getSold(true))], {type:'application/json'}));
  el('a', {href:url, download:'yxwatch-backup.json'}).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  write('yx.backup', isoToday());
}

function backupReminder() {
  const last = read('yx.backup');
  if (practising() || !getHoldings(true).length || !backupDue(last, read('yx.backup.later'), isoToday())) return null;
  const save = el('button', {type:'button', textContent:t('Save backup')});
  save.onclick = () => { saveBackup(); render(); };
  const later = el('button', {type:'button', textContent:t('Later')});
  later.onclick = () => { write('yx.backup.later', isoToday()); render(); };
  return el('div', {className:'card warn'},
    el('p', {textContent:last ? t('Your last backup is from {date}.', {date:day(last)}) : t('You have not saved a backup yet. Your portfolio lives only in this browser.')}),
    el('div', {className:'chips'}, save, later));
}

// Money not invested. One line for each currency.
function cashForm() {
  const amount = el('input', {inputMode:'decimal', autocomplete:'off', name:'cash'});
  const currency = el('select', {name:'cashcur'}, ...currencies().map(c => el('option', {value:c, textContent:c})));
  currency.value = 'EUR';
  const error = el('p', {className:'error', role:'alert'});
  const form = el('form', {className:'add'}, el('div', {className:'pair'},
      el('label', {}, el('span', {textContent:t('Amount of cash')}), amount), el('label', {}, el('span', {textContent:t('Currency')}), currency)),
    el('button', {type:'submit', textContent:t('Add cash')}), error);
  form.onsubmit = e => {
    e.preventDefault();
    const a = parseNumber(amount.value), cur = currency.value;
    if (!rate(cur)) return error.textContent = t('That exchange rate is not available right now. Please use USD.');
    if (!a) return error.textContent = t('Enter positive numbers without thousands separators, for example 1000 or 12,50.');
    const list = getHoldings(), i = list.findIndex(h => h.kind === 'cash' && h.currency === cur);
    saveHoldings(i < 0 ? [...list, {kind:'cash', ticker:'Cash', currency:cur, buy:1, shares:a, price:1}] : list.map((h, j) => j === i ? {...h, shares:h.shares + a} : h));
    render();
  };
  return el('details', {className:'card'}, el('summary', {textContent:t('Add cash')}), form);
}

function cashRow(r, holdings, i) {
  const amount = el('input', {inputMode:'decimal', value:String(+r.shares.toFixed(2)), ariaLabel:t('Amount of cash in {cur}', {cur:r.currency})});
  amount.onchange = () => {
    const a = parseNumber(amount.value);
    if (!a) return amount.setAttribute('aria-invalid', true);
    saveHoldings(holdings.map((h, j) => j === i ? {...h, shares:a} : h));
    render();
  };
  const remove = el('button', {type:'button', textContent:t('Remove')});
  remove.onclick = () => { editing = null; saveHoldings(holdings.filter((_, j) => j !== i)); render(); };
  return el('li', {className:'holding'}, el('div', {}, el('strong', {textContent:t('Cash')}), el('div', {className:'meta', textContent:r.currency})),
    el('div', {textContent:r.value === null ? t('No price yet') : shown(r.value)}), hidden() ? el('span') : amount, el('div', {className:'buttons'}, remove));
}

function backupCard() {
  const save = el('button', {type:'button', textContent:t('Save backup')});
  save.onclick = () => { saveBackup(); render(); };
  const note = el('p', {className:'error', role:'alert'});
  const file = el('input', {type:'file', accept:'.json,application/json', hidden:true});
  file.onchange = async () => {
    const data = readBackup(await file.files[0].text());
    file.value = '';
    if (!data) return note.textContent = t('That file is not a YXWatch backup.');
    if ((getHoldings(true).length || getSold(true).length || getFollows().length) && !confirm(t('Replace the portfolio and followed stocks in this browser with the backup?'))) return;
    saveHoldings(data.holdings, true); saveSold(data.sold, true); saveFollows(data.follows); if (data.show) write('yx.cur', data.show); write('yx.backup', isoToday()); render();
  };
  const load = el('button', {type:'button', textContent:t('Restore backup')});
  load.onclick = () => file.click();
  return el('div', {className:'card'}, el('p', {className:'help', textContent:t('Your portfolio lives only in this browser. A backup file lets you move it or get it back. On iPhone, the Home Screen app starts empty: save a backup in Safari and restore it there.')}),
    el('div', {className:'chips'}, save, load), file, note);
}

const changes = (quote, periods = [['Day', 'day'], ['Week', 'week'], ['Month', 'month'], ['Year', 'year']]) =>
  periods.filter(([, k]) => typeof quote?.[k] === 'number').map(([label, k]) => el('span', {}, `${t(label)} `, pct(quote[k])));

// The script for the iPhone widget, copied to paste into the Scriptable app.
function widgetCard() {
  const said = el('p', {className:'help', role:'status'});
  const copy = el('button', {type:'button', textContent:t('Copy widget script')});
  copy.onclick = () => {
    const text = fetch('widget-script.js').then(r => r.ok ? r.text() : Promise.reject(r.status));
    // Safari only allows copying inside the tap, so the clipboard is given the download to wait for.
    const done = window.ClipboardItem
      ? navigator.clipboard.write([new ClipboardItem({'text/plain':text.then(x => new Blob([x], {type:'text/plain'}))})])
      : text.then(x => navigator.clipboard.writeText(x));
    done.then(() => said.textContent = t('Copied. Paste it into a new script in Scriptable.'),
      () => said.textContent = t('Copying did not work. Reload and try again.'));
  };
  return el('div', {className:'card'}, el('p', {className:'help', textContent:t('Show your portfolio on your Home Screen with the free Scriptable app. Save a backup first: the widget reads that file.')}), copy, said);
}

let editing = null; // the open edit form is kept, so a price update does not clear what was typed
function editForm(holdings, i) {
  const h = holdings[i], cur = h.currency ?? 'USD';
  const field = (label, value = '') => { const input = el('input', {inputMode:'decimal', autocomplete:'off', value}); return [el('label', {}, el('span', {textContent:label}), input), input]; };
  const error = el('p', {className:'error', role:'alert'});
  const save = next => { editing = null; saveHoldings(holdings.map((x, j) => j === i ? next : x)); render(); };
  const bad = () => error.textContent = t('Enter positive numbers without thousands separators, for example 1000 or 12,50.');
  const was = [String(+h.shares.toFixed(6)), String(+h.buy.toFixed(4))];
  const [sharesRow, shares] = field(t('Amount held'), was[0]), [buyRow, buy] = field(t('Average price ({cur})', {cur}), was[1]);
  const [moreRow, more] = field(t('Amount bought')), [atRow, at] = field(t('At price ({cur})', {cur}));
  const today = new Date().toLocaleDateString('sv-SE');
  const dated = value => el('input', {type:'date', max:today, value});
  const when = dated(h.date ?? ''), moreWhen = dated(today);
  const why = el('textarea', {rows:2, maxLength:500, value:h.note?.text ?? ''});
  const labelled = (label, node) => el('label', {}, el('span', {textContent:label}), node);
  const fix = el('form', {className:'pair'}, sharesRow, buyRow, labelled(t('When did you buy it? (optional)'), when), labelled(t('Why are you buying it? (optional)'), why), el('button', {type:'submit', textContent:t('Save changes')}));
  fix.onsubmit = e => {
    e.preventDefault();
    // An untouched box keeps its exact number, not the rounded one shown.
    const a = shares.value === was[0] ? h.shares : parseNumber(shares.value), b = buy.value === was[1] ? h.buy : parseNumber(buy.value);
    if (!a || !b) return bad();
    const next = {...h, shares:a, buy:b}, text = why.value.trim();
    if (when.value > today) return error.textContent = t('That date is in the future.');
    if (when.value !== (h.date ?? '')) { delete next.lots; if (when.value) next.date = when.value; else delete next.date; }
    if (text !== (h.note?.text ?? '')) { if (text) next.note = {text, date:today}; else delete next.note; }
    save(next);
  };
  const add = el('form', {className:'pair'}, moreRow, atRow, labelled(t('Date of this buy'), moreWhen), el('button', {type:'submit', textContent:t('Add this buy')}));
  add.onsubmit = e => {
    e.preventDefault();
    const a = parseNumber(more.value), b = parseNumber(at.value);
    if (!a || !b) return bad();
    save(addBuy(addLot(h, a, b, moreWhen.value), a, b));
  };
  const [soldRow, soldShares] = field(t('Amount sold')), [forRow, soldAt] = field(t('At price ({cur})', {cur}));
  const sell = el('form', {className:'pair'}, soldRow, forRow, el('button', {type:'submit', textContent:t('Record sale')}));
  sell.onsubmit = e => {
    e.preventDefault();
    const a = parseNumber(soldShares.value), b = parseNumber(soldAt.value);
    if (!a || !b) return bad();
    if (a > h.shares * 1.000001) return error.textContent = t('That is more than you hold.');
    saveSold([...getSold(), {ticker:h.ticker, shares:Math.min(a, h.shares), buy:h.buy, sell:b, currency:cur, date:new Date().toLocaleDateString('sv-SE')}]);
    editing = null;
    saveHoldings(h.shares - a < 1e-6 ? holdings.filter((_, j) => j !== i) : holdings.map((x, j) => j === i ? {...h, shares:h.shares - a} : x));
    render();
  };
  return el('div', {className:'edit add'}, el('strong', {textContent:t('Bought more?')}), add, el('strong', {textContent:t('Sold some?')}), sell, el('strong', {textContent:t('Fix a mistake')}), fix, error);
}

function currencyPicker() {
  const pick = el('select', {ariaLabel:t('Show totals in')}, ...currencies().filter(c => rate(c)).map(c => el('option', {value:c, textContent:c})));
  pick.value = showCurrency();
  pick.onchange = () => { write('yx.cur', pick.value); render(); };
  return el('label', {className:'show'}, el('span', {textContent:t('Show totals in')}), pick);
}

function hideButton() {
  const b = el('button', {type:'button', textContent:hidden() ? t('Show amounts') : t('Hide amounts'), ariaPressed:String(hidden())});
  b.onclick = () => { write('yx.hide', hidden() ? '' : '1'); editing = null; render(); };
  return el('div', {}, b);
}

const TABS = [['', 'Overview'], ['holdings', 'Holdings'], ['tools', 'Tools']];
function portfolio(arg) {
  const holdings = getHoldings();
  const enriched = holdings.map(h => {
    if (h.kind) return h;
    const fund = etfs.find(e => e.ticker === h.ticker);
    return {...h, etf:!!fund, countries:fund?.countries, country:companies.find(c => c.ticker === h.ticker)?.country, sector:companies.find(c => c.ticker === h.ticker)?.sector};
  });
  const s = summarize(enriched, {fx:fx?.usdPerEur, rates:fx?.rates, live, quotes:getKey() ? getQuotes() : {}});
  refreshHeld(holdings);
  refreshQuotes(holdings);
  const today = new Date().toLocaleDateString('sv-SE');
  let points = practising() ? [] : getHistory();
  // Waits for the euro rate and fresh prices, so a half-loaded total is never saved.
  if (!practising() && complete(s, today)) saveHistory(points = addPoint(points, {d:today, v:Math.round(s.value * 100) / 100, c:Math.round(s.cost * 100) / 100}));
  const income = yearlyDividends(s.rows, x => dividendOf(companies.find(c => c.ticker === x))?.dps);
  addForm ??= buildForm();
  if (toAdd) { addForm.choose(toAdd); toAdd = null; showForm = true; }
  needRates(holdings);
  const cards = ui(), saveAll = next => { editing = null; saveHoldings(next); render(); };

  const row = (r, i) => {
    if (r.kind === 'cash') return cashRow(r, holdings, i);
    const cur = r.currency ?? 'USD';
    let priceBox;
    if (r.kind !== 'crypto' && !r.quote) {
      priceBox = el('input', {inputMode:'decimal', value:r.price ?? '', placeholder:t('Price now ({cur})', {cur}), ariaLabel:t('Price now for {ticker} in {cur}', {ticker:r.ticker, cur})});
      priceBox.onchange = () => {
        const p = priceBox.value.trim() ? parseNumber(priceBox.value) : null;
        if (priceBox.value.trim() && !p) return priceBox.setAttribute('aria-invalid', true);
        saveHoldings(holdings.map((h, j) => j === i ? {...h, price:p} : h));
        render();
      };
    } else {
      priceBox = el('span', {className:'meta', textContent:r.quote?.price ? t('Now {price}', {price:inCurrency(r.quote.price)}) : t('Loading price…')});
    }
    const remove = el('button', {type:'button', textContent:t('Remove')});
    remove.onclick = () => { editing = null; saveHoldings(holdings.filter((_, j) => j !== i)); render(); };
    const c = r.kind ? null : companies.find(x => x.ticker === r.ticker);
    const headline = c && news.items.find(n => n.tickers.includes(r.ticker));
    const about = el('div', {className:'about meta'},
      ...changes(r.quote),
      !r.kind && r.quote ? link('https://finnhub.io/', t('Price from Finnhub')) : null,
      r.kind === 'crypto' && r.quote ? link('https://www.coingecko.com/', 'Powered by CoinGecko') : null,
      yearly(r, new Date().toLocaleDateString('sv-SE')) === null ? null : el('span', {textContent:t('About {n}% a year since you bought it.', {n:number(yearly(r, new Date().toLocaleDateString('sv-SE')))})}),
      fxParts(r, showCurrency(), past, ratesNow()) ? fxLine(cards, fxParts(r, showCurrency(), past, ratesNow())) : null,
      r.note ? el('span', {className:'note', textContent:`${t('Why you bought:')} ${r.note.text}`}) : null,
      c && !r.etf ? el('span', {textContent:describe(resultsOf(c)).join(' · ') || t('No company results available.')}) : null,
      headline ? link(headline.url, t('News: {title}', {title:headline.title})) : null);
    const units = +r.shares.toFixed(6);
    const bought = t(r.kind === 'crypto' ? '{n} {unit}, bought at {price}' : units === 1 ? '{n} share, bought at {price}' : '{n} shares, bought at {price}',
      {n:units.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', {maximumFractionDigits:6}), unit:r.ticker, price:money(r.buy, cur)});
    const edit = el('button', {type:'button', textContent:t('Edit'), ariaExpanded:String(editing?.i === i)});
    edit.onclick = () => { editing = editing?.i === i ? null : {i, node:editForm(holdings, i)}; render(); };
    return el('li', {className:'holding'},
      el('div', {}, r.kind ? el('strong', {textContent:r.name ?? r.ticker}) : el('a', {className:'tag', href:`#/${r.etf ? 'etf' : 'stock'}/${r.ticker}`, textContent:r.ticker}), c ? ` ${c.name}` : '',
        el('div', {className:'meta', textContent:`${TYPES[r.kind ?? (r.etf ? 'etf' : 'stock')]}${hidden() ? '' : ` · ${bought}`}`})),
      el('div', {}, r.value === null ? el('span', {className:'meta', textContent:t('No price yet')}) : el('div', {}, `${shown(r.value)} `, signed(r.gain, r.percent))),
      priceBox, el('div', {className:'buttons'}, hidden() ? null : edit, remove), about, editing?.i === i && !hidden() ? editing.node : null);
  };
  const periods = [['Past day', 'day'], ['Past week', 'week'], ['Past month', 'month'], ['Past year', 'year']]
    .map(([label, k]) => [label, periodChange(s.rows, k)]).filter(x => x[1]);
  // With nothing to sum up yet, the overview would be empty, so it shows the holdings.
  const tab = TABS.some(([id]) => id === arg) && arg ? arg : holdings.length ? '' : 'holdings';
  const on = (name, ...nodes) => tab === name ? nodes : [];
  return [
    el('h1', {textContent:'Portfolio'}),
    el('nav', {className:'tabs'}, ...TABS.map(([id, label]) => el('a', {href:id ? `#/portfolio/${id}` : '#/portfolio', className:id === tab ? 'on' : '', textContent:t(label)}))),
    practising() ? practiceSwitch(ui()) : null,
    s.value ? el('p', {className:'total'}, `${shown(s.value)} `, s.percent === null ? null : signed(s.gain, s.percent)) : null,
    backupReminder(),
    ...splitCards(cards, holdings, splits, today, saveAll),
    s.rows.length && tab !== 'tools' ? currencyPicker() : null,
    s.rows.length && tab !== 'tools' ? hideButton() : null,
    quoteError ? el('p', {className:'error', textContent:quoteError === 'key' ? t('Finnhub did not accept the key. Remove it and paste it again.') : quoteError === 'limit' ? t('Finnhub’s limit is reached. Wait a minute and reload.') : t('Stock prices could not be loaded. Reload to try again.')}) : null,
    coinError ? el('p', {className:'error', textContent:t('Crypto prices could not be loaded. Wait a minute and reload.')}) : null,
    s.unpriced && s.value ? el('p', {className:'meta', textContent:t('Total leaves out {n} without a price.', {n:s.unpriced})}) : null,
    ...on('',
      ...noteCards(cards, holdings, h => h.kind ? null : resultsOf(companies.find(c => c.ticker === h.ticker)), today, saveAll),
      s.percent === null ? null : el('p', {className:'meta', textContent:t('Change since you bought. Totals are in {cur}, at the latest ECB rates ({date}), so past exchange rate changes are not shown.', {cur:showCurrency(), date:fx?.date ?? '–'})}),
      periods.length ? el('div', {className:'periods'}, ...periods.map(([label, p]) => el('div', {className:'card'}, el('div', {className:'meta', textContent:t(label)}), signed(p.gain, p.percent)))) : null,
      periods.length ? el('p', {className:'meta', textContent:t('Past day covers prices that load by themselves. Week, month and year cover crypto only. These follow dollar prices and show how what you hold now moved, even if you bought it later.')}) : null,
      s.rows.length && !practising() ? el('h2', {textContent:t('Over time')}) : null, practising() ? null : s.rows.length && (points.length || complete(s, today)) ? historyCard(points) : s.rows.length ? el('p', {className:'meta', textContent:t('A point is saved on days when every holding has a price.')}) : null,
      fxSummary(cards, s.rows.filter(r => r.kind !== 'cash'), showCurrency(), past, ratesNow()),
      benchmarkCard(cards, s.rows.filter(r => r.kind !== 'cash'), benchmark, past),
      s.rows.length ? crowded(cards, s.rows) : null,
      ...breakdown(s.rows)),
    ...on('holdings',
      s.rows.length ? el('ul', {className:'list'}, ...s.rows.map(row)) : el('p', {className:'empty', textContent:t('Nothing here yet. Add your first holding below.')}),
      income.count ? el('p', {}, t('Dividends: about {sum} a year, going by what these companies declared in their last full year. Funds are not counted.', {sum:shown(income.total)})) : null,
      el('h2', {textContent:t('Add a holding')}), addForm, cashForm(),
      practising() ? null : practiceSwitch(ui()),
      ...holdingTools(ui())),
    ...on('tools',
      ...portfolioTools(ui(), s.rows),
      el('h2', {textContent:t('Stock prices')}), keyCard(),
      practising() ? null : el('h2', {textContent:t('Backup')}), practising() ? null : backupCard(),
      practising() ? null : el('h2', {textContent:t('iPhone widget')}), practising() ? null : widgetCard()),
    el('p', {className:'meta', textContent:t('Crypto prices load by themselves. Stock and ETF prices need your own Finnhub key, or type them next to the holding. Your holdings stay in this browser.')})
  ];
}

const privacy = () => [el('h1', {textContent:t('Privacy')}),
  el('h2', {textContent:t('Who runs this site')}),
  el('p', {textContent:t('YXWatch is a private project without ads or tracking. For privacy questions, ask the person who invited you.')}),
  el('h2', {textContent:t('Visiting the site')}),
  el('p', {textContent:t('The site is hosted by Cloudflare. To deliver pages and block attacks, Cloudflare processes your IP address, the time, the page you ask for and details of your browser. The legal basis is our interest in running a safe website (Art. 6(1)(f) GDPR). Cloudflare is a US company certified under the EU-US Data Privacy Framework.')}),
  el('p', {textContent:t('Signing in with your invite code sets one cookie that keeps you signed in for up to a year. It is needed for the site to work (§ 25(2) TDDDG).')}),
  el('h2', {textContent:t('What stays on your device')}),
  el('p', {textContent:t('Your followed stocks, holdings, sales, notes, settings and Finnhub key are saved in this browser only, and a copy of the site is kept so it opens offline. We never receive your amounts or prices. You can delete all of it by clearing this site’s data in your browser. A backup file you save stays wherever you put it.')}),
  el('h2', {textContent:t('Services your browser contacts')}),
  el('p', {textContent:t('Crypto: when you search or hold crypto, your browser asks CoinGecko for coins and prices. CoinGecko receives your IP address and which coins you ask about.')}),
  el('p', {textContent:t('Stock prices: only if you add your own Finnhub key. Finnhub then receives your IP address, your key and the ticker symbols you look up or hold.')}),
  el('p', {textContent:t('Charts: only when you press “Load price chart”. TradingView then receives your IP address and the symbol, and may store cookies under its own privacy policy. Loading the chart is your consent (Art. 6(1)(a) GDPR, § 25(1) TDDDG). Reload the page to remove it.')}),
  el('p', {textContent:t('These companies may process data outside the EU, for example in the US or Singapore. Links to news, filings and other websites lead away from YXWatch, and their own privacy rules apply there.')}),
  el('h2', {textContent:t('Notifications')}),
  el('p', {textContent:t('Only if you turn them on. The server then stores your device’s notification address, language, followed and held tickers (not amounts or prices), watch words, whether you want the briefing, and which notices you already got. The latest message is kept for one day. Turning notifications off deletes all of this. Your browser or phone maker (such as Apple, Google, Mozilla or Microsoft) delivers the notice. The legal basis is your consent (Art. 6(1)(a) GDPR).')}),
  el('h2', {textContent:t('iPhone widget')}),
  el('p', {textContent:t('The widget keeps your invite code, Finnhub key and holdings in your iPhone’s Keychain. It asks this site, Finnhub and CoinGecko for data, so each receives your IP address.')}),
  el('h2', {textContent:t('Your rights')}),
  el('p', {textContent:t('You can ask for access to your data, have it corrected or deleted, limit its use, get a copy, object to use based on our interests, and withdraw a consent at any time. You can also complain to a data protection authority, for example the one in your German state. There is no automated decision-making.')}),
  el('p', {textContent:t('Last updated: 31 December 2026.')})];

let turn = 0;
// A mistyped link must not break the page.
const decode = s => { try { return decodeURIComponent(s); } catch { return s; } };
let synced = null;
function keepPushCurrent() {
  const list = mineList(), key = list.join();
  if (synced !== null && key !== synced) syncPush(list).catch(() => {});
  synced = key;
}

async function render() {
  keepPushCurrent();
  const mine = ++turn;
  const [, page = '', arg = ''] = location.hash.split('/');
  const nodes = page === 'etfs' ? etfList() : page === 'etf' ? await etf(decode(arg)) : page === 'stock' ? await stock(decode(arg)) : page === 'following' ? await following()
    : page === 'discover' ? await discover(ui(), arg) : page === 'today' ? await today() : page === 'shared' ? sharedList(decode(arg))
    : page === 'compare' ? versus(decode(arg), decode(location.hash.split('/')[3] ?? '')) : page === 'portfolio' ? portfolio(arg) : page === 'privacy' ? privacy()
    : page === 'guide' ? [el('h1', {textContent:t('How it works')}), guideCard(true)] : market();
  if (mine !== turn) return;
  const typing = view.contains(document.activeElement) ? document.activeElement : null;
  view.replaceChildren(...nodes.filter(Boolean));
  if (typing?.isConnected) typing.focus();
  if (showForm && addForm?.isConnected) { showForm = false; addForm.scrollIntoView(); }
  document.querySelectorAll('[data-tab]').forEach(a => a.classList.toggle('on', a.dataset.tab === (page === 'etf' ? 'etfs' : page === 'today' ? 'discover' : page || 'market')));
}

q.addEventListener('input', () => {
  const hits = searchCompanies(companies, q.value);
  results.replaceChildren(...hits.map(c => el('li', {}, el('a', {href:`#/${c.etf ? 'etf' : 'stock'}/${c.ticker}`, textContent:`${c.ticker}  ${c.name}`}))));
  results.hidden = !hits.length;
});
q.addEventListener('keydown', e => { if (e.key === 'Enter') results.querySelector('a')?.click(); });
addEventListener('hashchange', () => { seen = null; editing = null; results.hidden = true; q.value = ''; render(); });

// Fixed text in index.html, and the language switch.
document.documentElement.lang = lang;
for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = t(node.textContent);
q.placeholder = q.ariaLabel = t('Search US stocks and ETFs');
const switcher = document.querySelector('#lang');
switcher.textContent = lang === 'de' ? 'English' : 'Deutsch';
switcher.onclick = () => { setLang(lang === 'de' ? 'en' : 'de'); location.reload(); };

// Light, dark, or whatever the device says.
const themeButton = document.querySelector('#theme');
const THEMES = {'':['◐', 'Colours: automatic'], light:['☀', 'Colours: light'], dark:['☾', 'Colours: dark']};
function paintTheme() {
  const now = Object.hasOwn(THEMES, read('yx.theme') ?? '') ? read('yx.theme') ?? '' : '';
  document.documentElement.dataset.theme = now;
  themeButton.textContent = THEMES[now][0];
  themeButton.title = themeButton.ariaLabel = t(THEMES[now][1]);
}
themeButton.onclick = () => { const order = Object.keys(THEMES); write('yx.theme', order[(order.indexOf(document.documentElement.dataset.theme) + 1) % order.length]); paintTheme(); };
paintTheme();

// Delete any price key and prices saved by an earlier version.
try { localStorage.removeItem('yx.pricekey'); localStorage.removeItem('yx.quotes'); } catch {}

try {
  [companies, news] = await Promise.all([json('data/companies.json'), json('data/news.json')]);
  if (lang === 'de') {
    const german = await json('data/news-de.json').then(d => d.items).catch(() => []);
    news.items = [...news.items, ...german].sort((a, b) => b.time.localeCompare(a.time));
  }
  allNews = news.items;
  news.items = allNews.filter(a => !mutedSources().includes(a.source));
  latest = await json('data/latest.json').catch(() => latest);
  splits = await json('data/splits.json').catch(() => splits);
  benchmark = await json('data/benchmark.json').catch(() => benchmark);
  figures = await json('data/results.json').catch(() => figures);
  dividends = await json('data/dividends.json').catch(() => dividends);
  fx = await json('data/fx.json').catch(() => fx);
  etfs = await json('data/etfs.json').then(d => d.items).catch(() => etfs);
  // ETFs go first in the search, under their everyday names.
  const listed = new Set(etfs.map(e => e.ticker));
  companies = [...etfs.map(e => ({ticker:e.ticker, name:e.name, etf:true})), ...companies.filter(c => !listed.has(c.ticker))];
  render();
  navigator.serviceWorker?.register('sw.js').then(() => syncPush(mineList())).catch(() => {});
} catch {
  view.textContent = t('News could not be loaded. Please try again in a few minutes.');
}
