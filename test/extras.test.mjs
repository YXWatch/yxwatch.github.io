import test from 'node:test';
import assert from 'node:assert/strict';
import {makeBackup, readBackup} from '../site/backup.js';
import {overlap} from '../site/overlap.js';
import {parseForm4, updateInsiders} from '../scripts/insiders.mjs';
import {parseNport} from '../scripts/etfs.mjs';

test('a backup round-trips, and junk is refused', () => {
  const holdings = [{ticker:'A', buy:1, shares:2, price:null}];
  assert.deepEqual(readBackup(makeBackup(holdings, ['NVDA'])), {holdings, follows:['NVDA'], sold:[]});
  assert.deepEqual(readBackup(JSON.stringify({app:'yxwatch', holdings:[...holdings, {ticker:'X'}], follows:[1, 'B']})), {holdings, follows:['B'], sold:[]});
  for (const bad of ['', '{}', '[1]', 'nope']) assert.equal(readBackup(bad), null, bad);
});

test('overlap is the weight two funds share', () => {
  const a = {all:[['US1', 10, 'One'], ['US2', 5, 'Two'], ['US3', 1, 'Three']]};
  const b = {all:[['US1', 4, 'One'], ['US2', 8, 'Two'], ['US9', 50, 'Nine']]};
  assert.deepEqual(overlap(a, b), {percent:9, count:2, shared:[{name:'Two', a:5, b:8}, {name:'One', a:10, b:4}]});
});

test('a fund report keeps every holding of note by its ISIN', () => {
  const line = (name, pct, isin) => `<invstOrSec><name>${name}</name><pctVal>${pct}</pctVal><identifiers><isin value="${isin}"/></identifiers><invCountry>US</invCountry></invstOrSec>`;
  const r = parseNport(`<repPdDate>2026-09-30</repPdDate>${line('A', 2, 'US1')}${line('B', 0.001, 'US2')}`, null);
  assert.deepEqual(r.all, [['US1', 2, 'A']]);
});

const trade = (code, shares, price) => `<nonDerivativeTransaction><transactionDate><value>2026-12-01</value></transactionDate><transactionCoding><transactionCode>${code}</transactionCode></transactionCoding><transactionAmounts><transactionShares><value>${shares}</value></transactionShares><transactionPricePerShare><value>${price}</value></transactionPricePerShare></transactionAmounts></nonDerivativeTransaction>`;
const form = `<aff10b5One>1</aff10b5One><rptOwnerName>Doe Jane</rptOwnerName><isOfficer>1</isOfficer><officerTitle>Chief Executive Officer</officerTitle>
${trade('S', 100, 10)}${trade('S', 100, 20)}${trade('A', 500, 0)}`;

test('keeps only market buys and sells from an insider report', () => {
  assert.deepEqual(parseForm4(form), [{date:'2026-12-01', owner:'Doe Jane', role:'Chief Executive Officer', type:'sold', shares:200, value:3000, planned:true}]);
  assert.deepEqual(parseForm4('<x/>'), []);
});

test('reads each insider report only once', async () => {
  const asked = [], state = {};
  const company = {ticker:'A', cik:'0000000001'};
  const recent = {form:['4', '8-K'], accessionNumber:['1-26-5', 'x'], filingDate:['2026-12-02', '2026-12-02'], primaryDocument:['xslF345X05/f.xml', 'a.htm']};
  const getText = async u => { asked.push(u); return form; };
  const args = {company, recent, state, getText, wait:async () => {}, budget:{left:10}, now:new Date('2026-12-27')};
  const items = await updateInsiders(args);
  assert.equal(items[0].shares, 200);
  assert.equal(items[0].url, 'https://www.sec.gov/Archives/edgar/data/1/1265/xslF345X05/f.xml');
  assert.deepEqual(asked, ['https://www.sec.gov/Archives/edgar/data/1/1265/f.xml']);
  assert.equal((await updateInsiders(args)).length, 1);
  assert.equal(asked.length, 1);
});

test('says nothing about insiders until their reports have been read', async () => {
  const recent = {form:['4'], accessionNumber:['1-26-5'], filingDate:['2026-12-02'], primaryDocument:['f.xml']};
  const args = {company:{ticker:'A', cik:'1'}, recent, state:{}, getText:async () => form, wait:async () => {}, budget:{left:0}, now:new Date('2026-12-27')};
  assert.equal(await updateInsiders(args), null);
});
