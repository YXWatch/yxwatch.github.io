import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';

const env = {INVITE_CODES:'anna:correct-horse-battery\nben:staple-orange-window\nshort:abc', ASSETS:{fetch:async () => new Response('SITE')}};
const get = (path, cookie, e = env) => worker.fetch(new Request(`https://x.dev${path}`, {headers:cookie ? {cookie} : {}}), e);
const login = (code, e = env) => worker.fetch(new Request('https://x.dev/login', {method:'POST', body:new URLSearchParams({code})}), e);

test('nothing is served without a valid code', async () => {
  for (const path of ['/', '/app.js', '/data/news.json', '/index.html']) {
    const r = await get(path);
    assert.equal(r.status, 401);
    assert.doesNotMatch(await r.text(), /SITE/);
  }
  assert.equal((await get('/', 'yx=made-up')).status, 401);
  for (const bad of ['', 'wrong', 'abc']) assert.equal((await login(bad)).status, 401, bad);
  assert.equal((await login('correct-horse-battery', {ASSETS:env.ASSETS})).status, 401);
});

test('a code signs in, and removing it signs out again', async () => {
  const r = await login('  correct-horse-battery ');
  assert.equal(r.status, 303);
  const set = r.headers.get('set-cookie');
  assert.match(set, /HttpOnly; Secure; SameSite=Lax/);
  assert.doesNotMatch(set, /horse/);
  const cookie = set.split(';')[0];
  assert.equal(await (await get('/', cookie)).text(), 'SITE');
  assert.equal((await get('/', cookie, {...env, INVITE_CODES:'ben:staple-orange-window'})).status, 401);
});

test('only the app icon and manifest are open', async () => {
  for (const path of ['/icon-180.png', '/manifest.webmanifest']) assert.equal((await get(path)).status, 200);
});

test('the widget can send the code in a header', async () => {
  const ask = value => worker.fetch(new Request('https://x.dev/data/fx.json', {headers:{authorization:value}}), env);
  assert.equal((await ask('Bearer correct-horse-battery')).status, 200);
  assert.equal((await ask('Bearer wrong-code-wrong')).status, 401);
  assert.equal((await ask('Bearer ')).status, 401);
});
