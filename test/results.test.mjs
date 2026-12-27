import test from 'node:test';
import assert from 'node:assert';
import {quarters, buildResults} from '../scripts/results.mjs';
import {describe} from '../site/results.js';
import {searchCompanies} from '../site/search.js';

test('quarters: last five plus the same ones a year earlier', () => {
  const q = quarters(new Date('2026-12-27T00:00:00Z'));
  assert.deepStrictEqual(q.recent, ['CY2026Q4','CY2026Q3','CY2026Q2','CY2026Q1','CY2025Q4']);
  assert.strictEqual(q.yearBefore('CY2026Q3'), 'CY2025Q3');
  assert.strictEqual(q.all.length, 9);
});

const row = (cik, val, end) => ({cik, val, end});
test('buildResults pairs the newest quarter with a year earlier, same tag', () => {
  const frames = {
    'Revenues/CY2026Q3': [row(1, 150, '2026-09-30')],
    'Revenues/CY2025Q3': [row(1, 100, '2025-09-30')],
    'RevenueFromContractWithCustomerExcludingAssessedTax/CY2026Q3': [row(1, 9, '2026-09-30'), row(2, 40, '2026-09-30')],
    'RevenueFromContractWithCustomerExcludingAssessedTax/CY2025Q3': [row(1, 3, '2025-09-30')],
    'NetIncomeLoss/CY2026Q3': [row(1, 20, '2026-09-30')],
    'NetIncomeLoss/CY2025Q3': [row(1, -5, '2025-09-30')],
    'NetIncomeLoss/CY2026Q2': [row(2, 7, '2026-06-30')],
    'NetIncomeLoss/CY2025Q2': [row(2, 8, '2025-06-30')],
  };
  const r = buildResults(frames, quarters(new Date('2026-12-27T00:00:00Z')), new Set([1, 2]));
  assert.deepStrictEqual(r['1'], {end:'2026-09-30', sales:[150, 100], profit:[20, -5]});
  assert.deepStrictEqual(r['2'], {end:'2026-06-30', profit:[7, 8]});
});

test('describe: plain words, no percentages against a loss', () => {
  assert.deepStrictEqual(describe({end:'2026-09-30', sales:[1.5e9, 1e9], profit:[2e7, -5e6]}),
    ['Sales $1.5B, up 50% on a year earlier', 'Profit $20M, after a loss of $5M a year earlier']);
  assert.deepStrictEqual(describe({sales:[90, 100], profit:[-3, -5]}),
    ['Sales $90, down 10% on a year earlier', 'Loss $3, against a loss of $5 a year earlier']);
  assert.deepStrictEqual(describe({profit:[-3, 8]}), ['Loss $3, after a profit of $8 a year earlier']);
  assert.deepStrictEqual(describe(undefined), []);
});

test('searchCompanies finds by name, ticker and well-known brand', () => {
  const list = [{ticker:'NVDA', name:'NVIDIA CORP'}, {ticker:'GOOGL', name:'Alphabet Inc.'}, {ticker:'MU', name:'MICRON TECHNOLOGY INC'}, {ticker:'MUSA', name:'Murphy USA Inc.'}];
  assert.strictEqual(searchCompanies(list, 'nvid')[0].ticker, 'NVDA');
  assert.strictEqual(searchCompanies(list, 'google')[0].ticker, 'GOOGL');
  assert.strictEqual(searchCompanies(list, 'mu')[0].ticker, 'MU');
  assert.deepStrictEqual(searchCompanies(list, '  '), []);
});
