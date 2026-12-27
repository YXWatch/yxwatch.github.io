import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSeries, fetchQuotes} from '../site/quotes.js';
import {searchAssets} from '../site/search.js';
import {summarize, periodChange, makeHolding} from '../site/portfolio.js';

const series = closes => ({values:closes.map((c, i) => ({datetime:`2026-12-${i}`, close:String(c)}))});

test('day, week, month and year changes come from daily closes', () => {
  const closes = Array(253).fill(100);
  Object.assign(closes, {0:120, 1:100, 5:96, 21:80, 252:60});
  const q = parseSeries(series(closes));
  assert.deepEqual([q.price, q.day, q.week, q.month, q.year], [120, 20, 25, 50, 100]);
  assert.equal(parseSeries(series([10, 8])).year, null);
  assert.equal(parseSeries({status:'error'}), null);
});

test('asks for several tickers at once and reports a wrong key', async () => {
  let url;
  const ok = async u => { url = u; return {ok:true, json:async () => ({AAPL:series([2, 1]), 'BRK.B':{status:'error', code:404}})}; };
  const r = await fetchQuotes(['AAPL', 'BRK-B'], 'k y', ok);
  assert.match(url, /symbol=AAPL%2CBRK\.B.*apikey=k%20y/);
  assert.equal(r.AAPL.day, 100);
  assert.equal(r['BRK-B'], null);
  await assert.rejects(fetchQuotes(['A'], 'x', async () => ({ok:true, json:async () => ({status:'error', code:401})})), {message:'401'});
});

test('one search covers stocks, ETFs and crypto', () => {
  const companies = [{ticker:'VOO', name:'Vanguard S&P 500', etf:true}, {ticker:'BTDP', name:'Bitcoin Depot'}, {ticker:'T', name:'AT&T'}];
  const coins = [{id:'bitcoin', ticker:'BTC', name:'Bitcoin'}, {id:'t', ticker:'T', name:'Threshold'}];
  assert.deepEqual(searchAssets(companies, coins, 'bitcoin').map(a => [a.type, a.ticker]), [['crypto','BTC'], ['stock','BTDP']]);
  assert.deepEqual(searchAssets(companies, coins, 't').map(a => a.ticker).slice(0, 2), ['T', 'T']);
  assert.equal(searchAssets(companies, coins, 't')[0].type, 'stock');
  assert.equal(searchAssets(companies, coins, 'voo')[0].type, 'etf');
});

test('stocks are priced from quotes; own entries from the typed price', () => {
  const s = summarize([{ticker:'A', buy:100, shares:2, price:999}, {kind:'own', ticker:'S', country:'Germany', buy:10, shares:1, price:12}], {quotes:{A:{price:150, day:50, year:null}}});
  assert.deepEqual(s.rows.map(r => r.value), [300, 12]);
  assert.deepEqual(periodChange(s.rows, 'day'), {gain:100, percent:50, count:1});
  assert.equal(periodChange(s.rows, 'year'), null);
  assert.equal(makeHolding({ticker:'A', buy:10, mode:'shares', amount:1, price:null}).price, null);
});

test('tokens imitating a share are not offered', () => {
  const coins = [{id:'a', ticker:'NVDAX', name:'NVIDIA xStock'}, {id:'b', ticker:'NVDAB', name:'NVIDIA (bStocks Tokenized Stock)'}];
  assert.deepEqual(searchAssets([{ticker:'NVDA', name:'NVIDIA CORP'}], coins, 'nvidia').map(a => a.ticker), ['NVDA']);
});
