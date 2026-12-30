import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {summarize, periodChange} from '../site/portfolio.js';

const source = await readFile(new URL('../site/widget-script.js', import.meta.url), 'utf8');
const AsyncFunction = (async () => {}).constructor;

// Runs the script as a widget, with stand-ins for Scriptable's functions.
async function run(stored, {family = 'medium', refuse = false, parameter = ''} = {}) {
  const texts = [], asked = [];
  const stack = () => ({addText(s) { const t = {}; texts.push(s); return t; }, addSpacer() {}, addStack:stack});
  class Request {
    constructor(url) { this.url = url; }
    async loadString() {
      asked.push([this.url, this.headers]);
      this.response = {statusCode:refuse ? 401 : 200};
      if (this.url.endsWith('fx.json')) return '{"usdPerEur":1.2}';
      if (this.url.includes('coingecko')) return '[{"id":"bitcoin","current_price":200,"price_change_percentage_24h_in_currency":-5}]';
      if (this.url.endsWith('news.json')) return JSON.stringify({items:[{title:'Zed rises',source:'z',tickers:['ZZZ']},{title:'Ayy falls',source:'a',tickers:['AAA']},{title:'Other',source:'o',tickers:['QQQ']}]});
      if (this.url.endsWith('feed.json')) return JSON.stringify({next:{ZZZ:'2099-01-01'}});
      return '{"c":150,"dp":2}';
    }
  }
  const color = function () {}; color.dynamic = () => ({});
  const Keychain = {contains:k => k in stored, get:k => stored[k], set() {}, remove() {}};
  await new AsyncFunction('Keychain', 'Request', 'ListWidget', 'Color', 'Font', 'config', 'Script', 'args', source)(
    Keychain, Request, function () { Object.assign(this, stack()); }, color, {boldSystemFont() {}, systemFont() {}},
    {runsInWidget:true, widgetFamily:family}, {setWidget() {}, complete() {}}, {widgetParameter:parameter});
  return {texts, asked};
}

const holdings = [
  {ticker:'AAA', buy:100, shares:2, price:null},
  {ticker:'BTC', kind:'crypto', id:'bitcoin', buy:100, shares:1, price:null},
  {ticker:'MINE', kind:'own', country:'DE', currency:'EUR', buy:10, shares:5, price:12}
];
const stored = {'yxw.holdings':JSON.stringify(holdings), 'yxw.code':'my-invite-code', 'yxw.key':'k'};

test('the widget shows the same totals as the website', async () => {
  const {texts, asked} = await run(stored);
  const quotes = {AAA:{price:150, day:2}}, live = {bitcoin:{price:200, day:-5}};
  const s = summarize(holdings, {fx:1.2, quotes, live}), day = periodChange(s.rows, 'day');
  assert.ok(texts.includes(`$${s.value.toFixed(2)}`), texts.join('|'));
  assert.ok(texts.includes(`+${s.percent.toFixed(2)}% since buy`), texts.join('|'));
  assert.ok(texts.includes(`${day.percent.toFixed(2)}% today`), texts.join('|'));
  assert.deepEqual(asked.filter(a => a[1]?.Authorization).map(a => new URL(a[0]).host), ['yxwatch.yxwatch.workers.dev']);
});

test('the small widget lists no holdings, and a refused code is said', async () => {
  assert.ok(!(await run(stored, {family:'small'})).texts.includes('AAA'));
  assert.ok((await run(stored, {refuse:true})).texts.includes('Invite code refused'));
  assert.ok((await run({})).texts.some(t => t.includes('set up')));
});

test('the news widget shows headlines for held and followed stocks', async () => {
  const {texts} = await run({...stored, 'yxw.follows':'["ZZZ"]'}, {parameter:'news'});
  assert.ok(texts.includes('Zed rises') && texts.includes('Ayy falls') && !texts.includes('Other'), texts.join('|'));
});

test('totals can be shown in euros', async () => {
  const {texts} = await run({...stored, 'yxw.show':'EUR'});
  assert.ok(texts.some(x => x.startsWith('€')), texts.join('|'));
});

test('lock screen and countdown sizes show something', async () => {
  const lock = await run(stored, {family:'accessoryRectangular'});
  assert.ok(lock.texts.some(x => x.startsWith('$')), lock.texts.join('|'));
  const next = await run({...stored, 'yxw.follows':'["ZZZ"]'}, {parameter:'next'});
  assert.ok(next.texts.some(x => x.startsWith('ZZZ ')), next.texts.join('|'));
});

// Runs the menu inside Scriptable, picking "Import portfolio backup" and then closing the file picker.
test('closing the file picker does not crash the widget setup', async () => {
  const titles = [];
  function Alert() { this.addAction = () => {}; this.addCancelAction = () => {}; this.presentSheet = async () => 1;
    this.presentAlert = async () => { titles.push(this.title); return 0; }; }
  const DocumentPicker = {openFile:async () => { throw new Error('cancelled'); }};
  const nothing = () => ({addText:() => ({}), addSpacer() {}, addStack:nothing});
  const color = function () {}; color.dynamic = () => ({});
  await new AsyncFunction('Keychain', 'Alert', 'DocumentPicker', 'FileManager', 'ListWidget', 'Color', 'Font', 'config', 'Script', 'args', 'Request', source)(
    {contains:() => false, set() {}, remove() {}}, Alert, DocumentPicker, {}, function () { Object.assign(this, nothing(), {presentMedium() {}}); },
    color, {boldSystemFont() {}, systemFont() {}}, {}, {complete() {}}, {}, class {});
  assert.ok(titles.some(t => /backup file/i.test(t)), 'says what to pick first');
});

test('the countdown words one day and today correctly', async () => {
  const day = n => new Date(Date.now() + n * 86400000).toLocaleDateString('sv-SE');
  const next = {AAA:day(0), BBB:day(1), ZZZ:day(5)};
  const texts = [];
  const stack = () => ({addText(s) { texts.push(s); return {}; }, addSpacer() {}, addStack:stack});
  class Request { async loadString() { this.response = {statusCode:200}; return JSON.stringify({next}); } }
  const color = function () {}; color.dynamic = () => ({});
  await new AsyncFunction('Keychain', 'Request', 'ListWidget', 'Color', 'Font', 'config', 'Script', 'args', source)(
    {contains:k => k === 'yxw.follows', get:() => '["AAA","BBB","ZZZ"]'}, Request, function () { Object.assign(this, stack()); }, color,
    {boldSystemFont() {}, systemFont() {}}, {runsInWidget:true, widgetFamily:'medium'}, {setWidget() {}, complete() {}}, {widgetParameter:'next'});
  assert.ok(texts.includes('AAA today') && texts.includes('BBB tomorrow') && texts.includes('ZZZ in 5 days'), texts.join('|'));
});
