import test from 'node:test';
import assert from 'node:assert/strict';
import {indexCompare} from '../site/yours.js';
import {monthsEnding, updateBenchmark} from '../scripts/benchmark.mjs';

const bench = {asOf:'2026-03-31', months:{'2026-01':10, '2026-02':-50, '2026-03':20}};

test('a filing covers the three months up to its date', () => {
  assert.deepEqual(monthsEnding('2026-02-28'), ['2025-12', '2026-01', '2026-02']);
});

test('only quarters we do not have yet are downloaded', async () => {
  const recent = {form:['NPORT-P', '8-K', 'NPORT-P'], reportDate:['2026-06-30', '2026-06-30', '2026-03-31'], accessionNumber:['1-26-2', 'x', '1-26-1']};
  const asked = [];
  const out = await updateBenchmark({get:async () => ({filings:{recent}}), wait:async () => {}, previous:async () => bench,
    getText:async url => { asked.push(url); return '<repPdDate>2026-06-30</repPdDate><monthlyTotReturn classId="N/A" rtn1="1.5" rtn2="2" rtn3="-1"/>'; }});
  assert.equal(asked.length, 1);
  assert.match(asked[0], /884394\/1262\/primary_doc\.xml$/);
  assert.deepEqual([out.asOf, out.months['2026-04'], out.months['2026-06'], out.months['2026-01']], ['2026-06-30', 1.5, -1, 10]);
});

test('compares holdings with the same money in the index from the buy month', () => {
  const rows = [{shares:1, buy:100, value:150, date:'2026-01-10'}, {shares:1, buy:100, value:100, date:'2026-02-20'}];
  const c = indexCompare(rows, bench, {});
  assert.deepEqual([c.count, c.of], [2, 2]);
  assert.ok(Math.abs(c.yours - 25) < 1e-9);
  // First: 1.1 * 0.5 * 1.2 = 0.66. Second, bought late in February: March only, 1.2.
  assert.ok(Math.abs(c.index - ((66 + 120) / 200 - 1) * 100) < 1e-9);
});

test('leaves out what it cannot compare', () => {
  const rows = [{shares:1, buy:100, value:150}, {shares:1, buy:100, value:150, date:'2025-06-01'}, {shares:1, buy:100, value:150, date:'2026-05-01'},
    {shares:1, buy:100, value:null, date:'2026-01-01'}, {shares:1, buy:100, value:150, date:'2026-01-01', currency:'EUR'}];
  const c = indexCompare(rows, bench, {});
  assert.deepEqual([c.count, c.of], [0, 4]);
  assert.equal(indexCompare(rows.slice(4), bench, {'2026-01-01':{USD:1.2}}).count, 1);
});
