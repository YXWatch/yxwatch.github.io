import test from 'node:test';
import assert from 'node:assert/strict';
import {makeHolding, summarize, allocation} from '../site/portfolio.js';
import {countryFromSec} from '../site/countries.js';
import {parseRate} from '../scripts/lib.mjs';
import {getHoldings, saveHoldings} from '../site/store.js';

test('euro holdings are converted, crypto uses the live price', () => {
  const s = summarize([
    {kind:'own', ticker:'SAP', name:'SAP', country:'Germany', currency:'EUR', buy:100, shares:2, price:110},
    {kind:'crypto', ticker:'BTC', id:'bitcoin', name:'Bitcoin', currency:'USD', buy:50, shares:2, price:null},
  ], {fx:1.5, live:{bitcoin:{price:100}}});
  assert.deepEqual([s.rows[0].value, s.rows[0].gain, s.rows[1].value], [330, 30, 200]);
  assert.deepEqual([s.value, s.cost], [530, 400]);
});

test('without a rate or live price a holding is left out, not guessed', () => {
  const s = summarize([{ticker:'A', currency:'EUR', buy:1, shares:1, price:2}, {kind:'crypto', ticker:'BTC', id:'bitcoin', buy:1, shares:1, price:null}]);
  assert.equal(s.unpriced, 2);
  assert.equal(s.percent, null);
});

test('a euro crypto holding entered as money gets the right amount', () => {
  const h = makeHolding({ticker:'BTC', kind:'crypto', id:'bitcoin', name:'Bitcoin', currency:'EUR', buy:10, mode:'money', amount:20, price:100});
  assert.equal(h.shares, 2);
  assert.equal(h.price, null);
});

test('allocation by holding and by country', () => {
  const a = allocation([
    {ticker:'A', value:300, country:'United States'}, {ticker:'A', value:100, country:'United States'},
    {ticker:'B', value:500, country:'Germany'}, {ticker:'BTC', kind:'crypto', value:100}, {ticker:'C', value:null}]);
  assert.deepEqual(a.holdings.map(x => [x.label, x.share]), [['B',50], ['A',40], ['BTC',10]]);
  assert.deepEqual(a.countries.map(x => [x.label, x.share]), [['Germany',50], ['United States',40], ['Crypto',10]]);
});

test('countries from SEC addresses and the ECB rate', () => {
  assert.equal(countryFromSec({stateOrCountry:'CA', stateOrCountryDescription:'CA'}), 'United States');
  assert.equal(countryFromSec({stateOrCountry:'A6', stateOrCountryDescription:'Ontario, Canada'}), 'Canada');
  assert.equal(countryFromSec({stateOrCountry:'2M', stateOrCountryDescription:'Germany'}), 'Germany');
  assert.equal(countryFromSec(undefined), null);
  assert.equal(countryFromSec({stateOrCountry:'', stateOrCountryDescription:'', country:'Japan'}), 'Japan');
  assert.deepEqual(parseRate("<Cube time='2026-12-24'><Cube currency='USD' rate='1.0850'/></Cube>"), {usdPerEur:1.085, date:'2026-12-24', rates:{USD:1.085}});
  assert.equal(parseRate('<html>'), null);
});

test('crypto and typed-in holdings survive saving', () => {
  const m = new Map();
  globalThis.localStorage = {getItem:k=>m.get(k)??null, setItem:(k,v)=>m.set(k,v)};
  saveHoldings([{kind:'crypto', ticker:'BTC', id:'bitcoin', name:'Bitcoin', currency:'EUR', buy:1, shares:1, price:null},
    {kind:'crypto', ticker:'X', buy:1, shares:1, price:null}]);
  assert.deepEqual(getHoldings().map(h => h.ticker), ['BTC']);
});
