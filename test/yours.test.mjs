import test from 'node:test';
import assert from 'node:assert/strict';
import {splitsFor, applySplit, dismissSplit, rateOn, fxParts, addLot, noteDue, concentration, timeline} from '../site/yours.js';
import {splitPeriods, buildSplits, mergeSplits} from '../scripts/splits.mjs';
import {parseHistory} from '../scripts/lib.mjs';
import {freshResults} from '../scripts/results.mjs';
import {compose} from '../worker/push.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const splits = {NVDA:[{date:'2026-06-30', ratio:10}]};

test('a split is raised only for holdings typed in before it', () => {
  const h = {ticker:'NVDA', shares:2, buy:1000, added:'2026-01-05'};
  assert.equal(splitsFor(h, splits, '2026-12-28').length, 1);
  assert.equal(splitsFor({...h, added:'2026-08-01'}, splits, '2026-12-28').length, 0);
  assert.equal(splitsFor({...h, added:'2026-08-01', date:'2025-01-01'}, splits, '2026-12-28').length, 1);
  assert.equal(splitsFor({...h, kind:'crypto'}, splits, '2026-12-28').length, 0);
  assert.equal(splitsFor({ticker:'NVDA'}, splits, '2027-12-28').length, 0); // unknown date: only the last year
  assert.equal(splitsFor(dismissSplit(h, '2026-06-30'), splits, '2026-12-28').length, 0);
});

test('taking over the new share count keeps what was paid', () => {
  const h = applySplit({ticker:'NVDA', shares:2, buy:1000, price:900}, 20, '2026-06-30');
  assert.deepEqual([h.shares, h.buy, h.price, h.splits], [20, 100, null, ['2026-06-30']]);
});

test('records become one split per company', () => {
  assert.deepEqual(splitPeriods(new Date('2026-12-28T00:00:00Z')).slice(0, 4), ['CY2026Q4', 'CY2026Q4I', 'CY2026Q3', 'CY2026Q3I']);
  const rows = [{cik:1, end:'2026-07-12', val:10}, {cik:1, end:'2026-06-30', val:10}, {cik:2, end:'2026-03-01', val:1}, {cik:9, end:'2026-03-01', val:4}];
  const found = buildSplits([rows], [{ticker:'A', cik:'1'}, {ticker:'AA', cik:'1'}, {ticker:'B', cik:'2'}]);
  assert.deepEqual(found, {A:[{date:'2026-06-30', ratio:10}], AA:[{date:'2026-06-30', ratio:10}]});
  assert.deepEqual(mergeSplits({A:[{date:'2026-07-12', ratio:10}]}, found).A, [{date:'2026-07-12', ratio:10}]);
});

test('old exchange rates are read by year and looked up by day', () => {
  const years = parseHistory("<Cube time='2026-01-02'><Cube currency='USD' rate='1.25'/></Cube><Cube time='2025-12-31'><Cube currency='USD' rate='1.2'/></Cube>");
  assert.deepEqual(Object.keys(years), ['2025', '2026']);
  const all = {...years['2025'], ...years['2026']};
  assert.equal(rateOn(all, '2026-01-01').USD, 1.2);
  assert.equal(rateOn(all, '2026-03-01'), null);
});

test('a gain splits into share price and exchange rate, and the parts add up', () => {
  const rates = {'2025-01-02':{USD:1.0}}, now = {USD:1.25};
  const r = {shares:1, buy:100, currency:'USD', value:150, date:'2025-01-02'};
  const p = fxParts(r, 'EUR', rates, now);
  near(p.share, 40); near(p.currency, -20); near(p.total, 150 / 1.25 - 100);
  const paidInEuro = fxParts({...r, currency:'EUR', buy:100}, 'EUR', rates, now);
  near(paidInEuro.share + paidInEuro.currency, 150 / 1.25 - 100);
  assert.equal(fxParts(r, 'USD', rates, now), null);
  assert.equal(fxParts({...r, date:undefined}, 'EUR', rates, now), null);
  const two = fxParts(addLot(r, 1, 100, '2025-01-02'), 'EUR', rates, now);
  assert.ok(two);
  assert.equal(fxParts(addLot(r, 1, 100, ''), 'EUR', rates, now), null);
});

test('a note comes back after six months', () => {
  const h = {note:{text:'cheap'}, added:'2026-01-01'};
  assert.ok(noteDue(h, '2026-07-05'));
  assert.ok(!noteDue(h, '2026-06-01'));
  assert.ok(!noteDue({note:{text:'x', seen:'2026-07-01'}, added:'2026-01-01'}, '2026-07-05'));
  assert.ok(!noteDue({added:'2020-01-01'}, '2026-07-05'));
});

test('warns about one company or industry taking up too much, counting funds', () => {
  const rows = [{ticker:'AAPL', value:20, sector:'Technology'}, {ticker:'QQQ', value:40, etf:true}, {ticker:'JNJ', value:40, sector:'Health'}];
  const found = concentration(rows, {QQQ:[{name:'Apple Inc', weight:20}]}, [{ticker:'AAPL', name:'Apple Inc.'}, {ticker:'JNJ', name:'J&J'}]);
  assert.deepEqual(found.companies.map(x => [x.name, Math.round(x.share)]), [['J&J', 40], ['Apple Inc.', 28]]);
  assert.deepEqual(found.sectors, []);
  assert.deepEqual(concentration([{ticker:'QQQ', value:100, etf:true}], {}, []), {companies:[], sectors:[]});
});

test('one list by date for a stock', () => {
  const t = timeline({ticker:'A', next:'2027-01-09'}, [{tickers:['A'], time:'2026-12-20T10:00:00Z', title:'n'}, {tickers:['B'], time:'2026-12-22T00:00:00Z'}],
    [{date:'2026-12-27', form:'8-K'}], [{date:'2026-12-01', type:'bought'}], '2026-12-28');
  assert.deepEqual(t.map(x => [x.kind, x.date]), [['next', '2027-01-09'], ['filing', '2026-12-27'], ['news', '2026-12-20'], ['trade', '2026-12-01']]);
});

test('new results are reported once, in words', () => {
  const companies = [{ticker:'A', cik:'1'}, {ticker:'B', cik:'2'}];
  const old = {1:{end:'2026-06-30'}, 2:{end:'2026-09-30'}};
  const now = {1:{end:'2026-09-30', sales:[108, 100], profit:[-5, 10]}, 2:{end:'2026-09-30', sales:[1, 1]}};
  const fresh = freshResults(old, now, companies, {}, new Date('2026-12-28T08:00:00Z'));
  assert.deepEqual(Object.keys(fresh), ['A']);
  assert.deepEqual(freshResults(now, now, companies, fresh, new Date('2026-12-29T08:00:00Z')), fresh);
  assert.deepEqual(freshResults(now, now, companies, fresh, new Date('2027-01-05T08:00:00Z')), {});
  const sent = compose({tickers:['A'], words:[], sent:[], briefing:false, lang:'en'}, {results:fresh}, {}, new Date('2026-12-28T08:00:00Z'));
  assert.equal(sent.message.body, 'A results: sales up 8%, made a loss');
});
