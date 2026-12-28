import test from 'node:test';
import assert from 'node:assert/strict';
import {handle, notify, compose, cleanSubscription, authorization, keys, idOf, berlin} from '../worker/push.js';
import gate from '../worker/index.js';

const kv = () => {
  const m = new Map();
  return {m, get:async (k, type) => m.has(k) ? type === 'json' ? JSON.parse(m.get(k)) : m.get(k) : null, put:async (k, v) => void m.set(k, v),
    delete:async k => void m.delete(k), list:async ({prefix}) => ({keys:[...m.keys()].filter(k => k.startsWith(prefix)).map(name => ({name}))})};
};
const endpoint = 'https://web.push.apple.com/abc';
const post = (path, body, origin = 'https://x.dev') => new Request(`https://x.dev${path}`, {method:'POST', headers:{Origin:origin}, body:JSON.stringify(body)});
const morning = new Date('2026-12-28T08:00:00Z'), night = new Date('2026-12-28T02:00:00Z');
const feed = {filings:[{ticker:'AAPL', url:'u1', items:'5.02', label:'Company event'}, {ticker:'ZZZ', url:'u2', label:'x'}], next:{AAPL:'2026-12-29'}};
const news = {items:[{url:'n1', title:'Apple plans layoffs', tickers:['AAPL']}]};

test('only real push services and sensible values are accepted', () => {
  assert.equal(cleanSubscription({endpoint:'https://evil.example/push.apple.com/'}), null);
  assert.equal(cleanSubscription({endpoint:'https://push.apple.com.evil.example/a'}), null);
  assert.deepEqual(cleanSubscription({endpoint, tickers:['AAPL', 'bad ticker', 5], words:['Layoffs', 'a']}), {endpoint, lang:'en', tickers:['AAPL'], words:['layoffs'], briefing:true});
});

test('messages: briefing in the morning, nothing at night, nothing twice', () => {
  const sub = {tickers:['AAPL'], words:['layoffs'], sent:[], briefing:true, lang:'en'};
  assert.equal(compose(sub, feed, news, night), null);
  const first = compose(sub, feed, news, morning);
  assert.equal(first.message.title, 'Your morning briefing');
  assert.ok(first.message.body.includes('AAPL: Leadership or board change'), first.message.body);
  assert.ok(first.message.body.startsWith('1 new filings'), first.message.body);
  assert.equal(compose({...sub, sent:first.sent}, feed, news, morning), null);
  const plain = compose({...sub, briefing:false}, feed, news, morning);
  assert.equal(plain.message.title, '3 updates for your stocks');
  assert.equal(compose({...sub, lang:'de'}, feed, news, morning).message.title, 'Dein Überblick am Morgen');
  assert.deepEqual(berlin(new Date('2026-07-05T17:00:00Z')), {day:'2026-07-05', hour:19, weekday:'Sun'});
});

test('the signature can be checked with the public key', async () => {
  const vapid = await keys(kv());
  const [, jwt, k] = (await authorization(endpoint, vapid, 'https://x.dev')).match(/^vapid t=(.+), k=(.+)$/);
  const bytes = s => Buffer.from(s, 'base64url');
  const key = await crypto.subtle.importKey('raw', bytes(k), {name:'ECDSA', namedCurve:'P-256'}, false, ['verify']);
  const [h, b, sig] = jwt.split('.');
  assert.ok(await crypto.subtle.verify({name:'ECDSA', hash:'SHA-256'}, key, bytes(sig), new TextEncoder().encode(`${h}.${b}`)));
  assert.equal(JSON.parse(bytes(b)).aud, 'https://web.push.apple.com');
});

test('subscribe, get told, read the message, unsubscribe', async () => {
  const env = {PUSH:kv(), ASSETS:{fetch:async url => Response.json(url.endsWith('feed.json') ? feed : news)}};
  assert.equal((await handle(post('/push/on', {endpoint, tickers:['AAPL']}, 'https://other.example'), env)).status, 405);
  assert.equal((await handle(post('/push/on', {endpoint, tickers:['AAPL']}), env)).status, 200);
  const calls = [], send = async (url, o) => { calls.push({url, ...o}); return {ok:true, status:201}; };
  assert.equal(await notify(env, morning, send), 0); // the first run only notes what is already there
  env.ASSETS.fetch = async url => Response.json(url.endsWith('feed.json') ? {filings:[{ticker:'AAPL', url:'u9', items:'1.01'}]} : {items:[]});
  assert.equal(await notify(env, morning, send), 1);
  assert.equal(calls[0].url, endpoint);
  assert.ok((await (await handle(post('/push/message', {endpoint}), env)).json()).body.includes('Signed a major agreement'));
  await handle(post('/push/off', {endpoint}), env);
  assert.ok(!env.PUSH.m.has(`sub:${await idOf(endpoint)}`));
});

test('notification addresses are behind the invite code', async () => {
  const env = {PUSH:kv(), INVITE_CODES:'a:abcdefghijklmnop', ASSETS:{fetch:async () => new Response('file')}};
  assert.equal((await gate.fetch(new Request('https://x.dev/push/key'), env)).status, 401);
  const res = await gate.fetch(new Request('https://x.dev/push/key', {headers:{authorization:'Bearer abcdefghijklmnop'}}), env);
  assert.ok((await res.json()).key.length > 60);
});

test('saving again before the first check does not send old news', async () => {
  const env = {PUSH:kv(), ASSETS:{fetch:async url => Response.json(url.endsWith('feed.json') ? feed : news)}};
  await handle(post('/push/on', {endpoint, tickers:['AAPL']}), env);
  await handle(post('/push/on', {endpoint, tickers:['AAPL'], briefing:false}), env);
  assert.equal(await notify(env, morning, async () => ({ok:true, status:201})), 0);
});

test('a long list of other filings does not hide what was already there', async () => {
  const many = {filings:[...Array.from({length:400}, (_, i) => ({ticker:'ZZZ', url:`z${i}`, label:'x'})), {ticker:'AAPL', url:'u1', label:'x'}]};
  const env = {PUSH:kv(), ASSETS:{fetch:async url => Response.json(url.endsWith('feed.json') ? many : {items:[]})}};
  await handle(post('/push/on', {endpoint, tickers:['AAPL'], briefing:false}), env);
  const send = async () => ({ok:true, status:201});
  await notify(env, morning, send);
  assert.equal(await notify(env, morning, send), 0);
});

test('one unreachable phone does not stop the others', async () => {
  const env = {PUSH:kv(), ASSETS:{fetch:async url => Response.json(url.endsWith('feed.json') ? {filings:[]} : {items:[]})}};
  for (const end of ['https://web.push.apple.com/bad', 'https://web.push.apple.com/good']) await handle(post('/push/on', {endpoint:end, tickers:['AAPL']}), env);
  const send = async url => { if (url.endsWith('bad')) throw new Error('down'); return {ok:true, status:201}; };
  await notify(env, morning, send);
  assert.equal(await notify(env, morning, send), 1);
});
