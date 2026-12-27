import test from 'node:test';
import assert from 'node:assert/strict';
import {parseNumber,makeHolding,summarize} from '../site/portfolio.js';
import {getHoldings,saveHoldings} from '../site/store.js';

test('reads decimal comma or point and refuses unclear input', () => {
  assert.equal(parseNumber('12,50'), 12.5);
  assert.equal(parseNumber(' 0,125 '), 0.125);
  assert.equal(parseNumber('1000.5'), 1000.5);
  for (const bad of ['', 'abc', '-3', '0', '1,000', '1.000,50', '1e5']) assert.equal(parseNumber(bad), null, bad);
});

test('builds a holding from shares or from value today', () => {
  const base = {ticker:'AAPL', buy:100};
  assert.deepEqual(makeHolding({...base, mode:'shares', amount:2, price:null}), {ticker:'AAPL', buy:100, shares:2, price:null});
  assert.equal(makeHolding({...base, mode:'value', amount:300, price:150}).shares, 2);
  assert.equal(makeHolding({...base, mode:'value', amount:300, price:null}), null);
});

test('totals only count holdings that have a price', () => {
  const s = summarize([{ticker:'A', buy:100, shares:2, price:150}, {ticker:'B', buy:10, shares:1, price:null}]);
  assert.deepEqual([s.rows[0].value, s.rows[0].gain, s.rows[0].percent], [300, 100, 50]);
  assert.equal(s.rows[1].value, null);
  assert.deepEqual([s.value, s.cost, s.gain, s.percent, s.unpriced], [300, 200, 100, 50, 1]);
  assert.equal(summarize([]).percent, null);
});

test('holdings are saved, and bad stored data is ignored', () => {
  const m = new Map();
  globalThis.localStorage = {getItem:k=>m.get(k)??null, setItem:(k,v)=>m.set(k,v)};
  saveHoldings([{ticker:'A', buy:1, shares:2, price:null}]);
  assert.equal(getHoldings().length, 1);
  m.set('yx.holdings', JSON.stringify([{ticker:'A', buy:'x', shares:2}, null]));
  assert.deepEqual(getHoldings(), []);
});
