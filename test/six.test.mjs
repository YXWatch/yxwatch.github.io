import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRate} from '../scripts/lib.mjs';
import {summarize, addBuy, rateOf, allocation} from '../site/portfolio.js';
import {sector} from '../site/sectors.js';

test('reads every ECB rate', () => {
  const r = parseRate("<Cube time='2026-12-24'><Cube currency='USD' rate='1.2'/><Cube currency='GBP' rate='0.8'/></Cube>");
  assert.deepEqual(r, {date:'2026-12-24', usdPerEur:1.2, rates:{USD:1.2, GBP:0.8}});
});

test('converts any listed currency through the euro', () => {
  assert.equal(rateOf('USD', null), 1);
  assert.equal(rateOf('EUR', 1.2), 1.2);
  assert.ok(Math.abs(rateOf('GBP', 1.2, {GBP:0.8}) - 1.5) < 1e-9);
  assert.equal(rateOf('GBP', 1.2, {}), null);
  const s = summarize([{ticker:'A', currency:'GBP', buy:10, shares:2, price:20}], {fx:1.2, rates:{GBP:0.8}});
  assert.ok(Math.abs(s.value - 60) < 1e-9 && Math.abs(s.cost - 30) < 1e-9);
});

test('a later buy gives the average price', () => {
  assert.deepEqual(addBuy({ticker:'A', buy:100, shares:1}, 3, 200), {ticker:'A', buy:175, shares:4});
});

test('groups industry codes', () => {
  assert.deepEqual(['3571','2834','6022','6798','5961','7370','1311','',null].map(sector),
    ['Technology','Health','Finance','Real estate','Consumer','Technology','Energy',null,null]);
  const a = allocation([{ticker:'A', value:30, sector:'Technology'}, {ticker:'F', value:10, etf:true}, {ticker:'B', kind:'crypto', value:60}]);
  assert.deepEqual(a.sectors.map(x => [x.label, x.share]), [['Crypto',60],['Technology',30],['Funds',10]]);
});
