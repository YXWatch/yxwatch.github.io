import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {run} from '../scripts/update.mjs';

const ok = body => ({ok:true,status:200,json:async()=>body,text:async()=>"<Cube time='2026-12-24'><Cube currency='USD' rate='1.0850'/></Cube>"});
const bad = {ok:false,status:429,json:async()=>({})};
const companies = {0:{cik_str:1,ticker:'AAPL',title:'Apple Inc.'}};
const filings = {cik:'1',filings:{recent:{accessionNumber:['1-26-1'],filingDate:['2026-12-01'],form:['8-K'],primaryDocument:['a.htm']}}};
const news = {articles:[{url:'https://a.com/1',title:'Apple rises',domain:'a.com',seendate:'20261227T100000Z'}]};
const read = async (d,f) => JSON.parse(await readFile(path.join(d,f),'utf8'));
const dir = () => mkdtemp(path.join(tmpdir(),'yx-'));
const base = {contact:'test@example.com',wait:async()=>{}};

test('writes companies, tagged news and filings', async () => {
  const outDir = await dir();
  const fetchImpl = async u => u.includes('company_tickers') ? ok(companies) : u.includes('gdelt') ? ok(news) : ok(filings);
  const r = await run({...base,fetchImpl,outDir,now:new Date('2026-12-27T12:00:00Z')});
  assert.deepEqual(r, {news:1,filings:1,insiders:0,etfs:0,results:0, years:0, funds:0, registrations:0,failed:[]});
  assert.deepEqual((await read(outDir,'news.json')).items[0].tickers, ['AAPL']);
  assert.equal((await read(outDir,'filings/AAPL.json')).items[0].form, '8-K');
  assert.equal((await read(outDir,'companies.json'))[0].hasFilings, true);
});

test('keeps previously published data when sources fail', async () => {
  const outDir = await dir();
  const previous = {updated:'x',items:[{title:'Stocks kept',url:'https://k.com',source:'k',time:'2026-12-26T00:00:00Z',tickers:[]}]};
  const fetchImpl = async u => u.startsWith('https://site.test/') ? (u.endsWith('news.json') ? ok(previous) : ok({items:[{form:'10-K'}]}))
    : u.includes('company_tickers') ? ok(companies) : bad;
  const r = await run({...base,fetchImpl,outDir,previousBase:'https://site.test/data',now:new Date('2026-12-27T12:00:00Z')});
  assert.equal((await read(outDir,'news.json')).items[0].title, 'Stocks kept');
  assert.equal((await read(outDir,'filings/AAPL.json')).items[0].form, '10-K');
  assert.ok(r.failed.length >= 2);
});

test('refuses to publish without a contact or a company list', async () => {
  await assert.rejects(run({...base,contact:'',fetchImpl:async()=>bad,outDir:await dir()}), /SEC_CONTACT/);
  await assert.rejects(run({...base,fetchImpl:async()=>bad,outDir:await dir()}), /company list/);
});

test('retries a rate-limited news search', async () => {
  let calls = 0;
  const fetchImpl = async u => u.includes('company_tickers') ? ok(companies) : u.includes('gdelt') ? (++calls < 3 ? bad : ok(news)) : ok(filings);
  const r = await run({...base,fetchImpl,outDir:await dir(),now:new Date('2026-12-27T12:00:00Z')});
  assert.equal(calls, 4); // two refused, then English and German
  assert.deepEqual(r, {news:1,filings:1,insiders:0,etfs:0,results:0, years:0, funds:0, registrations:0,failed:[]});
});

test('adds new headlines to recent ones and drops old ones', async () => {
  const outDir = await dir();
  const item = (title,time) => ({title,url:'https://k.com',source:'k',time,tickers:[]});
  const previous = {items:[item('Stocks yesterday','2026-12-26T10:00:00Z'),item('Stocks last week','2026-12-20T10:00:00Z'),item('apple rises','2026-12-27T09:00:00Z')]};
  const fetchImpl = async u => u.startsWith('https://site.test/') ? (u.endsWith('news.json') ? ok(previous) : bad)
    : u.includes('company_tickers') ? ok(companies) : u.includes('gdelt') ? ok(news) : ok(filings);
  await run({...base,fetchImpl,outDir,previousBase:'https://site.test/data',now:new Date('2026-12-27T12:00:00Z')});
  assert.deepEqual((await read(outDir,'news.json')).items.map(x=>x.title), ['Apple rises','Stocks yesterday']);
});

test('writes a feed of recent filings across companies', async () => {
  const outDir = await dir();
  const fetchImpl = async u => u.includes('company_tickers') ? ok(companies) : u.includes('gdelt') ? ok(news) : ok(filings);
  await run({...base,fetchImpl,outDir,now:new Date('2026-12-05T12:00:00Z')});
  assert.deepEqual((await read(outDir,'latest.json')).items.map(x=>[x.ticker,x.form]), [['AAPL','8-K']]);
  await run({...base,fetchImpl,outDir,now:new Date('2027-03-01T12:00:00Z')});
  assert.deepEqual((await read(outDir,'latest.json')).items, []);
});

test('writes company results and keeps earlier ones when SEC frames fail', async () => {
  const outDir = await dir();
  const frame = url => ok({data:[{cik:1, val:url.includes('CY2026') ? 120 : 100, end:url.includes('CY2026') ? '2026-09-30' : '2025-09-30'}]});
  const fetchImpl = async u => u.includes('company_tickers') ? ok(companies) : u.includes('/frames/') ? (u.includes('Q3') ? frame(u) : bad) : u.includes('gdelt') ? ok(news) : ok(filings);
  await run({...base,fetchImpl,outDir,now:new Date('2026-12-27T12:00:00Z')});
  const saved = await read(outDir,'results.json');
  assert.deepEqual(saved['1'], {end:'2026-09-30', sales:[120,100], profit:[120,100]});
  const down = async u => u.startsWith('https://site.test/') ? (u.endsWith('results.json') ? ok(saved) : bad) : u.includes('company_tickers') ? ok(companies) : bad;
  await run({...base,fetchImpl:down,outDir,previousBase:'https://site.test/data',now:new Date('2026-12-27T12:00:00Z')});
  assert.deepEqual(await read(outDir,'results.json'), saved);
});

test('writes German headlines to their own file', async () => {
  const outDir = await dir();
  const german = {articles:[{url:'https://b.de/1', title:'DAX steigt deutlich', domain:'b.de', seendate:'20261227T100000Z'}]};
  const fetchImpl = async u => u.includes('company_tickers') ? ok(companies) : u.includes('sourcelang%3Agerman') ? ok(german) : u.includes('gdelt') ? ok(news) : ok(filings);
  await run({...base, fetchImpl, outDir, now:new Date('2026-12-27T12:00:00Z')});
  assert.equal((await read(outDir,'news-de.json')).items[0].title, 'DAX steigt deutlich');
  assert.equal((await read(outDir,'news.json')).items[0].title, 'Apple rises');
});

test('a refused news search does not claim the headlines are new', async () => {
  const outDir = await dir();
  const old = {updated:'2026-12-27T01:00:00.000Z', items:[{url:'https://a.com/o', title:'Apple old', source:'a.com', time:'2026-12-27T01:00:00Z'}]};
  const fetchImpl = async u => u.includes('company_tickers') ? ok(companies) : u.includes('gdelt') ? {ok:false, status:429} : u.endsWith('news.json') ? ok(old) : ok(filings);
  await run({...base, fetchImpl, outDir, now:new Date('2026-12-27T12:00:00Z'), previousBase:'https://site.test'});
  assert.equal((await read(outDir,'news.json')).updated, old.updated);
});
