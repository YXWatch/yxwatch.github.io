import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchQuotes, getKey, setKey, getQuotes, saveQuotes} from '../site/quotes.js';
import {summarize, periodChange} from '../site/portfolio.js';

const reply = body => ({ok:true, status:200, json:async () => body});

test('asks Finnhub per stock and leaves unknown symbols out', async () => {
  const asked = [];
  const r = await fetchQuotes(['BRK-B', 'NOPE'], 'k 1', async u => { asked.push(u); return reply(u.includes('BRK.B') ? {c:400, dp:1.5} : {c:0, dp:null}); }, 1000);
  assert.deepEqual(r, {quotes:{'BRK-B':{price:400, day:1.5, at:1000}, NOPE:{price:null, day:null, at:1000}}, error:null});
  assert.equal(asked[0], 'https://finnhub.io/api/v1/quote?symbol=BRK.B&token=k%201');
});

test('says why prices stopped', async () => {
  for (const [status, error] of [[401, 'key'], [429, 'limit'], [500, 'network']])
    assert.equal((await fetchQuotes(['A', 'B'], 'k', async () => ({ok:false, status}))).error, error);
  assert.equal((await fetchQuotes(['A'], 'k', async () => { throw new Error('offline'); })).error, 'network');
});

test('removing the key also deletes the saved prices', () => {
  const m = new Map();
  globalThis.localStorage = {getItem:k => m.get(k) ?? null, setItem:(k, v) => m.set(k, v), removeItem:k => m.delete(k)};
  setKey('  abc ');
  saveQuotes({A:{price:1, day:0, at:1}});
  assert.equal(getKey(), 'abc');
  assert.equal(getQuotes().A.price, 1);
  setKey('');
  assert.deepEqual([getKey(), getQuotes(), m.size], ['', {}, 0]);
});

test('a fetched price replaces the typed one, and crypto is untouched', () => {
  const s = summarize([{ticker:'A', buy:100, shares:2, price:1, currency:'EUR'}, {ticker:'B', buy:10, shares:1, price:12}],
    {fx:2, quotes:{A:{price:300, day:50}, B:{price:null}}});
  assert.deepEqual(s.rows.map(r => r.value), [600, 12]);
  assert.deepEqual(periodChange(s.rows, 'day'), {gain:200, percent:50, count:1});
});
