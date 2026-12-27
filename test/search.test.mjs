import test from 'node:test';
import assert from 'node:assert/strict';
import {searchAssets} from '../site/search.js';
import {summarize, periodChange} from '../site/portfolio.js';

const series = closes => ({values:closes.map((c, i) => ({datetime:`2026-12-${i}`, close:String(c)}))});

test('one search covers stocks, ETFs and crypto', () => {
  const companies = [{ticker:'VOO', name:'Vanguard S&P 500', etf:true}, {ticker:'BTDP', name:'Bitcoin Depot'}, {ticker:'T', name:'AT&T'}];
  const coins = [{id:'bitcoin', ticker:'BTC', name:'Bitcoin'}, {id:'t', ticker:'T', name:'Threshold'}];
  assert.deepEqual(searchAssets(companies, coins, 'bitcoin').map(a => [a.type, a.ticker]), [['crypto','BTC'], ['stock','BTDP']]);
  assert.deepEqual(searchAssets(companies, coins, 't').map(a => a.ticker).slice(0, 2), ['T', 'T']);
  assert.equal(searchAssets(companies, coins, 't')[0].type, 'stock');
  assert.equal(searchAssets(companies, coins, 'voo')[0].type, 'etf');
});

test('past periods cover only holdings with a price history', () => {
  const s = summarize([{kind:'crypto', id:'b', ticker:'B', buy:1, shares:2}, {ticker:'A', buy:100, shares:2, price:150}], {live:{b:{price:150, day:50}}});
  assert.deepEqual(periodChange(s.rows, 'day'), {gain:100, percent:50, count:1});
  assert.equal(periodChange(s.rows, 'year'), null);
});

test('tokens imitating a share are not offered', () => {
  const coins = [{id:'a', ticker:'NVDAX', name:'NVIDIA xStock'}, {id:'b', ticker:'NVDAB', name:'NVIDIA (bStocks Tokenized Stock)'}];
  assert.deepEqual(searchAssets([{ticker:'NVDA', name:'NVIDIA CORP'}], coins, 'nvidia').map(a => a.ticker), ['NVDA']);
});
