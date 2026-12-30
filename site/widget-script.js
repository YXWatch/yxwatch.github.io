// YXWatch portfolio widget for the free Scriptable app on iPhone.
// Run it once inside Scriptable to set it up, then add a Scriptable widget to the Home Screen.
// Asked through Siri (a Shortcut that runs this script), it reads your total aloud.
// Put "next" in the Parameter box for a countdown to the next report. Lock Screen sizes work too.
// Put "news" in the widget's Parameter box for headlines instead of your portfolio.
// Your invite code, Finnhub key and portfolio stay in this iPhone's Keychain.
const SITE = 'https://yxwatch.yxwatch.workers.dev';
const get = name => Keychain.contains(`yxw.${name}`) ? Keychain.get(`yxw.${name}`) : '';
const put = (name, value) => value ? Keychain.set(`yxw.${name}`, value) : Keychain.contains(`yxw.${name}`) && Keychain.remove(`yxw.${name}`);

async function json(url, headers = {}) {
  const r = new Request(url);
  r.headers = headers;
  r.timeoutInterval = 15;
  const text = await r.loadString();
  if (r.response.statusCode !== 200) throw new Error(String(r.response.statusCode));
  return JSON.parse(text);
}

// The same arithmetic as the website: totals in US dollars, a typed price where none loads.
async function load(holdings) {
  const notes = [];
  let fx = null, rates = {};
  try { const d = await json(`${SITE}/data/fx.json`, {Authorization:`Bearer ${get('code')}`}); fx = d.usdPerEur; rates = d.rates ?? {}; }
  catch (e) { notes.push(e.message === '401' ? 'Invite code refused' : 'No euro rate'); }
  const quotes = {}, key = get('key');
  const tickers = [...new Set(holdings.filter(h => !h.kind).map(h => h.ticker))].slice(0, 40);
  for (const t of key ? tickers : []) {
    try {
      const d = await json(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(t.replace('-', '.'))}&token=${encodeURIComponent(key)}`);
      if (d.c > 0) quotes[t] = {price:d.c, day:typeof d.dp === 'number' ? d.dp : null};
    } catch (e) { notes.push(e.message === '401' || e.message === '403' ? 'Finnhub key refused' : 'Some prices did not load'); break; }
  }
  const ids = holdings.filter(h => h.kind === 'crypto').map(h => h.id);
  if (ids.length) {
    try {
      const list = await json(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&price_change_percentage=24h&ids=${ids.map(encodeURIComponent).join(',')}`);
      for (const c of list) quotes[`coin:${c.id}`] = {price:c.current_price, day:c.price_change_percentage_24h_in_currency};
    } catch { notes.push('Crypto prices did not load'); }
  }
  const rateOf = c => !c || c === 'USD' ? 1 : c === 'EUR' ? fx : fx && rates[c] ? fx / rates[c] : null;
  const show = rateOf(get('show')) ? get('show') || 'USD' : 'USD';
  const rows = holdings.map(h => {
    const rate = rateOf(h.currency);
    const q = h.kind === 'crypto' ? quotes[`coin:${h.id}`] : h.kind ? null : quotes[h.ticker];
    const price = q ? q.price : h.kind === 'crypto' ? null : h.price && rate ? h.price * rate : null;
    const cost = rate ? h.buy * h.shares * rate : null;
    const value = price && cost !== null ? price * h.shares : null;
    return {name:h.ticker, cash:h.kind === 'cash', value, cost, day:q && typeof q.day === 'number' && q.day > -100 ? q.day : null};
  });
  const priced = rows.filter(r => r.value !== null), moved = priced.filter(r => r.day !== null);
  const sum = (list, f) => list.reduce((s, r) => s + f(r), 0);
  const value = sum(priced, r => r.value), cost = sum(priced, r => r.cost);
  const before = sum(moved, r => r.value / (1 + r.day / 100));
  return {
    show, per:rateOf(show),
    value:priced.length ? value : null, gain:value - cost, percent:cost - sum(priced, r => r.cash ? r.cost : 0) ? (value - cost) / (cost - sum(priced, r => r.cash ? r.cost : 0)) * 100 : null,
    day:moved.length ? (sum(moved, r => r.value) / before - 1) * 100 : null,
    movers:moved.sort((a, b) => Math.abs(b.day) - Math.abs(a.day)),
    unpriced:rows.length - priced.length, notes:[...new Set(notes)]
  };
}

const money = (n, currency) => n.toLocaleString('en-US', {style:'currency', currency});
const signed = n => `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
const ink = Color.dynamic(new Color('#111111'), new Color('#f2f2f2'));
const dim = Color.dynamic(new Color('#666666'), new Color('#9a9a9a'));
const tint = n => n >= 0 ? Color.dynamic(new Color('#0a7a35'), new Color('#4cd27a')) : Color.dynamic(new Color('#b3261e'), new Color('#ff7b72'));

function line(to, text, size, color = ink, bold = false) {
  const t = to.addText(text);
  t.font = bold ? Font.boldSystemFont(size) : Font.systemFont(size);
  t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.6;
  return t;
}

async function headlines(w, family, holdings) {
  const mine = new Set([...JSON.parse(get('follows') || '[]'), ...holdings.filter(h => !h.kind).map(h => h.ticker)]);
  w.url = `${SITE}/#/following`;
  let items = [];
  try { items = (await json(`${SITE}/data/news.json`, {Authorization:`Bearer ${get('code')}`})).items.filter(a => a.tickers.some(x => mine.has(x))); }
  catch (e) { line(w, e.message === '401' ? 'Invite code refused' : 'News did not load', 13); return w; }
  for (const a of items.slice(0, family === 'large' ? 7 : family === 'medium' ? 3 : 1)) {
    w.addSpacer(5);
    line(w, a.title, 12, ink, true).lineLimit = family === 'small' ? 5 : 2;
    line(w, `${a.tickers.filter(x => mine.has(x)).join(' ')} · ${a.source}`, 9, dim);
  }
  if (!items.length) line(w, 'No headlines for your stocks right now.', 13).lineLimit = 3;
  w.addSpacer();
  return w;
}

const when = n => n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`;

// Days until the next expected report among held and followed stocks.
async function countdown(w, holdings) {
  const mine = new Set([...JSON.parse(get('follows') || '[]'), ...holdings.filter(h => !h.kind).map(h => h.ticker)]);
  w.url = `${SITE}/#/today`;
  let dates = {};
  try { dates = (await json(`${SITE}/data/feed.json`, {Authorization:`Bearer ${get('code')}`})).next ?? {}; }
  catch (e) { line(w, e.message === '401' ? 'Invite code refused' : 'Dates did not load', 13); return w; }
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const soon = Object.entries(dates).filter(([t]) => mine.has(t)).map(([t, d]) => [t, Math.round((new Date(`${d}T00:00:00`) - start) / 86400000)])
    .filter(x => x[1] >= 0).sort((a, b) => a[1] - b[1]);
  if (!soon.length) { line(w, 'No report dates for your stocks.', 13).lineLimit = 3; return w; }
  line(w, 'Next report (estimate)', 11, dim);
  line(w, `${soon[0][0]} ${when(soon[0][1])}`, 17, ink, true);
  for (const [t, n] of soon.slice(1, 3)) line(w, `${t} ${when(n)}`, 11, dim);
  return w;
}

// The small Lock Screen shapes.
function lockScreen(w, family, p) {
  const value = p.value === null ? 'no price' : money(p.value / p.per, p.show), change = p.day === null ? '–' : signed(p.day);
  if (family === 'accessoryInline') line(w, `${value} ${change}`, 12);
  else if (family === 'accessoryCircular') { line(w, 'today', 9); line(w, change, 13, ink, true); }
  else { line(w, 'YXWatch', 11, ink, true); line(w, value, 15, ink, true); line(w, `${change} today`, 11); }
  return w;
}

async function build(family, kind = '') {
  const w = new ListWidget();
  w.backgroundColor = Color.dynamic(new Color('#ffffff'), new Color('#111214'));
  w.url = `${SITE}/#/portfolio`;
  w.refreshAfterDate = new Date(Date.now() + 15 * 60000);
  const holdings = JSON.parse(get('holdings') || '[]');
  line(w, 'YXWatch', 11, dim, true);
  const news = kind.trim().toLowerCase() === 'news';
  const next = kind.trim().toLowerCase() === 'next';
  if (!holdings.length && !((news || next) && get('follows'))) {
    line(w, 'Open Scriptable and run this script to set up.', 13).lineLimit = 4;
    return w;
  }
  if (news) return headlines(w, family, holdings);
  if (next) return countdown(w, holdings);
  const p = await load(holdings);
  if (String(family).startsWith('accessory')) {
    const small = new ListWidget();
    small.url = w.url;
    return lockScreen(small, family, p);
  }
  if (p.value === null) line(w, 'No prices yet', 17, ink, true);
  else {
    line(w, money(p.value / p.per, p.show), 24, ink, true);
    if (p.percent !== null) line(w, `${signed(p.percent)} since buy`, 12, tint(p.percent));
    if (p.day !== null) line(w, `${signed(p.day)} today`, 12, tint(p.day));
  }
  const rows = family === 'large' ? 8 : family === 'medium' ? 3 : 0;
  if (rows && p.movers.length) {
    w.addSpacer(6);
    for (const r of p.movers.slice(0, rows)) {
      const s = w.addStack();
      line(s, r.name, 12, ink, true);
      s.addSpacer();
      line(s, signed(r.day), 12, tint(r.day));
    }
  }
  w.addSpacer();
  const note = p.notes[0] ?? (p.unpriced ? `${p.unpriced} without a price` : '');
  const time = new Date().toLocaleTimeString('en-GB', {hour:'2-digit', minute:'2-digit'});
  line(w, note || `${time} · Finnhub, CoinGecko`, 9, dim);
  return w;
}

async function ask(title, message) {
  const a = new Alert();
  a.title = title;
  a.message = message;
  a.addSecureTextField('paste here');
  a.addAction('Save');
  a.addCancelAction('Skip');
  return await a.presentAlert() === -1 ? null : a.textFieldValue(0).trim();
}

async function importBackup() {
  const first = new Alert();
  first.title = 'Now pick your backup file';
  first.message = 'Choose yxwatch-backup.json. You save it on the website under Portfolio, Tools.';
  first.addAction('Choose file');
  first.addCancelAction('Skip');
  if (await first.presentAlert() === -1) return;
  let file;
  try { file = await DocumentPicker.openFile(); } catch { return; } // closed without picking
  let v = null;
  try { v = JSON.parse(FileManager.local().readString(file)); } catch {}
  const list = v?.app === 'yxwatch' && Array.isArray(v.holdings) ? v.holdings.filter(h => h && h.ticker && h.buy > 0 && h.shares > 0) : null;
  if (list) {
    put('holdings', JSON.stringify(list));
    put('follows', JSON.stringify(Array.isArray(v.follows) ? v.follows : []));
    put('show', v.show || '');
  }
  const a = new Alert();
  a.title = list ? `Imported ${list.length} holdings` : 'That is not a YXWatch backup file';
  a.addAction('OK');
  await a.presentAlert();
}

async function menu() {
  const a = new Alert();
  a.title = 'YXWatch widget';
  for (const name of ['Set up', 'Import portfolio backup', 'Preview portfolio', 'Delete everything from this widget', 'Preview news']) a.addAction(name);
  a.addCancelAction('Close');
  const pick = await a.presentSheet();
  if (pick === 0) {
    const code = await ask('Invite code', 'The code you use to open YXWatch.');
    if (code) put('code', code);
    const key = await ask('Finnhub key', 'Your own free key, for stock and ETF prices.');
    if (key) put('key', key);
    await importBackup();
  } else if (pick === 1) await importBackup();
  else if (pick === 3) for (const name of ['code', 'key', 'holdings', 'follows', 'show']) put(name, '');
  if (pick >= 0 && pick <= 2) await (await build('medium')).presentMedium();
  else if (pick === 4) await (await build('medium', 'news')).presentMedium();
}

if (config.runsInWidget) Script.setWidget(await build(config.widgetFamily, args.widgetParameter ?? ''));
else if (config.runsWithSiri) {
  const p = await load(JSON.parse(get('holdings') || '[]'));
  Speech.speak(p.value === null ? 'No prices yet.' : `Your portfolio is ${money(p.value / p.per, p.show)}${p.day === null ? '' : `, ${signed(p.day)} today`}.`);
} else await menu();
Script.complete();
