import {getFollows, toggleFollow} from './store.js';

const view = document.querySelector('#view');
const q = document.querySelector('#q');
const results = document.querySelector('#results');
let companies = [], news = {items:[]}, latest = {items:[]};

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

async function stock(ticker) {
  const c = companies.find(x => x.ticker === ticker);
  if (!c) return [el('p', {textContent:'Stock not found. Try the search.'})];
  let filings = null;
  if (c.hasFilings) filings = await json(`data/filings/${c.ticker}.json`).then(d => d.items).catch(() => null);
  return [
    el('div', {className:'title'}, el('h1', {textContent:`${c.ticker} · ${c.name}`}), followButton(c.ticker)),
    chart(c.ticker),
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

const privacy = () => [el('h1', {textContent:'Privacy'}),
  el('p', {textContent:'YXMARKETS has no accounts and sets no cookies. Your followed stocks are saved in this browser only.'}),
  el('p', {textContent:'The site is hosted on GitHub Pages, so GitHub receives your IP address when you visit. TradingView receives it only if you load a chart.'})];

let turn = 0;
async function render() {
  const mine = ++turn;
  const [, page = '', arg = ''] = location.hash.split('/');
  const nodes = page === 'stock' ? await stock(decodeURIComponent(arg)) : page === 'following' ? await following()
    : page === 'privacy' ? privacy()
    : [el('h1', {textContent:'Market news'}), news.updated ? el('p', {className:'meta', textContent:`Updated ${when(news.updated)}`}) : null,
       newsList(news.items, 'No market headlines right now.'),
       el('h2', {textContent:'Latest company filings'}),
       filingList(latest.items.map(f => ({...f, label:`${f.ticker} · ${f.name}: ${f.label}`})))];
  if (mine !== turn) return;
  view.replaceChildren(...nodes.filter(Boolean));
  document.querySelectorAll('[data-tab]').forEach(a => a.classList.toggle('on', a.dataset.tab === (page || 'market')));
}

q.addEventListener('input', () => {
  const s = q.value.trim().toLowerCase();
  const hits = s ? [...companies.filter(c => c.ticker.toLowerCase().startsWith(s)),
    ...companies.filter(c => !c.ticker.toLowerCase().startsWith(s) && c.name.toLowerCase().includes(s))].slice(0, 8) : [];
  results.replaceChildren(...hits.map(c => el('li', {}, el('a', {href:`#/stock/${c.ticker}`, textContent:`${c.ticker}  ${c.name}`}))));
  results.hidden = !hits.length;
});
q.addEventListener('keydown', e => { if (e.key === 'Enter') results.querySelector('a')?.click(); });
addEventListener('hashchange', () => { results.hidden = true; q.value = ''; render(); });

try {
  [companies, news] = await Promise.all([json('data/companies.json'), json('data/news.json')]);
  latest = await json('data/latest.json').catch(() => latest);
  render();
} catch {
  view.textContent = 'News could not be loaded. Please try again in a few minutes.';
}
