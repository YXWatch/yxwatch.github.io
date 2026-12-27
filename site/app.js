import {getFollows, toggleFollow, getHoldings, saveHoldings, getPriceKey, setPriceKey, getQuotes, saveQuotes} from './store.js';
import {fetchQuotes} from './quotes.js';
import {parseNumber, makeHolding, summarize, allocation, periodChange} from './portfolio.js';
import {MAP} from './world.js';
import {loadCoins, fetchLive} from './crypto.js';
import {describe} from './results.js';
import {searchCompanies, searchAssets} from './search.js';

const view = document.querySelector('#view');
const q = document.querySelector('#q');
const results = document.querySelector('#results');
let companies = [], news = {items:[]}, latest = {items:[]}, figures = {}, fx = null, coins = [], live = {}, addForm = null, quotes = getQuotes(), etfs = [];

// All outside text goes in through textContent, never as HTML.
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(c => c != null));
  return node;
}
const link = (url, text) => el('a', {href:url, textContent:text, target:'_blank', rel:'noopener noreferrer'});
const when = iso => iso ? new Date(iso).toLocaleString('en-GB', {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'}) : '';
const json = async url => { const r = await fetch(url, {cache:'no-cache'}); if (!r.ok) throw new Error(r.status); return r.json(); };

const newsList = (items, empty) => !items.length ? el('p', {className:'empty', textContent:empty}) :
  el('ul', {className:'list'}, ...items.map(a => el('li', {}, link(a.url, a.title),
    el('div', {className:'meta'}, el('span', {textContent:`${a.source} · ${when(a.time)}`}),
      ...a.tickers.map(t => el('a', {className:'tag', href:`#/stock/${t}`, textContent:t}))))));

const filingList = items => !items.length ? el('p', {className:'empty', textContent:'No recent filings.'}) :
  el('ul', {className:'list'}, ...items.map(f => el('li', {}, link(f.url, `${f.label} (${f.form})`),
    el('div', {className:'meta', textContent:f.date}))));

function followButton(ticker) {
  const b = el('button', {type:'button'});
  const paint = () => { const on = getFollows().includes(ticker); b.textContent = on ? 'Following' : 'Follow'; b.setAttribute('aria-pressed', on); };
  b.onclick = () => { toggleFollow(ticker); paint(); };
  paint();
  return b;
}

function chart(ticker, extra = {}) {
  const box = el('div', {className:'chart'});
  const b = el('button', {type:'button', textContent:'Load price chart'});
  b.onclick = () => {
    const holder = el('div', {className:'tradingview-widget-container'}, el('div', {className:'tradingview-widget-container__widget'}),
      el('div', {className:'tradingview-widget-copyright'}, link('https://www.tradingview.com/', 'Chart by TradingView')));
    const s = el('script', {src:'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js', async:true});
    s.textContent = JSON.stringify({symbol:ticker.replace('-', '.'), interval:'D', theme:matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light', width:'100%', height:400, ...extra});
    holder.append(s);
    box.replaceChildren(holder);
  };
  box.append(b, el('p', {className:'meta', textContent:'Loading the chart connects your browser to TradingView. Data is delayed.'}));
  return box;
}

const resultsOf = c => figures[Number(c?.cik)];
const day = d => new Date(d).toLocaleDateString('en-GB', {day:'numeric', month:'short', year:'numeric'});

function resultsCard(c) {
  const r = resultsOf(c), lines = describe(r);
  return el('div', {className:'card'},
    ...(lines.length ? lines.map(t => el('div', {textContent:t})) : [el('div', {className:'empty', textContent:'Not enough data for this company.'})]),
    lines.length ? el('div', {className:'meta', textContent:`Quarter ended ${day(r.end)}, from SEC filings. This is how the business did, not where the price is going.`}) : null);
}

async function stock(ticker) {
  const c = companies.find(x => x.ticker === ticker);
  if (!c) return [el('p', {textContent:'Stock not found. Try the search.'})];
  let filings = null;
  if (c.hasFilings) filings = await json(`data/filings/${c.ticker}.json`).then(d => d.items).catch(() => null);
  return [
    el('div', {className:'title'}, el('h1', {textContent:`${c.ticker} · ${c.name}`}), followButton(c.ticker)),
    chart(c.ticker),
    el('h2', {textContent:'How the business is doing'}), resultsCard(c),
    el('h2', {textContent:'News'}), newsList(news.items.filter(a => a.tickers.includes(c.ticker)), 'No headlines for this stock in the last update.'),
    el('h2', {textContent:'Company filings'}),
    filings ? filingList(filings) : el('p', {}, link(`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${c.cik}`, 'See filings on SEC EDGAR'))
  ];
}

const monthOf = (asOf, back) => { const d = new Date(`${asOf.slice(0, 7)}-15`); d.setMonth(d.getMonth() - back); return d.toLocaleDateString('en-GB', {month:'short', year:'numeric'}); };

function etfList() {
  return [el('h1', {textContent:'US ETFs'}),
    etfs.length ? el('ul', {className:'list'}, ...etfs.map(e => el('li', {}, el('a', {className:'tag', href:`#/etf/${e.ticker}`, textContent:e.ticker}), ` ${e.name}`)))
      : el('p', {className:'empty', textContent:'ETF data is not available right now.'}),
    el('p', {className:'meta', textContent:'A selection of popular US-listed ETFs. European ETFs do not file with the SEC, so they are not here.'})];
}

async function etf(ticker) {
  const d = etfs.some(e => e.ticker === ticker) && await json(`data/etf/${encodeURIComponent(ticker)}.json`).catch(() => null);
  if (!d) return [el('p', {textContent:'ETF not found.'}), el('a', {href:'#/etfs', textContent:'All ETFs'})];
  const countries = Object.entries(d.countries).map(([label, share]) => ({label, share})).filter(c => c.share >= 0.05).sort((a, b) => b.share - a.share);
  return [
    el('h1', {textContent:`${d.ticker} · ${d.name}`}),
    el('h2', {textContent:'Past performance'}),
    chart(d.ticker, {range:'12M', withdateranges:true}),
    el('div', {className:'card'}, ...d.returns.map((r, i) => r === null ? null : el('div', {}, `${monthOf(d.asOf, 2 - i)}: `, pct(r))).filter(Boolean),
      el('div', {className:'meta', textContent:'Monthly total returns as reported to the SEC. Past performance says nothing certain about the future.'})),
    el('h2', {textContent:'Countries'}), worldMap(countries), bars(countries.slice(0, 12)),
    el('h2', {textContent:`Largest holdings (${d.holdings.length} of ${d.count})`}),
    el('ul', {className:'list'}, ...d.holdings.map(h => el('li', {className:'line'}, el('span', {textContent:h.name}), el('span', {className:'meta', textContent:h.country}), el('strong', {textContent:`${h.weight.toFixed(2)}%`})))),
    el('p', {className:'meta'}, `Holdings as of ${day(d.asOf)}. Funds publish these months later. `, link(d.source.replace('primary_doc.xml', ''), 'SEC filing'))
  ];
}

async function following() {
  const follows = getFollows();
  if (!follows.length) return [el('h1', {textContent:'Following'}), el('p', {className:'empty', textContent:'Search for a stock and press Follow. Your list stays in this browser.'})];
  const recent = await Promise.all(follows.map(async t => {
    const d = await json(`data/filings/${encodeURIComponent(t)}.json`).catch(() => null);
    return (d?.items ?? []).slice(0, 3).map(f => ({...f, label:`${t}: ${f.label}`}));
  }));
  return [
    el('h1', {textContent:'Following'}),
    el('div', {className:'chips'}, ...follows.map(t => el('a', {className:'tag', href:`#/stock/${t}`, textContent:t}))),
    el('h2', {textContent:'News'}), newsList(news.items.filter(a => a.tickers.some(t => follows.includes(t))), 'No headlines for your stocks in the last update.'),
    el('h2', {textContent:'Latest filings'}), filingList(recent.flat().sort((a, b) => b.date.localeCompare(a.date)))
  ];
}

const TYPES = {stock:'US-listed stock', etf:'US-listed ETF', crypto:'Crypto', own:'Added by you'};

const usd = n => n.toLocaleString('en-US', {style:'currency', currency:'USD'});
const signed = (gain, pct) => el('span', {className:gain < 0 ? 'down' : 'up', textContent:`${gain < 0 ? '−' : '+'}${usd(Math.abs(gain))} (${Math.abs(pct).toFixed(1)}%)`});

const money = (n, currency = 'USD') => n.toLocaleString('en-US', {style:'currency', currency});
const pct = n => el('span', {className:n < 0 ? 'down' : 'up', textContent:`${n < 0 ? '−' : '+'}${Math.abs(n).toFixed(1)}%`});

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
  if (rest.every(id => live[id]) && location.hash === '#/portfolio') render();
}

const bars = items => el('div', {}, ...items.map(x => {
  const fill = el('i');
  fill.style.width = `${x.share}%`;
  return el('div', {className:'bar'}, el('span', {textContent:x.label}), el('span', {}, fill), el('span', {textContent:`${x.share.toFixed(1)}%`}));
}));

function worldMap(countries) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 720 280');
  svg.setAttribute('class', 'map');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'World map of the countries in your portfolio');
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
      title.textContent = `${name}: ${share.toFixed(1)}%`;
      path.append(title);
    }
    svg.append(path);
  }
  return svg;
}

function breakdown(rows) {
  const a = allocation(rows);
  if (!a.holdings.length) return [];
  const offMap = a.countries.filter(c => !MAP[c.label] && c.label !== 'Crypto' && c.label !== 'Unknown');
  return [
    el('h2', {textContent:'By holding'}), bars(a.holdings),
    el('h2', {textContent:'By country'}), worldMap(a.countries), bars(a.countries),
    offMap.length ? el('p', {className:'meta', textContent:`Too small to show on the map: ${offMap.map(c => c.label).join(', ')}.`}) : null,
    el('p', {className:'meta', textContent:'A stock’s country is where the company has its business address. An ETF is split by the countries of what it holds.'})
  ];
}

// Stock and ETF prices, at most 8 tickers a minute (the free plan's limit), kept for an hour.
let quoting = false, quoteNote = null, quoteWait = 0;
async function refreshQuotes(holdings) {
  const key = getPriceKey();
  const stale = [...new Set(holdings.filter(h => !h.kind).map(h => h.ticker))].filter(t => !(Date.now() - quotes[t]?.at < 3600000));
  if (!key || !stale.length || quoting || Date.now() < quoteWait) return;
  quoting = true;
  const batch = stale.slice(0, 8), again = () => { quoteWait = Date.now() + 61000; setTimeout(() => location.hash === '#/portfolio' && render(), 61500); };
  try {
    const got = await fetchQuotes(batch, key);
    for (const t of batch) quotes[t] = {...got[t], at:Date.now()};
    saveQuotes(quotes);
    quoteNote = stale.length > 8 ? 'The free plan allows 8 prices a minute. The rest follow shortly.' : null;
    if (stale.length > 8) again();
  } catch (e) {
    if (e.message === '401' || e.message === '403') { quoteNote = 'Twelve Data did not accept the key. Remove it and paste it again.'; quoteWait = Infinity; }
    else { quoteNote = 'Prices could not be loaded. Trying again in a minute.'; again(); }
  }
  quoting = false;
  if (location.hash === '#/portfolio') render();
}

function keyCard() {
  const save = key => { setPriceKey(key); quotes = getQuotes(); quoteNote = null; quoteWait = 0; render(); };
  if (getPriceKey()) {
    const remove = el('button', {type:'button', textContent:'Remove key'});
    remove.onclick = () => save(null);
    return el('div', {className:'card key'}, el('span', {className:'meta', textContent:'Stock prices load with your Twelve Data key, saved in this browser.'}), remove);
  }
  const input = el('input', {type:'password', autocomplete:'off', placeholder:'Paste your key', ariaLabel:'Twelve Data key'});
  const form = el('form', {className:'card'},
    el('strong', {textContent:'Turn on stock and ETF prices'}),
    el('p', {className:'help'}, 'Create a free account at ', link('https://twelvedata.com/register', 'twelvedata.com'), ' (no card needed), copy your API key and paste it here. It stays in this browser.'),
    el('div', {className:'pair'}, input, el('button', {type:'submit', textContent:'Save'})));
  form.onsubmit = e => { e.preventDefault(); const k = input.value.trim(); if (k) save(k); };
  return form;
}

// The add form: search first; the other fields appear once something is picked.
function buildForm() {
  const select = (name, options, value) => {
    const node = el('select', {name}, ...options.map(([v, t]) => el('option', {value:v, textContent:t})));
    if (value) node.value = value;
    return node;
  };
  const labelled = (text, node) => el('label', {}, el('span', {textContent:text}), node);
  const input = el('input', {name:'asset', autocomplete:'off', placeholder:'Name or ticker, e.g. Nvidia', role:'combobox', ariaExpanded:'false', ariaAutoComplete:'list'});
  const list = el('ul', {className:'suggest', role:'listbox', hidden:true});
  const chosen = el('div', {className:'meta'});
  const country = select('country', Object.keys(MAP).sort().map(n => [n, n]), 'Germany');
  const countryRow = labelled('Country', country);
  const mode = select('mode', [['shares', 'How many I bought'], ['money', 'How much money I put in']]);
  const amount = el('input', {name:'amount', inputMode:'decimal', autocomplete:'off'});
  const currency = select('currency', [['EUR', 'EUR (€)'], ['USD', 'USD ($)']], 'EUR');
  const amountLabel = el('span'), buyLabel = el('span');
  const buy = el('input', {name:'buy', inputMode:'decimal', autocomplete:'off'});
  const error = el('p', {className:'error', role:'alert'});
  const rest = el('div', {className:'steps', hidden:true}, countryRow, labelled('What do you know?', mode),
    el('div', {className:'pair'}, el('label', {}, amountLabel, amount), labelled('Currency', currency)),
    el('label', {}, buyLabel, buy), el('button', {type:'submit', textContent:'Add to portfolio'}), error);

  let picked = null, hits = [], active = 0;
  const words = () => {
    const unit = picked?.type === 'crypto' ? 'coins' : 'shares';
    amountLabel.textContent = mode.value === 'money' ? 'Money put in' : `Number of ${unit}`;
    buyLabel.textContent = `Price per ${unit.slice(0, -1)} when you bought (${currency.value})`;
  };
  mode.onchange = currency.onchange = words;
  const close = () => { list.hidden = true; input.ariaExpanded = 'false'; };
  const choose = a => {
    picked = a;
    input.value = a.type === 'own' ? a.name : `${a.ticker} · ${a.name}`;
    chosen.textContent = a.type === 'own' ? 'Not on the US list, so you enter its current price in your portfolio.' : TYPES[a.type];
    countryRow.hidden = a.type !== 'own';
    rest.hidden = false;
    error.textContent = '';
    words(); close();
  };
  const paint = () => {
    list.replaceChildren(...hits.map((a, i) => el('li', {role:'option', ariaSelected:String(i === active), onpointerdown:e => e.preventDefault(), onclick:() => choose(a)},
      el('span', {textContent:a.type === 'own' ? `Not listed? Add “${a.name}” yourself` : `${a.ticker} · ${a.name}`}),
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

  const form = el('form', {className:'card add'}, el('div', {className:'picker'}, labelled('What did you buy?', input), list), chosen, rest);
  form.onsubmit = e => {
    e.preventDefault();
    if (!picked) return;
    if (currency.value === 'EUR' && !fx) return error.textContent = 'The euro rate is not available right now. Please use USD.';
    const a = parseNumber(amount.value), b = parseNumber(buy.value);
    if (!a || !b) return error.textContent = 'Enter positive numbers without thousands separators, for example 1000 or 12,50.';
    const what = picked.type === 'own' ? {kind:'own', ticker:picked.name, name:picked.name, country:country.value}
      : picked.type === 'crypto' ? {kind:'crypto', ticker:picked.ticker, id:picked.id, name:picked.name} : {ticker:picked.ticker};
    saveHoldings([...getHoldings(), makeHolding({...what, currency:currency.value, buy:b, mode:mode.value, amount:a, price:null})]);
    addForm = null;
    render();
  };
  return form;
}

const changes = (quote, periods = [['Day', 'day'], ['Week', 'week'], ['Month', 'month'], ['Year', 'year']]) =>
  periods.filter(([, k]) => typeof quote?.[k] === 'number').map(([t, k]) => el('span', {}, `${t} `, pct(quote[k])));

function portfolio() {
  const holdings = getHoldings();
  const enriched = holdings.map(h => {
    if (h.kind) return h;
    const fund = etfs.find(e => e.ticker === h.ticker);
    return {...h, etf:!!fund, countries:fund?.countries, country:companies.find(c => c.ticker === h.ticker)?.country};
  });
  const s = summarize(enriched, {fx:fx?.usdPerEur, live, quotes});
  refreshHeld(holdings);
  refreshQuotes(holdings);
  addForm ??= buildForm();

  const row = (r, i) => {
    const cur = r.currency ?? 'USD';
    let priceBox;
    if (r.kind === 'own') {
      priceBox = el('input', {inputMode:'decimal', value:r.price ?? '', placeholder:`Price now (${cur})`, ariaLabel:`Price now for ${r.ticker} in ${cur}`});
      priceBox.onchange = () => {
        const p = priceBox.value.trim() ? parseNumber(priceBox.value) : null;
        if (priceBox.value.trim() && !p) return priceBox.setAttribute('aria-invalid', true);
        saveHoldings(holdings.map((h, j) => j === i ? {...h, price:p} : h));
        render();
      };
    } else {
      const waiting = r.kind === 'crypto' ? 'Loading price…' : !getPriceKey() ? 'No price key yet' : r.quote?.at ? 'No price available' : 'Loading price…';
      priceBox = el('span', {className:'meta', textContent:r.quote?.price ? `Now ${money(r.quote.price)}` : waiting});
    }
    const remove = el('button', {type:'button', textContent:'Remove'});
    remove.onclick = () => { saveHoldings(holdings.filter((_, j) => j !== i)); render(); };
    const c = r.kind ? null : companies.find(x => x.ticker === r.ticker);
    const headline = c && news.items.find(n => n.tickers.includes(r.ticker));
    const about = el('div', {className:'about meta'},
      ...changes(r.quote),
      r.kind === 'crypto' && r.quote ? link('https://www.coingecko.com/', 'Powered by CoinGecko') : null,
      c && !r.etf ? el('span', {textContent:describe(resultsOf(c)).join(' · ') || 'No company results available.'}) : null,
      headline ? link(headline.url, `News: ${headline.title}`) : null);
    const units = +r.shares.toFixed(6);
    const unit = r.kind === 'crypto' ? r.ticker : units === 1 ? 'share' : 'shares';
    return el('li', {className:'holding'},
      el('div', {}, r.kind ? el('strong', {textContent:r.name ?? r.ticker}) : el('a', {className:'tag', href:`#/${r.etf ? 'etf' : 'stock'}/${r.ticker}`, textContent:r.ticker}), c ? ` ${c.name}` : '',
        el('div', {className:'meta', textContent:`${TYPES[r.kind ?? (r.etf ? 'etf' : 'stock')]} · ${units} ${unit}, bought at ${money(r.buy, cur)}`})),
      el('div', {}, r.value === null ? el('span', {className:'meta', textContent:'No price yet'}) : el('div', {}, `${money(r.value)} `, signed(r.gain, r.percent))),
      priceBox, remove, about);
  };
  const periods = [['Past day', 'day'], ['Past week', 'week'], ['Past month', 'month'], ['Past year', 'year']]
    .map(([label, k]) => [label, periodChange(s.rows, k)]).filter(x => x[1]);
  return [
    el('h1', {textContent:'Portfolio'}),
    s.percent === null ? null : el('p', {className:'total'}, `${money(s.value)} `, signed(s.gain, s.percent)),
    s.percent === null ? null : el('p', {className:'meta', textContent:`Change since you bought. Totals are in USD${enriched.some(h => h.currency === 'EUR') && fx ? `, with 1 € = $${fx.usdPerEur} (ECB, ${fx.date})` : ''}.`}),
    periods.length ? el('div', {className:'periods'}, ...periods.map(([label, p]) => el('div', {className:'card'}, el('div', {className:'meta', textContent:label}), signed(p.gain, p.percent)))) : null,
    periods.length ? el('p', {className:'meta', textContent:'Past periods show how what you hold now moved, even if you bought it later. They use US dollar prices.'}) : null,
    s.unpriced && s.percent !== null ? el('p', {className:'meta', textContent:`Total leaves out ${s.unpriced} without a price.`}) : null,
    coinError ? el('p', {className:'error', textContent:'Crypto prices could not be loaded. Wait a minute and reload.'}) : null,
    quoteNote ? el('p', {className:'error', textContent:quoteNote}) : null,
    s.rows.length ? el('ul', {className:'list'}, ...s.rows.map(row)) : el('p', {className:'empty', textContent:'Nothing here yet. Add your first holding below.'}),
    ...breakdown(s.rows),
    el('h2', {textContent:'Add a holding'}), addForm,
    el('h2', {textContent:'Stock prices'}), keyCard(),
    el('p', {className:'meta', textContent:'Your holdings stay in this browser. Stock prices are daily prices, not for trading.'})
  ];
}

const privacy = () => [el('h1', {textContent:'Privacy'}),
  el('p', {textContent:'YXWatch has no accounts and sets no cookies. Your followed stocks and holdings are saved in this browser only.' }),
  el('p', {textContent:'When you search or hold crypto in the portfolio, your browser asks CoinGecko for coins and prices, so CoinGecko receives your IP address.'}),
  el('p', {textContent:'If you add a Twelve Data key, your browser sends it and the tickers you hold to Twelve Data to get prices. The key is stored only in this browser.'}),
  el('p', {textContent:'The site is hosted on GitHub Pages, so GitHub receives your IP address when you visit. TradingView receives it only if you load a chart.'})];

let turn = 0;
async function render() {
  const mine = ++turn;
  const [, page = '', arg = ''] = location.hash.split('/');
  const nodes = page === 'etfs' ? etfList() : page === 'etf' ? await etf(decodeURIComponent(arg)) : page === 'stock' ? await stock(decodeURIComponent(arg)) : page === 'following' ? await following()
    : page === 'portfolio' ? portfolio() : page === 'privacy' ? privacy()
    : [el('h1', {textContent:'Market news'}), news.updated ? el('p', {className:'meta', textContent:`Updated ${when(news.updated)}`}) : null,
       newsList(news.items, 'No market headlines right now.'),
       el('h2', {textContent:'Latest company filings'}),
       filingList(latest.items.map(f => ({...f, label:`${f.ticker} · ${f.name}: ${f.label}`})))];
  if (mine !== turn) return;
  const typing = view.contains(document.activeElement) ? document.activeElement : null;
  view.replaceChildren(...nodes.filter(Boolean));
  if (typing?.isConnected) typing.focus();
  document.querySelectorAll('[data-tab]').forEach(a => a.classList.toggle('on', a.dataset.tab === (page === 'etf' ? 'etfs' : page || 'market')));
}

q.addEventListener('input', () => {
  const hits = searchCompanies(companies, q.value);
  results.replaceChildren(...hits.map(c => el('li', {}, el('a', {href:`#/${c.etf ? 'etf' : 'stock'}/${c.ticker}`, textContent:`${c.ticker}  ${c.name}`}))));
  results.hidden = !hits.length;
});
q.addEventListener('keydown', e => { if (e.key === 'Enter') results.querySelector('a')?.click(); });
addEventListener('hashchange', () => { results.hidden = true; q.value = ''; render(); });

try {
  [companies, news] = await Promise.all([json('data/companies.json'), json('data/news.json')]);
  latest = await json('data/latest.json').catch(() => latest);
  figures = await json('data/results.json').catch(() => figures);
  fx = await json('data/fx.json').catch(() => fx);
  etfs = await json('data/etfs.json').then(d => d.items).catch(() => etfs);
  // ETFs go first in the search, under their everyday names.
  const listed = new Set(etfs.map(e => e.ticker));
  companies = [...etfs.map(e => ({ticker:e.ticker, name:e.name, etf:true})), ...companies.filter(c => !listed.has(c.ticker))];
  render();
} catch {
  view.textContent = 'News could not be loaded. Please try again in a few minutes.';
}
