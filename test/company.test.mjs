import test from 'node:test';
import assert from 'node:assert/strict';
import {warnings, buildYears, framesFor} from '../scripts/company.mjs';
import {parseInfoTable, changes, parseRegistrations} from '../scripts/funds.mjs';
import {parseFilings} from '../scripts/lib.mjs';
import {eventLabels} from '../site/events.js';

const now = new Date('2026-12-28T00:00:00Z');

test('warnings come from late notices and serious 8-K items in the past year', () => {
  const recent = {form:['8-K','NT 10-Q','8-K','8-K'], filingDate:['2026-12-01','2026-11-01','2026-10-01','2025-01-01'], items:['5.02,9.01','','4.02','1.03']};
  assert.deepEqual(warnings(recent, now), [['late','2026-11-01'], ['4.02','2026-10-01']]);
});

test('8-K items become plain words, the important one first', () => {
  assert.deepEqual(eventLabels('9.01,8.01,5.02'), ['Leadership or board change', 'Other news']);
  const f = parseFilings({cik:'1', filings:{recent:{form:['8-K'], accessionNumber:['1-1'], filingDate:['2026-12-01'], primaryDocument:['a'], items:['2.02']}}});
  assert.equal(f[0].items, '2.02');
});

test('five years of figures, with cash taken at the year end', () => {
  const frames = {'Revenues/USD/CY2025':[{cik:1, val:100, end:'2025-09-27'}], 'NetIncomeLoss/USD/CY2025':[{cik:1, val:10, end:'2025-09-27'}, {cik:2, val:5, end:'2025-12-31'}],
    'CashAndCashEquivalentsAtCarryingValue/USD/CY2025Q3I':[{cik:1, val:7, end:'2025-09-27'}], 'CashAndCashEquivalentsAtCarryingValue/USD/CY2025Q4I':[{cik:1, val:99, end:'2025-12-27'}]};
  assert.deepEqual(buildYears(frames, now, new Set([1])), {1:[{year:2025, end:'2025-09-27', sales:100, profit:10, cash:7}]});
  assert.ok(framesFor(now).includes('LongTermDebt/USD/CY2021Q1I'));
});

test('a fund’s two reports show what changed', () => {
  const row = (cusip, name, value, shares, extra = '') => `<ns1:infoTable><ns1:nameOfIssuer>${name}</ns1:nameOfIssuer><ns1:cusip>${cusip}</ns1:cusip><ns1:value>${value}</ns1:value><ns1:shrsOrPrnAmt><ns1:sshPrnamt>${shares}</ns1:sshPrnamt></ns1:shrsOrPrnAmt>${extra}</ns1:infoTable>`;
  const current = parseInfoTable(row('A', 'APPLE &amp; CO', 60, 6) + row('A', 'APPLE &amp; CO', 15, 2) + row('B', 'BEE', 25, 1) + row('C', 'OPT', 5, 1, '<ns1:putCall>Put</ns1:putCall>'));
  const c = changes(current, parseInfoTable(row('A', 'APPLE &amp; CO', 100, 10) + row('D', 'GONE', 1, 1)));
  assert.deepEqual(c.holdings.map(h => [h.name, h.weight, h.change]), [['APPLE & CO', 75, 'less'], ['BEE', 25, 'new']]);
  assert.deepEqual(c.sold, ['GONE']);
});

test('only registrations by companies without a ticker are listed', () => {
  const entry = (name, cik) => `<entry><title>S-1 - ${name} (${cik}) (Filer)</title><link rel="alternate" href="https://www.sec.gov/x/${cik}"/><updated>2026-12-23T10:00:00-05:00</updated></entry>`;
  assert.deepEqual(parseRegistrations(entry('NewCo', '0000000009') + entry('Apple', '0000000001'), new Set(['0000000001'])).map(x => x.name), ['NewCo']);
});
