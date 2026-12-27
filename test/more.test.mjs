import test from 'node:test';
import assert from 'node:assert/strict';
import {nextReport} from '../scripts/earnings.mjs';
import {buildDividends, years} from '../scripts/dividends.mjs';
import {addPoint, complete, yearlyDividends} from '../site/history.js';

const now = new Date('2026-12-27T12:00:00Z');
const recent = dates => ({form:dates.map(() => '8-K'), items:dates.map(() => '2.02,9.01'), filingDate:dates});

test('estimates the next report from the same quarter a year earlier', () => {
  assert.equal(nextReport(recent(['2026-10-29','2026-07-30','2026-04-30','2026-01-29']), now), '2027-01-28');
  assert.equal(nextReport(recent(['2026-10-29']), now), '2027-01-28'); // three months after the latest
  assert.equal(nextReport(recent(['2025-10-29']), now), null); // stopped reporting
  assert.equal(nextReport({form:['8-K'], items:['5.02'], filingDate:['2026-12-01']}, now), null);
  assert.equal(nextReport(undefined, now), null);
});

test('takes the newest year of dividends', () => {
  assert.deepEqual(years(now), ['CY2025','CY2024']);
  const frames = {'CommonStockDividendsPerShareDeclared/CY2024':[{cik:1,val:1,end:'2024-12-31'},{cik:2,val:3,end:'2024-12-31'}],
    'CommonStockDividendsPerShareCashPaid/CY2025':[{cik:1,val:2,end:'2025-12-31'},{cik:9,val:5,end:'2025-12-31'}]};
  assert.deepEqual(buildDividends(frames, years(now), new Set([1,2])), {1:{dps:2,end:'2025-12-31'}, 2:{dps:3,end:'2024-12-31'}});
});

test('keeps one point a day and only complete totals', () => {
  const list = addPoint(addPoint([{d:'2026-12-26',v:1,c:1}], {d:'2026-12-27',v:2,c:1}), {d:'2026-12-27',v:3,c:1});
  assert.deepEqual(list.map(p => p.v), [1, 3]);
  const today = new Date(now).toLocaleDateString('sv-SE');
  assert.equal(complete({rows:[{quote:{at:now.getTime()}}], unpriced:0}, today), true);
  assert.equal(complete({rows:[{quote:{at:now.getTime() - 3 * 86400000}}], unpriced:0}, today), false);
  assert.equal(complete({rows:[{}], unpriced:1}, today), false);
  assert.equal(complete({rows:[], unpriced:0}, today), false);
});

test('adds up dividends for stocks only', () => {
  const rows = [{ticker:'A',shares:10},{ticker:'F',shares:5,etf:true},{ticker:'B',shares:2},{ticker:'A',shares:1,kind:'own'}];
  assert.deepEqual(yearlyDividends(rows, x => ({A:1.5,F:9})[x]), {total:15, count:1});
});
