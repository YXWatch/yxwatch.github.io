import {mkdir,writeFile, readFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseTickers,parseFilings,parseArticles,tagTickers,cleanTitle,isMarketNews, isMarketNewsDe, cleanTitleDe,parseRate,parseHistory} from './lib.mjs';
import {countryFromSec} from '../site/countries.js';
import {updateEtfs} from './etfs.mjs';
import {updateBenchmark} from './benchmark.mjs';
import {updateInsiders} from './insiders.mjs';
import {nextReport} from './earnings.mjs';
import {warnings, framesFor, buildYears} from './company.mjs';
import {updateFunds, parseRegistrations} from './funds.mjs';
import {sector} from '../site/sectors.js';
import {DIVIDENDS,years,buildDividends} from './dividends.mjs';
import {SALES,PROFIT,quarters,buildResults,freshResults} from './results.mjs';
import {SPLIT_TAG, splitPeriods, buildSplits, mergeSplits} from './splits.mjs';

// One combined search: GDELT often refuses repeated requests from shared servers.
const QUERY = '("stock market" OR "Wall Street" OR "stock price" OR "quarterly earnings" OR "shares rose" OR "shares fell")';
const RETRY_WAITS = [10000, 30000, 60000, 120000];
const KEEP_MS = 3 * 24 * 60 * 60 * 1000;
// Widely held names that the size cut would leave out.
const EXTRA = ['TSM','ASML','BABA','NVO','SAP','TM','SONY','SHOP','ARM','PDD','SPOT','RIVN','SOFI','GME','AMC','HOOD','PLTR','RDDT','SNAP','U'];
const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function run({fetchImpl = fetch, outDir, contact, previousBase, limit = 700, wait = sleep, now = new Date()}) {
  if (!contact) throw new Error('Set SEC_CONTACT to a contact email (the SEC requires it).');
  const failed = [];
  const headers = {'User-Agent':`YXWatch ${contact}`};
  const get = async (url, opts = {}) => {
    try {
      const res = await fetchImpl(url, {...opts, signal:AbortSignal.timeout(30000)});
      if (res.ok) return await res.json();
      failed.push(`${res.status} ${url}`);
    } catch (e) { failed.push(`${e.message} ${url}`); }
    return null;
  };
  // The last run's data: a web address, or a folder kept between runs.
  const previous = file => !previousBase ? null : previousBase.startsWith('http') ? get(`${previousBase}/${file}`)
    : readFile(path.join(previousBase, file), 'utf8').then(JSON.parse).catch(() => null);
  const save = (file, data) => writeFile(path.join(outDir, file), JSON.stringify(data));
  const getText = async url => {
    try {
      const res = await fetchImpl(url, {headers, signal:AbortSignal.timeout(90000)});
      if (res.ok) return await res.text();
      failed.push(`${res.status} ${url}`);
    } catch (e) { failed.push(`${e.message} ${url}`); }
    return null;
  };
  await mkdir(path.join(outDir, 'filings'), {recursive:true});
  await mkdir(path.join(outDir, 'etf'), {recursive:true});
  await mkdir(path.join(outDir, 'insiders'), {recursive:true});

  const raw = await get('https://www.sec.gov/files/company_tickers.json', {headers});
  const companies = raw ? parseTickers(raw) : (await previous('companies.json')) ?? [];
  if (!companies.length) throw new Error(`No company list, nothing published. ${failed.join('; ')}`);
  // The SEC list is roughly ordered by company size.
  const top = [...companies.slice(0, limit), ...companies.slice(limit).filter(c => EXTRA.includes(c.ticker))];

  // GDELT searches its English translation of every article, so one query finds both languages.
  const search = async where => {
    const url = `https://api.gdeltproject.org/api/v2/doc/doc?${new URLSearchParams({query:`${QUERY} ${where}`, mode:'artlist', format:'json', maxrecords:'250', timespan:'1d', sort:'datedesc'})}`;
    const before = failed.length;
    let found = await get(url);
    for (const ms of RETRY_WAITS) {
      if (found) break;
      failed.length = before; // only the last attempt is reported
      await wait(ms);
      found = await get(url);
    }
    if (found) failed.length = before;
    return found;
  };
  // Keep a few days of headlines, so one refused search does not empty the page.
  const cutoff = new Date(now - KEEP_MS).toISOString();
  const headlines = async (file, found, clean, keep) => {
    const seen = new Set();
    const last = await previous(file);
    const list = [...parseArticles(found), ...(last?.items ?? [])]
      .filter(a => a.time >= cutoff && !seen.has(a.title.toLowerCase()) && seen.add(a.title.toLowerCase()))
      .sort((a, b) => b.time.localeCompare(a.time))
      .slice(0, 200)
      .map(a => ({...a, title:clean(a.title)}))
      .map(a => ({...a, tickers:tagTickers(a.title, top)}))
      .filter(keep);
    // "updated" is when the source last answered, so the site can say when headlines are old.
    await save(file, {updated:found ? now.toISOString() : last?.updated ?? now.toISOString(), items:list});
    return list;
  };
  const items = await headlines('news.json', await search('sourcelang:english sourcecountry:US'), cleanTitle, isMarketNews);

  const lastList = await previous('companies.json');
  const lastCountry = new Map((Array.isArray(lastList) ? lastList : []).map(c => [c.ticker, c.country]));
  const lastSector = new Map((Array.isArray(lastList) ? lastList : []).map(c => [c.ticker, c.sector]));
  const lastNext = new Map((Array.isArray(lastList) ? lastList : []).map(c => [c.ticker, c.next]));
  let filings = 0, insiders = 0;
  const trades = (await previous('insiders.json')) ?? {}, budget = {left:600};
  const recent = [];
  const since = new Date(now - 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  for (const c of top) {
    await wait(150);
    const json = await get(`https://data.sec.gov/submissions/CIK${c.cik}.json`, {headers});
    const list = json ? parseFilings(json) : (await previous(`filings/${c.ticker}.json`))?.items;
    if (!list) continue;
    await save(`filings/${c.ticker}.json`, {items:list});
    const bought = await updateInsiders({company:c, recent:json?.filings?.recent, state:trades, getText, wait, budget, now});
    await save(`insiders/${c.ticker}.json`, {items:bought});
    insiders += bought?.length ?? 0;
    const country = json ? countryFromSec(json.addresses?.business) : (lastCountry.get(c.ticker) ?? null);
    if (country) c.country = country;
    const next = json ? nextReport(json.filings?.recent, now) : lastNext.get(c.ticker);
    if (next) c.next = next; else delete c.next;
    const industry = json ? sector(json.sic) : lastSector.get(c.ticker);
    if (industry) c.sector = industry;
    const before = lastList && Array.isArray(lastList) ? lastList.find(x => x.ticker === c.ticker) : null;
    const flags = json ? warnings(json.filings?.recent, now) : before?.flags;
    if (flags?.length) c.flags = flags;
    const what = json ? json.sicDescription : before?.what;
    if (what) { c.what = what; c.sic = json ? String(json.sic) : before.sic; }
    c.hasFilings = true;
    recent.push(...list.filter(f => f.date >= since).map(f => ({...f, ticker:c.ticker, name:c.name})));
    filings++;
  }
  recent.sort((a, b) => b.date.localeCompare(a.date));
  await save('latest.json', {items:recent.slice(0, 60)});
  await save('companies.json', companies);
  await save('insiders.json', trades);

  const q = quarters(now), frames = {};
  for (const tag of [...SALES, PROFIT]) for (const quarter of q.all) {
    await wait(150);
    const json = await get(`https://data.sec.gov/api/xbrl/frames/us-gaap/${tag}/USD/${quarter}.json`, {headers});
    if (json) frames[`${tag}/${quarter}`] = json.data;
  }
  // Keep the earlier figures where a request failed this time.
  const results = (await previous('results.json')) ?? {};
  const earlier = {...results};
  for (const [cik, r] of Object.entries(buildResults(frames, q, new Set(companies.map(c => Number(c.cik))))))
    if (!results[cik] || r.end >= results[cik].end) results[cik] = r;
  await save('results.json', results);
  // A small file for the notification job: it has very little computing time.
  const fresh = new Date(now - 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  await save('feed.json', {filings:recent.filter(f => f.date >= fresh).slice(0, 600).map(({name, ...f}) => f),
    next:Object.fromEntries(top.filter(c => c.next).map(c => [c.ticker, c.next])),
    results:freshResults(earlier, results, top, (await previous('feed.json'))?.results ?? {}, now)});

  const index = await updateBenchmark({get:url => get(url, {headers}), getText, previous, wait});
  if (index) await save('benchmark.json', index);
  if (index) {
    const months = Object.keys(index.months).sort();
    console.log(`index fund: ${months.length} months ${months[0]} to ${months.at(-1)}, March 2020 ${index.months['2020-03']}%, January 2022 ${index.months['2022-01']}%`);
  }

  const splitFrames = [];
  for (const period of splitPeriods(now)) {
    await wait(150);
    // A quarter nobody has reported in yet answers 404, which is not a failure.
    const before = failed.length;
    const json = await get(`https://data.sec.gov/api/xbrl/frames/us-gaap/${SPLIT_TAG}/pure/${period}.json`, {headers});
    if (json?.data) splitFrames.push(json.data); else if (failed[before]?.startsWith('404 ')) failed.length = before;
  }
  await save('splits.json', mergeSplits((await previous('splits.json')) ?? {}, buildSplits(splitFrames, companies)));

  const paid = {}, lastYears = years(now);
  for (const tag of DIVIDENDS) for (const year of lastYears) {
    await wait(150);
    const json = await get(`https://data.sec.gov/api/xbrl/frames/us-gaap/${tag}/USD-per-shares/${year}.json`, {headers});
    if (json) paid[`${tag}/${year}`] = json.data;
  }
  const dividends = (await previous('dividends.json')) ?? {};
  for (const [cik, d] of Object.entries(buildDividends(paid, lastYears, new Set(companies.map(c => Number(c.cik))))))
    if (!dividends[cik] || d.end >= dividends[cik].end) dividends[cik] = d;
  await save('dividends.json', dividends);

  let fx = null;
  try {
    const res = await fetchImpl('https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml', {signal:AbortSignal.timeout(30000)});
    if (res.ok) fx = parseRate(await res.text());
  } catch {}
  if (!fx) failed.push('no exchange rate from the ECB');
  fx ??= await previous('fx.json');
  if (fx) await save('fx.json', fx);

  // Rates of earlier days, one file per year, for the share-price or exchange-rate split.
  const past = parseHistory((await getText('https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist.xml')) ?? '');
  await mkdir(path.join(outDir, 'fxhist'), {recursive:true});
  for (let year = 1999; year <= now.getUTCFullYear(); year++) {
    const days = past[year] ?? await previous(`fxhist/${year}.json`);
    if (days) await save(`fxhist/${year}.json`, days);
  }
  const annual = {};
  for (const key of framesFor(now)) {
    await wait(150);
    const json = await get(`https://data.sec.gov/api/xbrl/frames/us-gaap/${key}.json`, {headers});
    if (json) annual[key] = json.data;
  }
  const years5 = (await previous('years.json')) ?? {};
  for (const [cik, list] of Object.entries(buildYears(annual, now, new Set(top.map(c => Number(c.cik))))))
    if (!years5[cik] || list.length >= years5[cik].length) years5[cik] = list;
  await save('years.json', years5);

  const funds = await updateFunds({get, getText, previous, save, wait, headers});
  const atom = await getText('https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=S-1&count=100&output=atom');
  const listed = new Set(companies.map(c => c.cik));
  const monthAgo = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10), known = new Set();
  const registrations = [...parseRegistrations(atom, listed), ...((await previous('registrations.json'))?.items ?? [])]
    .filter(x => x.date >= monthAgo && !listed.has(x.cik) && !known.has(x.cik) && known.add(x.cik))
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60);
  await save('registrations.json', {items:registrations});

  const mf = await get('https://www.sec.gov/files/company_tickers_mf.json', {headers});
  const etfs = await updateEtfs({mf, getText, previous, save, wait});
  // Last, minutes after the English search: GDELT refuses one that follows too closely.
  await headlines('news-de.json', await search('sourcelang:german'), cleanTitleDe, isMarketNewsDe);
  return {news:items.length, filings, insiders, etfs, results:Object.keys(results).length, years:Object.keys(years5).length, funds, registrations:registrations.length, failed};
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const r = await run({outDir:'site/data', contact:process.env.SEC_CONTACT, previousBase:process.env.PREVIOUS_BASE});
  console.log(`news ${r.news}, filings ${r.filings}, etfs ${r.etfs}, insider trades ${r.insiders}, results ${r.results}, five-year figures ${r.years}, funds ${r.funds}, registrations ${r.registrations}, failed ${r.failed.length}`);
  r.failed.slice(0, 10).forEach(f => console.log(f));
}
