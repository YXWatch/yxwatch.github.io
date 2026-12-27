import test from 'node:test';
import assert from 'node:assert/strict';
import {parseNport, latestFiling, updateEtfs} from '../scripts/etfs.mjs';
import {allocation, makeHolding} from '../site/portfolio.js';

const line = (name, pct, country) => `<invstOrSec><name>${name}</name><pctVal>${pct}</pctVal><invCountry>${country}</invCountry></invstOrSec>`;
const xml = `<genInfo><repPdDate>2026-09-30</repPdDate></genInfo>
<monthlyTotReturn classId="C1" rtn1="-0.5" rtn2="2.5" rtn3="1"/><monthlyTotReturn classId="C2" rtn1="9" rtn2="9" rtn3="N/A"/>
${line('Apple &amp; Co', '6', 'US')}${line('Alphabet', '2', 'US')}${line('Alphabet', '1.5', 'US')}${line('Samsung', '1', 'KR')}${line('Cash', '0.5', 'N/A')}`;

test('reads holdings, countries and returns from a fund report', () => {
  const r = parseNport(xml, 'C1');
  assert.equal(r.asOf, '2026-09-30');
  assert.deepEqual(r.holdings.slice(0, 2), [{name:'Apple & Co', weight:6, country:'United States'}, {name:'Alphabet', weight:3.5, country:'United States'}]);
  assert.deepEqual(r.countries, {'United States':9.5, 'South Korea':1, 'Unknown':0.5});
  assert.deepEqual(r.returns, [-0.5, 2.5, 1]);
  assert.equal(r.count, 4);
  assert.equal(parseNport('<html>', 'C1'), null);
});

const atom = '<entry><filing-href>https://www.sec.gov/Archives/edgar/data/1/000000000126000009/0000000001-26-000009-index.htm</filing-href></entry>';
test('finds the newest filing and reuses it until a newer one appears', async () => {
  assert.equal(latestFiling(atom), 'https://www.sec.gov/Archives/edgar/data/1/000000000126000009/primary_doc.xml');
  const asked = [], files = {};
  const getText = async u => { asked.push(u); return u.includes('browse-edgar') ? atom : xml; };
  const args = {list:[['VOO', 'Vanguard S&P 500']], mf:{data:[[1, 'S1', 'C1', 'VOO']]}, getText, save:async (f, d) => { files[f] = d; }, wait:async () => {}};
  await updateEtfs({...args, previous:async () => null});
  assert.equal(files['etfs.json'].items[0].ticker, 'VOO');
  assert.equal(files['etf/VOO.json'].holdings[0].name, 'Apple & Co');
  asked.length = 0;
  await updateEtfs({...args, previous:async f => files[f]});
  assert.equal(asked.filter(u => u.endsWith('primary_doc.xml')).length, 0);
});

test('money put in becomes shares; an ETF counts by its countries', () => {
  assert.equal(makeHolding({ticker:'A', buy:50, mode:'money', amount:200, price:null}).shares, 4);
  const a = allocation([{ticker:'VT', value:100, countries:{'United States':60, 'Japan':20}}, {ticker:'B', value:100, country:'Japan'}]);
  assert.deepEqual(a.countries.map(c => [c.label, c.share]), [['Japan',62.5], ['United States',37.5]]);
});
