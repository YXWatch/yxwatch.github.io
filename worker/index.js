// The lock in front of the site. INVITE_CODES is a secret set in Cloudflare, one "name:code" per line.
// Removing a line signs that person out. Nothing is served without a valid code.
import {handle, notify} from './push.js';

const OPEN = new Set(['/icon-180.png', '/icon-192.png', '/icon-512.png', '/manifest.webmanifest']);

const codes = env => String(env.INVITE_CODES ?? '').split(/[\n,]/).map(l => l.slice(l.indexOf(':') + 1).trim()).filter(c => c.length >= 12);
const token = async code => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`yxwatch|${code}`)))].map(b => b.toString(16).padStart(2, '0')).join('');

const page = wrong => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>YXWatch</title><link rel="apple-touch-icon" href="/icon-180.png"><link rel="manifest" href="/manifest.webmanifest">
<style>body{font:16px system-ui;max-width:20rem;margin:18vh auto;padding:0 1rem}input,button{font:inherit;width:100%;box-sizing:border-box;padding:.6rem;margin-top:.6rem}:root{color-scheme:light dark}</style>
<h1>YXWatch</h1><form method="post" action="/login"><label for="c">Invite code</label><input id="c" name="code" type="password" autocomplete="current-password" required><button>Open</button></form>
${wrong ? '<p role="alert">That code did not work.</p>' : ''}`, {status:401, headers:{'content-type':'text/html; charset=utf-8', 'cache-control':'no-store'}});

export default {
  async fetch(request, env) {
    const {pathname} = new URL(request.url);
    if (OPEN.has(pathname)) return env.ASSETS.fetch(request);
    const allowed = await Promise.all(codes(env).map(token));
    if (pathname === '/login' && request.method === 'POST') {
      const code = String((await request.formData().catch(() => new FormData())).get('code') ?? '').trim();
      const t = await token(code);
      if (!allowed.includes(t)) return page(true);
      return new Response(null, {status:303, headers:{location:'/', 'set-cookie':`yx=${t}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`}});
    }
    const cookie = request.headers.get('cookie')?.match(/(?:^|;\s*)yx=([0-9a-f]{64})/)?.[1];
    // The iPhone widget has no cookie, so it sends the invite code itself.
    const sent = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
    const given = sent ? await token(sent.trim()) : cookie;
    if (!given || !allowed.includes(given)) return page(false);
    return pathname.startsWith('/push/') ? handle(request, env) : env.ASSETS.fetch(request);
  },
  // Runs every hour and sends any notifications that are due.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(notify(env));
  }
};
