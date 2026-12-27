import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseTickers,parseFilings,parseArticles,tagTickers} from './lib.mjs';

const QUERIES = ['"stock market"', '"shares" (earnings OR results OR guidance)', '"Wall Street"', '(merger OR acquisition) "shares"'];
const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function run({fetchImpl = fetch, outDir, contact, previousBase, limit = 500, wait = sleep}) {
  if (!contact) throw new Error('Set SEC_CONTACT to a contact email (the SEC requires it).');
  const failed = [];
  const headers = {'User-Agent':`YXMARKETS ${contact}`};
  const get = async (url, opts = {}) => {
    try {
      const res = await fetchImpl(url, {...opts, signal:AbortSignal.timeout(30000)});
      if (res.ok) return await res.json();
      failed.push(`${res.status} ${url}`);
    } catch (e) { failed.push(`${e.message} ${url}`); }
    return null;
  };
  const previous = file => previousBase ? get(`${previousBase}/${file}`) : null;
  const save = (file, data) => writeFile(path.join(outDir, file), JSON.stringify(data));
  await mkdir(path.join(outDir, 'filings'), {recursive:true});

  const raw = await get('https://www.sec.gov/files/company_tickers.json', {headers});
  const companies = raw ? parseTickers(raw) : (await previous('companies.json')) ?? [];
  if (!companies.length) throw new Error(`No company list, nothing published. ${failed.join('; ')}`);
  // The SEC list is roughly ordered by company size.
  const top = companies.slice(0, limit);

  const articles = [];
  for (const [i, q] of QUERIES.entries()) {
    if (i) await wait(6000);
    const params = new URLSearchParams({query:`${q} sourcelang:english`, mode:'artlist', format:'json', maxrecords:'75', timespan:'1d', sort:'datedesc'});
    const json = await get(`https://api.gdeltproject.org/api/v2/doc/doc?${params}`);
    if (json) articles.push(...(json.articles ?? []));
  }
  let items = parseArticles({articles}).slice(0, 150).map(a => ({...a, tickers:tagTickers(a.title, top)}));
  if (!items.length) items = (await previous('news.json'))?.items ?? [];
  await save('news.json', {updated:new Date().toISOString(), items});

  let filings = 0;
  for (const c of top) {
    await wait(150);
    const json = await get(`https://data.sec.gov/submissions/CIK${c.cik}.json`, {headers});
    const list = json ? parseFilings(json) : (await previous(`filings/${c.ticker}.json`))?.items;
    if (!list) continue;
    await save(`filings/${c.ticker}.json`, {items:list});
    c.hasFilings = true;
    filings++;
  }
  await save('companies.json', companies);
  return {news:items.length, filings, failed};
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const r = await run({outDir:'site/data', contact:process.env.SEC_CONTACT, previousBase:process.env.PREVIOUS_BASE});
  console.log(`news ${r.news}, filings ${r.filings}, failed ${r.failed.length}`);
  r.failed.slice(0, 10).forEach(f => console.log(f));
}
