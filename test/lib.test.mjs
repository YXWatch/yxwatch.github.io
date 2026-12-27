import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTickers,parseFilings,parseArticles,tagTickers,cleanTitle,isMarketNews} from '../scripts/lib.mjs';

const tickers = {0:{cik_str:320193,ticker:'AAPL',title:'Apple Inc.'},1:{cik_str:27419,ticker:'TGT',title:'TARGET CORP'},
  2:{cik_str:39911,ticker:'GAP',title:'GAP INC'},3:{cik_str:789019,ticker:'MSFT',title:'MICROSOFT CORP'},
  4:{cik_str:1652044,ticker:'GOOGL',title:'Alphabet Inc.'},5:{cik_str:1652044,ticker:'GOOG',title:'Alphabet Inc.'}};

test('parseTickers pads CIK and keeps order', () => {
  const c = parseTickers(tickers);
  assert.deepEqual(c[0], {ticker:'AAPL',cik:'0000320193',name:'Apple Inc.'});
  assert.equal(c.length, 6);
});

test('parseFilings keeps relevant forms and builds EDGAR links', () => {
  const json = {cik:'320193', filings:{recent:{
    accessionNumber:['0000320193-26-000001','0000320193-26-000002','0000320193-26-000003'],
    filingDate:['2026-12-01','2026-11-30','2026-11-01'], form:['8-K','4','10-K'], primaryDocument:['a.htm','b.xml','']}}};
  const f = parseFilings(json);
  assert.deepEqual(f.map(x=>x.form), ['8-K','10-K']);
  assert.equal(f[0].url, 'https://www.sec.gov/Archives/edgar/data/320193/000032019326000001/a.htm');
  assert.equal(f[1].url, 'https://www.sec.gov/Archives/edgar/data/320193/000032019326000003/');
  assert.equal(f[0].label, 'Company event');
});

test('parseArticles drops unsafe links and duplicates, newest first', () => {
  const a = parseArticles({articles:[
    {url:'https://a.com/1',title:'Old',domain:'a.com',seendate:'20261226T100000Z'},
    {url:'javascript:alert(1)',title:'Bad',domain:'x',seendate:'20261227T100000Z'},
    {url:'https://b.com/2',title:'New',domain:'b.com',seendate:'20261227T101500Z'},
    {url:'https://c.com/3',title:'new ',domain:'c.com',seendate:'20261227T090000Z'}]});
  assert.deepEqual(a.map(x=>x.title), ['New','Old']);
  assert.equal(a[0].time, '2026-12-27T10:15:00Z');
  assert.deepEqual(parseArticles(null), []);
});

test('tagTickers matches company names but not common words', () => {
  const c = parseTickers(tickers);
  assert.deepEqual(tagTickers('Apple and Microsoft shares rise', c), ['AAPL','MSFT']);
  assert.deepEqual(tagTickers('Alphabet unveils chip', c), ['GOOGL']);
  assert.deepEqual(tagTickers('Fed misses target as gap widens', c), []);
  assert.deepEqual(tagTickers('Target Corp raises outlook', c), ['TGT']);
  assert.deepEqual(tagTickers('Pineapple prices jump', c), []);
});

test('cleans headline spacing and keeps only market headlines', () => {
  assert.equal(cleanTitle('Bayer $7 . 25B deal : 100 % done , says report'), 'Bayer $7.25B deal: 100% done, says report');
  assert.equal(isMarketNews({title:'Wall Street closes higher', tickers:[]}), true);
  assert.equal(isMarketNews({title:'Anything about a tracked company', tickers:['AAPL']}), true);
  assert.equal(isMarketNews({title:'Can siblings claim a share of family jewellery?', tickers:[]}), false);
  assert.equal(isMarketNews({title:'CLSA - 2026 - 1798307120 - PSIRT.COM', tickers:[]}), false);
});

test('joins split thousands and brackets', () => {
  assert.equal(cleanTitle('Turned $1, 000 into $4, 000 ( AI )'), 'Turned $1,000 into $4,000 (AI)');
  assert.equal(cleanTitle('In 2026, 100 stocks rose'), 'In 2026, 100 stocks rose');
  assert.equal(cleanTitle('Here How Much by Year - End 2027'), "Here's How Much by Year-End 2027");
  assert.equal(cleanTitle('Nvidia \' s year - over - year growth - Reuters'), "Nvidia's year-over-year growth - Reuters");
});

test('drops stock-tip and opinion pieces, keeps events', () => {
  const news = title => isMarketNews({title, tickers:['NVDA']});
  for (const t of ['3 Top Stocks to Buy in 2027 and Hold for Decades','Should You Buy Nvidia Stock Right Now?','Prediction: These 3 Stocks Will Beat the S&P 500 in 2027','5 Dividend Stocks to Hold for the Next 5 Years','If You Buy Nvidia Today, Here What It Needs to Do','Owning the Stock Turned $1,000 Into More Than $4,000','1 AI Stock That Could Be Worth More Than Nvidia','Why Nebius Stock Is Likely to Struggle in 2027','100% of Wall Street Analysts Agree: This AI Stock Is a Buy','Here What Long-Term Investors Should Do Next'])
    assert.equal(news(t), false, t);
  for (const t of ['Why FuelCell Energy Stock Slid 12.9% This Week','Mastercard Just Raised Its Quarterly Dividend to $1','Investors seek rate signals as volatile year draws to close','Nvidia agrees to buy chip startup','Best Buy shares fall after earnings'])
    assert.equal(news(t), true, t);
});
