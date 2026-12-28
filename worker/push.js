// Phone notifications (Web Push). The push itself is empty; the phone then asks this Worker what to show.
import {eventLabels} from '../site/events.js';
import {DE} from '../site/i18n.js';

// Only real push services, so this Worker cannot be told to call other addresses.
const SERVICES = /^https:\/\/([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//;
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const text = s => new TextEncoder().encode(s);
export const idOf = async endpoint => b64(await crypto.subtle.digest('SHA-256', text(endpoint)));

// The server's signing key is made here on first use and never leaves the Worker's storage.
export async function keys(kv) {
  let saved = await kv.get('vapid', 'json');
  if (!saved) {
    const pair = await crypto.subtle.generateKey({name:'ECDSA', namedCurve:'P-256'}, true, ['sign', 'verify']);
    saved = {jwk:await crypto.subtle.exportKey('jwk', pair.privateKey), public:b64(await crypto.subtle.exportKey('raw', pair.publicKey))};
    await kv.put('vapid', JSON.stringify(saved));
  }
  return saved;
}

export async function authorization(endpoint, vapid, subject, now = Date.now()) {
  const part = o => b64(text(JSON.stringify(o)));
  const body = `${part({typ:'JWT', alg:'ES256'})}.${part({aud:new URL(endpoint).origin, exp:Math.floor(now / 1000) + 12 * 3600, sub:subject})}`;
  const key = await crypto.subtle.importKey('jwk', vapid.jwk, {name:'ECDSA', namedCurve:'P-256'}, false, ['sign']);
  const signature = await crypto.subtle.sign({name:'ECDSA', hash:'SHA-256'}, key, text(body));
  return `vapid t=${body}.${b64(signature)}, k=${vapid.public}`;
}

const list = (v, max, pattern) => (Array.isArray(v) ? v : []).filter(x => typeof x === 'string' && pattern.test(x)).slice(0, max);

export function cleanSubscription(body) {
  if (typeof body?.endpoint !== 'string' || body.endpoint.length > 600 || !SERVICES.test(body.endpoint)) return null;
  return {endpoint:body.endpoint, lang:body.lang === 'de' ? 'de' : 'en', tickers:list(body.tickers, 60, /^[A-Z0-9.-]{1,10}$/),
    words:list(body.words, 10, /^.{2,30}$/).map(w => w.toLowerCase()), briefing:body.briefing !== false};
}

const json = (data, status = 200) => new Response(JSON.stringify(data), {status, headers:{'Content-Type':'application/json', 'Cache-Control':'no-store'}});

export async function handle(request, env) {
  const {pathname, origin} = new URL(request.url);
  if (!env.PUSH) return json({error:'off'}, 503);
  if (pathname === '/push/key') return json({key:(await keys(env.PUSH)).public});
  // Other websites cannot send these: the sign-in cookie is SameSite and the origin is checked.
  if (request.method !== 'POST' || (request.headers.get('Origin') ?? origin) !== origin) return json({error:'no'}, 405);
  const body = await request.json().catch(() => null);
  if (typeof body?.endpoint !== 'string') return json({error:'bad'}, 400);
  const id = await idOf(body.endpoint);
  if (pathname === '/push/message') return json(await env.PUSH.get(`inbox:${id}`, 'json') ?? {});
  if (pathname === '/push/off') { await env.PUSH.delete(`sub:${id}`); await env.PUSH.delete(`inbox:${id}`); return json({ok:true}); }
  const sub = cleanSubscription(body);
  if (pathname !== '/push/on' || !sub) return json({error:'bad'}, 400);
  const old = await env.PUSH.get(`sub:${id}`, 'json');
  if (!old && (await env.PUSH.list({prefix:'sub:'})).keys.length >= 100) return json({error:'full'}, 429);
  await env.PUSH.put(`sub:${id}`, JSON.stringify({...sub, sent:old?.sent ?? [], isNew:old ? Boolean(old.isNew) : true}));
  return json({ok:true});
}

export function berlin(now) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone:'Europe/Berlin', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', hourCycle:'h23', weekday:'short'})
    .formatToParts(now).map(p => [p.type, p.value]));
  return {day:`${parts.year}-${parts.month}-${parts.day}`, hour:Number(parts.hour), weekday:parts.weekday};
}

// What to tell one subscriber now. Returns {message, sent} or null. Nothing between 22:00 and 07:00 Berlin time.
export function compose(sub, feed, news, now) {
  const at = berlin(now);
  if (at.hour < 7 || at.hour >= 22) return null;
  const say = (en, v = {}) => Object.entries(v).reduce((s, [k, x]) => s.replaceAll(`{${k}}`, x), sub.lang === 'de' ? DE[en] ?? en : en);
  const mine = t => sub.tickers.includes(t);
  const sent = new Set(sub.sent);
  const found = [];
  for (const f of feed.filings ?? []) if (mine(f.ticker) && !sent.has(f.url))
    found.push({id:f.url, filing:true, line:`${f.ticker}: ${eventLabels(f.items).map(x => say(x)).join(', ') || say(f.label)}`, url:`/#/stock/${f.ticker}`});
  const hit = title => sub.words.some(w => title.toLowerCase().includes(w));
  for (const a of news.items ?? []) if (!sent.has(a.url) && a.tickers.some(mine) && hit(a.title)) found.push({id:a.url, line:a.title, url:'/#/today'});
  const change = (word, pair) => pair && pair[1] > 0 ? say(`${word} ${pair[0] < pair[1] ? 'down' : 'up'} {n}%`, {n:Math.abs(Math.round((pair[0] / pair[1] - 1) * 100))}) : null;
  for (const t of sub.tickers) {
    const r = feed.results?.[t], id = `res:${t}:${r?.end}`;
    if (!r || sent.has(id)) continue;
    const profit = !r.profit ? null : r.profit[0] < 0 ? say('made a loss') : r.profit[1] <= 0 ? say('back in profit') : change('profit', r.profit);
    const what = [change('sales', r.sales), profit].filter(Boolean).join(', ');
    if (what) found.push({id, line:say('{ticker} results: {what}', {ticker:t, what}), url:`/#/stock/${t}`});
  }
  const tomorrow = berlin(new Date(now.getTime() + 86400000)).day;
  for (const t of sub.tickers) if (feed.next?.[t] === tomorrow && !sent.has(`next:${t}:${tomorrow}`))
    found.push({id:`next:${t}:${tomorrow}`, line:say('{ticker} is expected to report tomorrow', {ticker:t}), url:`/#/stock/${t}`});

  const briefing = sub.briefing && at.hour < 12 && !sent.has(`brief:${at.day}`);
  const recap = sub.briefing && at.weekday === 'Sun' && at.hour >= 18 && !sent.has(`recap:${at.day}`);
  if (!found.length && !briefing && !recap) return null;
  const headlines = (news.items ?? []).filter(a => a.tickers.some(mine)).length;
  const message = briefing ? {title:say('Your morning briefing'), body:[say('{f} new filings, {n} headlines for your stocks', {f:found.filter(x => x.filing).length, n:headlines}), ...found.slice(0, 2).map(x => x.line)].join('\n'), url:'/#/today'}
    : recap ? {title:say('Your week'), body:say('Open your recap of the week for your stocks'), url:'/#/today'}
    : {title:found.length === 1 ? 'YXWatch' : say('{n} updates for your stocks', {n:found.length}), body:found.slice(0, 3).map(x => x.line).join('\n'), url:found.length === 1 ? found[0].url : '/#/today'};
  const marks = [...found.map(x => x.id), ...(briefing ? [`brief:${at.day}`] : []), ...(recap ? [`recap:${at.day}`] : [])];
  return {message, sent:[...marks, ...sub.sent].slice(0, 200)};
}

export async function notify(env, now = new Date(), fetchImpl = fetch) {
  if (!env.PUSH) return 0;
  const data = async file => { const r = await env.ASSETS.fetch(`https://site/data/${file}`); return r.ok ? r.json() : {}; };
  const [feed, news] = await Promise.all([data('feed.json'), data('news.json')]);
  const vapid = await keys(env.PUSH);
  let count = 0;
  for (const {name} of (await env.PUSH.list({prefix:'sub:'})).keys) {
    const sub = await env.PUSH.get(name, 'json');
    if (!sub) continue;
    // A new subscriber starts from now, not with everything already there.
    if (sub.isNew) {
      const mine = t => sub.tickers.includes(t);
      const old = [...(feed.filings ?? []).filter(f => mine(f.ticker)).map(f => f.url), ...(news.items ?? []).filter(a => a.tickers.some(mine)).map(a => a.url),
        ...sub.tickers.filter(t => feed.results?.[t]).map(t => `res:${t}:${feed.results[t].end}`)].slice(0, 200);
      await env.PUSH.put(name, JSON.stringify({...sub, sent:old, isNew:false}));
      continue;
    }
    // One broken subscription must not stop the others.
    try {
      const next = compose(sub, feed, news, now);
      if (!next) continue;
      await env.PUSH.put(name.replace('sub:', 'inbox:'), JSON.stringify(next.message), {expirationTtl:86400});
      const res = await fetchImpl(sub.endpoint, {method:'POST', headers:{TTL:'43200', Urgency:'normal', Authorization:await authorization(sub.endpoint, vapid, 'https://yxwatch.yxwatch.workers.dev')}});
      if (res.status === 404 || res.status === 410) await env.PUSH.delete(name); // the phone unsubscribed
      else if (res.ok) { await env.PUSH.put(name, JSON.stringify({...sub, sent:next.sent})); count++; }
    } catch (e) { console.log(`notification failed: ${e.message}`); }
  }
  return count;
}
