import test from 'node:test';
import assert from 'node:assert/strict';
import {icsFile, stockEvents} from '../site/ics.js';
import {yearly} from '../site/yours.js';
import {isMarketNewsDe, cleanTitleDe} from '../scripts/lib.mjs';

test('calendar file: all-day entries, escaped text, short lines', () => {
  const text = icsFile([{date:'2027-12-31', title:'A, B; C', id:'x'}], new Date('2026-12-28T10:00:00Z'));
  assert.match(text, /^BEGIN:VCALENDAR\r\n/);
  assert.match(text, /DTSTART;VALUE=DATE:20271231\r\nDTEND;VALUE=DATE:20280101/);
  assert.match(text, /SUMMARY:A\\, B\\; C/);
  assert.match(text, /UID:x-20271231@yxwatch/);
  assert.match(text, /DTSTAMP:20261228T100000Z/);
  const long = icsFile([{date:'2027-01-01', title:'ü'.repeat(100), id:'l'}]);
  assert.ok(long.split('\r\n').every(l => new TextEncoder().encode(l).length <= 75));
});

test('calendar entries: own reports and Fed days from today on', () => {
  const list = stockEvents([{ticker:'AAPL', next:'2027-01-30'}, {ticker:'OLD', next:'2026-01-01'}, {ticker:'NONE'}],
    [{date:'2027-01-27', what:'US central bank rate decision'}, {date:'2027-01-13', what:'US inflation figures'}], '2026-12-28', x => x);
  assert.deepEqual(list.map(e => [e.date, e.id]), [['2027-01-27', 'fed'], ['2027-01-30', 'report-AAPL']]);
});

test('yearly rate only for money held at least a year on average', () => {
  const h = {buy:10, shares:2, percent:21, date:'2024-12-28'};
  assert.ok(Math.abs(yearly(h, '2026-12-28') - 10) < 0.05);
  assert.equal(yearly({...h, date:'2026-06-01'}, '2026-12-28'), null);
  assert.equal(yearly({...h, date:undefined}, '2026-12-28'), null);
  assert.equal(yearly({...h, percent:null}, '2026-12-28'), null);
  // Mostly bought recently: not a year yet.
  assert.equal(yearly({...h, lots:[{date:'2024-12-28', cost:1}, {date:'2026-12-01', cost:19}]}, '2026-12-28'), null);
  assert.equal(yearly({...h, lots:[{date:'2024-12-28', cost:1}, {cost:1}]}, '2026-12-28'), null);
});

test('German headlines: market news kept, tips dropped, numbers joined', () => {
  const ok = title => isMarketNewsDe({title, tickers:[]});
  assert.ok(ok('DAX schließt im Plus: Anleger warten auf die Fed'));
  assert.ok(!ok('Wetter: Schnee in Bayern'));
  assert.ok(!ok('Aktie jetzt kaufen? Das sagen Experten'));
  assert.ok(!ok('Wer vor 5 Jahren in diese Aktie investiert hat'));
  assert.ok(!ok('Apple-Aktie: So viel hätte ein Investment eingebracht'));
  assert.equal(cleanTitleDe('DAX legt 1 , 5 % zu'), 'DAX legt 1,5% zu');
});

test('backup reminder: never saved or a month old, unless put off', async () => {
  const {backupDue} = await import('../site/yours.js');
  assert.ok(backupDue(null, null, '2026-12-30'));
  assert.ok(!backupDue('2026-12-10', null, '2026-12-30'));
  assert.ok(backupDue('2026-11-30', null, '2026-12-30'));
  assert.ok(!backupDue(null, '2026-12-20', '2026-12-30'));
  assert.ok(backupDue(null, '2026-12-16', '2026-12-30'));
});

test('cash counts in the total but not in the percentage gain', async () => {
  const {summarize, allocation} = await import('../site/portfolio.js');
  const {concentration, indexCompare} = await import('../site/yours.js');
  const {isHolding} = await import('../site/store.js');
  const cash = {kind:'cash', ticker:'Cash', currency:'EUR', buy:1, shares:1000, price:1};
  assert.ok(isHolding(cash));
  const s = summarize([{ticker:'A', buy:100, shares:1, price:150}, cash], {fx:2});
  assert.equal(s.value, 2150);
  assert.equal(s.gain, 50);
  assert.equal(s.percent, 50);
  assert.equal(summarize([cash], {fx:2}).percent, null);
  assert.deepEqual(allocation(s.rows).sectors[0].label, 'Cash');
  assert.deepEqual(allocation(s.rows).countries[0].label, 'Cash');
  const c = concentration(s.rows, {}, []);
  assert.ok(![...c.companies.map(x => x.name), ...c.sectors.map(x => x.label)].includes('Cash'));
});
