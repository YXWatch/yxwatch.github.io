import {getFollows, toggleFollow, getHoldings, saveHoldings} from './store.js';
import {parseNumber, makeHolding, summarize} from './portfolio.js';
import {describe} from './results.js';
import {searchCompanies} from './search.js';

const view = document.querySelector('#view');
const q = document.querySelector('#q');
const results = document.querySelector('#results');
let companies = [], news = {items:[]}, latest = {items:[]}, figures = {};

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

function chart(ticker) {
  const box = el('div', {className:'chart'});
  const b = el('button', {type:'button', textContent:'Load price chart'});
  b.onclick = () => {
    const holder = el('div', {className:'tradingview-widget-container'}, el('div', {className:'tradingview-widget-container__widget'}),
      el('div', {className:'tradingview-widget-copyright'}, link('https://www.tradingview.com/', 'Chart by TradingView')));
    const s = el('script', {src:'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js', async:true});
    s.textContent = JSON.stringify({symbol:ticker.replace('-', '.'), interval:'D', theme:matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light', width:'100%', height:400});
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

// A text field that suggests companies while you type a name or ticker.
function stockPicker() {
  const input = el('input', {name:'stock', autocomplete:'off', placeholder:'Type a name, e.g. Nvidia', required:true,
    role:'combobox', ariaExpanded:'false', ariaAutoComplete:'list'});
  const list = el('ul', {className:'suggest', role:'listbox', hidden:true});
  let hits = [], active = 0, picked = null;
  const close = () => { list.hidden = true; input.ariaExpanded = 'false'; };
  const choose = c => { picked = c; input.value = `${c.ticker} · ${c.name}`; close(); };
  const paint = () => {
    list.replaceChildren(...hits.map((c, i) => el('li', {role:'option', ariaSelected:String(i === active),
      textContent:`${c.ticker} · ${c.name}`, onpointerdown:e => e.preventDefault(), onclick:() => choose(c)})));
    list.hidden = !hits.length;
    input.ariaExpanded = String(!!hits.length);
  };
  input.oninput = () => { picked = null; active = 0; hits = searchCompanies(companies, input.value); paint(); };
  input.onblur = close;
  input.onkeydown = e => {
    if (list.hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); active = (active + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; paint(); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(hits[active]); }
    else if (e.key === 'Escape') close();
  };
  // Without a pick, only an exact ticker counts: guessing from a name could save the wrong stock.
  const value = () => picked ?? companies.find(c => c.ticker === input.value.trim().toUpperCase().replace('.', '-'));
  return {node:el('div', {className:'picker'}, el('label', {}, 'Stock', input), list), value};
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

const usd = n => n.toLocaleString('en-US', {style:'currency', currency:'USD'});
const signed = (gain, pct) => el('span', {className:gain < 0 ? 'down' : 'up', textContent:`${gain < 0 ? '−' : '+'}${usd(Math.abs(gain))} (${Math.abs(pct).toFixed(1)}%)`});

function portfolio() {
  const holdings = getHoldings();
  const s = summarize(holdings);
  const field = (label, props) => el('label', {}, label, el('input', {autocomplete:'off', ...props}));
  const picker = stockPicker();
  const buy = field('Buy price per share (USD)', {name:'buy', inputMode:'decimal', required:true});
  const mode = el('select', {name:'mode'}, el('option', {value:'shares', textContent:'Number of shares'}), el('option', {value:'value', textContent:'Value today (USD)'}));
  const amount = field('How much you hold', {name:'amount', inputMode:'decimal', required:true});
  const price = field('Price now (USD, optional)', {name:'price', inputMode:'decimal'});
  const error = el('p', {className:'error', role:'alert'});
  const form = el('form', {className:'add'}, picker.node, buy, el('label', {}, 'Amount as', mode), amount, price,
    el('button', {type:'submit', textContent:'Add'}), error);
  form.onsubmit = e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    const ticker = picker.value()?.ticker;
    const b = parseNumber(d.buy), a = parseNumber(d.amount), p = d.price.trim() ? parseNumber(d.price) : null;
    if (!ticker) return error.textContent = 'Pick a stock from the list that appears while you type.';
    if (!b || !a || (d.price.trim() && !p)) return error.textContent = 'Enter positive numbers without thousands separators, for example 1000 or 12,50.';
    const h = makeHolding({ticker, buy:b, mode:d.mode, amount:a, price:p});
    if (!h) return error.textContent = 'To enter a value, also enter the price now.';
    saveHoldings([...holdings, h]);
    render();
  };
  const row = (r, i) => {
    const now = el('input', {inputMode:'decimal', value:r.price ?? '', placeholder:'Price now', ariaLabel:`Price now for ${r.ticker}`});
    now.onchange = () => {
      const p = now.value.trim() ? parseNumber(now.value) : null;
      if (now.value.trim() && !p) return now.setAttribute('aria-invalid', true);
      saveHoldings(holdings.map((h, j) => j === i ? {...h, price:p} : h));
      render();
    };
    const remove = el('button', {type:'button', textContent:'Remove'});
    remove.onclick = () => { saveHoldings(holdings.filter((_, j) => j !== i)); render(); };
    const c = companies.find(x => x.ticker === r.ticker);
    const headline = news.items.find(n => n.tickers.includes(r.ticker));
    const about = el('div', {className:'about meta'},
      el('span', {textContent:describe(resultsOf(c)).join(' · ') || 'No company results available.'}),
      headline ? link(headline.url, `News: ${headline.title}`) : null);
    return el('li', {className:'holding'},
      el('div', {}, el('a', {className:'tag', href:`#/stock/${r.ticker}`, textContent:r.ticker}), ` ${c?.name ?? ''}`,
        el('div', {className:'meta', textContent:`${+r.shares.toFixed(4)} ${+r.shares.toFixed(4) === 1 ? 'share' : 'shares'}, bought at ${usd(r.buy)}`})),
      el('div', {}, r.value === null ? el('span', {className:'meta', textContent:'Add the price now'}) : el('div', {}, `${usd(r.value)} `, signed(r.gain, r.percent))),
      now, remove, about);
  };
  return [
    el('h1', {textContent:'Portfolio'}),
    s.percent === null ? null : el('p', {className:'total'}, `${usd(s.value)} `, signed(s.gain, s.percent)),
    s.unpriced && s.percent !== null ? el('p', {className:'meta', textContent:`Total leaves out ${s.unpriced} without a price.`}) : null,
    s.rows.length ? el('ul', {className:'list'}, ...s.rows.map(row)) : el('p', {className:'empty', textContent:'Nothing here yet. Add your first holding below.'}),
    el('h2', {textContent:'Add a holding'}), form,
    el('p', {className:'meta', textContent:'Prices do not update by themselves: you type them in. Everything stays in this browser.'})
  ];
}

const privacy = () => [el('h1', {textContent:'Privacy'}),
  el('p', {textContent:'YXWatch has no accounts and sets no cookies. Your followed stocks and holdings are saved in this browser only.'}),
  el('p', {textContent:'The site is hosted on GitHub Pages, so GitHub receives your IP address when you visit. TradingView receives it only if you load a chart.'})];

let turn = 0;
async function render() {
  const mine = ++turn;
  const [, page = '', arg = ''] = location.hash.split('/');
  const nodes = page === 'stock' ? await stock(decodeURIComponent(arg)) : page === 'following' ? await following()
    : page === 'portfolio' ? portfolio() : page === 'privacy' ? privacy()
    : [el('h1', {textContent:'Market news'}), news.updated ? el('p', {className:'meta', textContent:`Updated ${when(news.updated)}`}) : null,
       newsList(news.items, 'No market headlines right now.'),
       el('h2', {textContent:'Latest company filings'}),
       filingList(latest.items.map(f => ({...f, label:`${f.ticker} · ${f.name}: ${f.label}`})))];
  if (mine !== turn) return;
  view.replaceChildren(...nodes.filter(Boolean));
  document.querySelectorAll('[data-tab]').forEach(a => a.classList.toggle('on', a.dataset.tab === (page || 'market')));
}

q.addEventListener('input', () => {
  const hits = searchCompanies(companies, q.value);
  results.replaceChildren(...hits.map(c => el('li', {}, el('a', {href:`#/stock/${c.ticker}`, textContent:`${c.ticker}  ${c.name}`}))));
  results.hidden = !hits.length;
});
q.addEventListener('keydown', e => { if (e.key === 'Enter') results.querySelector('a')?.click(); });
addEventListener('hashchange', () => { results.hidden = true; q.value = ''; render(); });

try {
  [companies, news] = await Promise.all([json('data/companies.json'), json('data/news.json')]);
  latest = await json('data/latest.json').catch(() => latest);
  figures = await json('data/results.json').catch(() => figures);
  render();
} catch {
  view.textContent = 'News could not be loaded. Please try again in a few minutes.';
}
