import test from 'node:test';
import assert from 'node:assert/strict';
import {readCsv, amount} from '../site/csv.js';
import {health, screen, clusters, busyIndustries, lookThrough, similar} from '../site/insight.js';

const companies = [{ticker:'NVDA', name:'NVIDIA CORP', cik:'1', sector:'Technology', sic:'3674'}, {ticker:'AAPL', name:'Apple Inc.', cik:'2', sector:'Technology', sic:'3571'}];

test('reads a German broker export and refuses what it cannot be sure of', () => {
  const r = readCsv('Name;Anzahl;Kurs;Typ\nNVIDIA;2,5;1.234,50;Kauf\nApple Inc.;1;100,00;Verkauf\nApple;1.000;10,00;Kauf', companies);
  assert.deepEqual(r.rows, [{ticker:'NVDA', shares:2.5, buy:1234.5, currency:'EUR'}]);
  assert.equal(r.skipped.length, 2);
  assert.equal(readCsv('a,b\n1,2', companies), null);
  assert.deepEqual(readCsv('Symbol,Quantity,Price,Currency\nAAPL,"1,000",$5.5,USD', companies).skipped, ['AAPL']);
  assert.equal(amount('10.5', ','), 10.5);
});

test('health, screening and similar companies', () => {
  assert.deepEqual(health([{sales:5}, {sales:4, profit:-1}]).map(x => x[1]), [false, false]);
  const figures = {1:{sales:[20, 10], profit:[1, 1]}, 2:{sales:[9, 10], profit:[-1, 1]}};
  assert.deepEqual(screen(companies, figures, {}, {profit:true}).map(c => c.ticker), ['NVDA']);
  assert.deepEqual(screen(companies, figures, {}, {sort:'growth'}).map(c => c.ticker), ['NVDA', 'AAPL']);
  assert.deepEqual(similar([...companies, {ticker:'AMD', sic:'3674'}], companies[0]).map(c => c.ticker), ['AMD']);
});

test('insider clusters need two different people', () => {
  const buy = owner => ({type:'bought', owner, value:10, date:'2026-12-01'});
  assert.deepEqual(clusters({A:{items:[buy('x'), buy('y')]}, B:{items:[buy('x'), buy('x')]}}, new Date('2026-12-28')).map(c => c.ticker), ['A']);
});

test('industries in the news and what you own through funds', () => {
  assert.deepEqual(busyIndustries([{tickers:['NVDA', 'AAPL']}], companies).map(x => [x.label, x.n]), [['Technology', 1]]);
  const own = lookThrough([{ticker:'NVDA', value:100}, {ticker:'VOO', value:200}], {VOO:[{name:'NVIDIA Corp', weight:10}]}, companies);
  assert.deepEqual(own, [{name:'NVIDIA CORP', value:120, via:['direct', 'VOO']}]);
});
