import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DE, t} from '../site/i18n.js';

test('every text in the site has a German version', async () => {
  const missing = [];
  for (const file of ['app.js', 'results.js', 'discover.js', 'tools.js', 'notify.js', 'yours-ui.js'])
    for (const m of (await readFile(new URL(`../site/${file}`, import.meta.url), 'utf8')).matchAll(/\bt\((?:[\w.]+ (?:===|>) \d+ \? |[\w.]+ \? )?'((?:[^'\\]|\\.)*)'/g))
      if (!(m[1] in DE)) missing.push(m[1]);
  const html = await readFile(new URL('../site/index.html', import.meta.url), 'utf8');
  for (const m of html.matchAll(/data-i18n>([^<]+)</g)) if (!(m[1] in DE)) missing.push(m[1]);
  assert.deepEqual(missing, []);
});

test('German entries keep the same placeholders, and English is left as written', () => {
  const holes = s => (s.match(/\{\w+\}/g) ?? []).sort().join();
  assert.deepEqual(Object.entries(DE).filter(([en, de]) => holes(en) !== holes(de)), []);
  assert.equal(t('Now {price}', {price:'$1'}), 'Now $1');
});

test('texts picked from lists have German versions too', async () => {
  const {ITEMS, WARNINGS} = await import('../site/events.js');
  const {TERMS, CALENDAR, health} = await import('../site/insight.js');
  const checks = health([{sales:1}, {sales:2, profit:1, cashflow:1, cash:2, debt:1}]).map(x => x[0]);
  const used = [...Object.values(ITEMS), ...Object.values(WARNINGS), ...TERMS.flat(), ...CALENDAR.map(e => e.what), ...checks,
    'All', 'News', 'Filings', 'Insiders', 'From share prices', 'From exchange rates', 'Together',
    'sales up {n}%', 'sales down {n}%', 'profit up {n}%', 'profit down {n}%', 'made a loss', 'back in profit', '{ticker} results: {what}', 'Overview', 'Holdings', 'Tools'];
  assert.deepEqual(used.filter(x => !(x in DE)), []);
});
