// The Discover pages: screener, insider buying, big funds, calendar, registrations, industries, quiz and words.
import {screen, clusters, busyIndustries, CALENDAR, TERMS} from './insight.js';
import {t, number} from './i18n.js';

const back = ({el}) => el('a', {className:'meta', href:'#/discover', textContent:t('← Discover')});
const list = ({el}, items, empty) => items.length ? el('ul', {className:'list'}, ...items) : el('p', {className:'empty', textContent:empty});
const tag = ({el}, ticker) => el('a', {className:'tag', href:`#/stock/${ticker}`, textContent:ticker});

const PAGES = [
  ['today', 'Your briefing', 'What is due, filed and in the news for your stocks.'],
  ['screener', 'Screener', 'Filter companies by industry, profit, growth and dividends.'],
  ['insiders', 'Insiders buying', 'Companies where several of their own people bought.'],
  ['funds', 'Big investors', 'What a few well-known funds held, and what changed.'],
  ['calendar', 'Calendar', 'Company reports, rate decisions and inflation figures.'],
  ['registrations', 'New registrations', 'Companies that filed to sell shares to the public.'],
  ['industries', 'Industries in the news', 'Which industries the headlines are about.'],
  ['quiz', 'Quick quiz', 'Did sales rise or fall? Test your guess.'],
  ['words', 'Words explained', 'What 8-K, ETF, dividend and the rest mean.']
];

function screener(ctx) {
  const {el, companies, figures, dividends} = ctx;
  const state = {sector:'', profit:false, growing:false, dividend:false, sort:'size'};
  const out = el('div');
  const paint = () => {
    const hits = screen(companies, figures, dividends, state);
    out.replaceChildren(el('p', {className:'meta', textContent:t('{n} companies match. Showing up to 40.', {n:hits.length})}),
      list(ctx, hits.slice(0, 40).map(c => el('li', {}, tag(ctx, c.ticker), ` ${c.name}`,
        el('div', {className:'meta', textContent:[t(c.sector), c.growth === null ? null : t('Sales {pct} on a year earlier', {pct:`${c.growth < 0 ? '−' : '+'}${number(Math.abs(c.growth))}%`})].filter(Boolean).join(' · ')}))), t('No company matches these filters.')));
  };
  const select = (name, options) => {
    const node = el('select', {ariaLabel:name}, ...options.map(([value, textContent]) => el('option', {value, textContent})));
    return node;
  };
  const sectors = [...new Set(companies.map(c => c.sector).filter(Boolean))].sort();
  const industry = select(t('Industry'), [['', t('All industries')], ...sectors.map(s => [s, t(s)])]);
  industry.onchange = () => { state.sector = industry.value; paint(); };
  const sort = select(t('Sort by'), [['size', t('Biggest first')], ['growth', t('Fastest sales growth first')]]);
  sort.onchange = () => { state.sort = sort.value; paint(); };
  const box = (key, text) => {
    const input = el('input', {type:'checkbox'});
    input.onchange = () => { state[key] = input.checked; paint(); };
    return el('label', {className:'check'}, input, ` ${text}`);
  };
  paint();
  return [el('h1', {textContent:t('Screener')}), el('div', {className:'card add'}, industry, sort, box('profit', t('Made a profit last quarter')), box('growing', t('Sales are growing')), box('dividend', t('Pays a dividend'))),
    out, el('p', {className:'meta', textContent:t('From SEC filings for the biggest US-listed companies. A match is not a recommendation.')})];
}

async function insiderBuying(ctx) {
  const {el, json, companies, day, usd} = ctx;
  const trades = await json('data/insiders.json').catch(() => ({}));
  return [el('h1', {textContent:t('Insiders buying')}),
    list(ctx, clusters(trades).map(x => el('li', {}, tag(ctx, x.ticker), ` ${companies.find(c => c.ticker === x.ticker)?.name ?? ''}`,
      el('div', {className:'meta', textContent:t('{n} people bought, {sum} in total, latest {date}', {n:x.people, sum:usd(x.value), date:day(x.date)})}))), t('No company had two or more insiders buying in the last 90 days.')),
    el('p', {className:'meta', textContent:t('From SEC Form 4. Insiders can be wrong too, so this is not a signal to buy.')})];
}

const CHANGE = {new:'New', more:'Bought more', less:'Sold some', same:'Unchanged'};
async function bigFunds(ctx) {
  const {el, json, link, day, usd} = ctx;
  const items = await json('data/funds.json').then(d => d.items).catch(() => []);
  return [el('h1', {textContent:t('Big investors')}),
    ...(items.length ? items.flatMap(f => [el('h2', {textContent:f.name}),
      el('p', {className:'meta'}, t('Held on {date}, published {filed}.', {date:day(f.quarter), filed:day(f.date)}) + ' ', link(f.url, t('SEC filing'))),
      el('ul', {className:'list'}, ...f.holdings.slice(0, 15).map(h => el('li', {className:'line'}, el('span', {textContent:h.name}), el('span', {className:'meta', textContent:t(CHANGE[h.change])}), el('strong', {textContent:`${number(h.weight)}%`})))),
      f.sold.length ? el('p', {className:'meta', textContent:t('No longer listed: {list}', {list:f.sold.join(', ')})}) : null])
      : [el('p', {className:'empty', textContent:t('Not collected yet.')})]),
    el('p', {className:'meta', textContent:t('These reports arrive up to 45 days after the quarter and only cover US-listed shares. The funds may have changed since.')})];
}

function calendar(ctx) {
  const {el, companies, mine, day, today} = ctx;
  const reports = mine.map(x => companies.find(c => c.ticker === x)).filter(c => c?.next).map(c => ({date:c.next, what:t('{ticker} report (estimated)', {ticker:c.ticker})}));
  const items = [...reports, ...CALENDAR.map(e => ({date:e.date, what:t(e.what)}))].filter(e => e.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 30);
  return [el('h1', {textContent:t('Calendar')}),
    list(ctx, items.map(e => el('li', {className:'line2'}, el('strong', {textContent:day(e.date)}), el('span', {textContent:e.what}))), t('Nothing coming up.')),
    el('p', {className:'meta', textContent:t('Official dates from the Federal Reserve and the Bureau of Labor Statistics, which can change. Company report dates are estimates.')})];
}

async function registrations(ctx) {
  const {el, json, link, day} = ctx;
  const items = await json('data/registrations.json').then(d => d.items).catch(() => []);
  return [el('h1', {textContent:t('New registrations')}),
    el('p', {className:'meta', textContent:t('Companies without a US ticker that filed to sell shares in the last 30 days. Many are tiny shell companies, and filing does not mean they will list.')}),
    list(ctx, items.map(x => el('li', {}, link(x.url, x.name), el('div', {className:'meta', textContent:day(x.date)}))), t('None collected yet.'))];
}

function industries(ctx) {
  const {el, news, companies, bars} = ctx;
  const found = busyIndustries(news, companies);
  return [el('h1', {textContent:t('Industries in the news')}),
    found.length ? bars(found.map(x => ({...x, name:`${t(x.label)} (${x.n})`}))) : el('p', {className:'empty', textContent:t('No headlines to count right now.')}),
    el('p', {className:'meta', textContent:t('Counted from current headlines that name a listed company.')})];
}

let score = {right:0, asked:0};
function quiz(ctx) {
  const {el, companies, figures, day} = ctx;
  const pool = companies.filter(c => !c.etf && figures[Number(c.cik)]?.sales?.every(n => n > 0)).slice(0, 200);
  if (!pool.length) return [el('h1', {textContent:t('Quick quiz')}), el('p', {className:'empty', textContent:t('Not collected yet.')})];
  const box = el('div', {className:'card'});
  const ask = () => {
    const c = pool[Math.floor(Math.random() * pool.length)], r = figures[Number(c.cik)], change = (r.sales[0] - r.sales[1]) / r.sales[1] * 100;
    const said = el('p', {role:'status'});
    const next = el('button', {type:'button', textContent:t('Next question'), hidden:true});
    next.onclick = ask;
    const buttons = [['Rose', true], ['Fell', false]].map(([label, up]) => {
      const b = el('button', {type:'button', textContent:t(label)});
      b.onclick = () => {
        const right = up === change >= 0;
        score = {right:score.right + right, asked:score.asked + 1};
        said.textContent = `${right ? t('Right!') : t('Not this time.')} ${t('Sales changed by {pct}.', {pct:`${change < 0 ? '−' : '+'}${number(Math.abs(change))}%`})} ${t('Score: {right} of {asked}', score)}`;
        buttons.forEach(x => x.disabled = true);
        next.hidden = false;
      };
      return b;
    });
    box.replaceChildren(el('p', {textContent:t('{name}: did sales rise or fall in the quarter to {date}, compared with a year earlier?', {name:c.name, date:day(r.end)})}),
      el('div', {className:'chips'}, ...buttons), said, next);
  };
  ask();
  return [el('h1', {textContent:t('Quick quiz')}), box];
}

const words = ({el}) => [el('h1', {textContent:t('Words explained')}),
  el('div', {className:'list'}, ...TERMS.map(([word, meaning]) => el('details', {}, el('summary', {textContent:t(word)}), el('p', {textContent:t(meaning)}))))];

export async function discover(ctx, page) {
  const pages = {screener, insiders:insiderBuying, funds:bigFunds, calendar, registrations, industries, quiz, words};
  if (Object.hasOwn(pages, page)) return [back(ctx), ...await pages[page](ctx)];
  const {el} = ctx;
  return [el('h1', {textContent:t('Discover')}),
    el('ul', {className:'list'}, ...PAGES.map(([id, name, about]) => el('li', {}, el('a', {href:id === 'today' ? '#/today' : `#/discover/${id}`}, el('strong', {textContent:t(name)})), el('div', {className:'meta', textContent:t(about)}))))];
}
