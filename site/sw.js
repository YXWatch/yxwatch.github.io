// Keeps the last copy of the site, so it still opens without a connection. Always asks the network first.
const CACHE = 'yx-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(res => {
    // Only real pages are kept: a refused invite code answers 401.
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return res;
  }).catch(() => caches.match(e.request).then(hit => hit ?? Response.error())));
});

// A push is empty: ask the server what to say, with the sign-in cookie.
self.addEventListener('push', e => e.waitUntil((async () => {
  let m = {};
  try {
    const s = await self.registration.pushManager.getSubscription();
    m = await (await fetch('/push/message', {method:'POST', body:JSON.stringify({endpoint:s.endpoint})})).json();
  } catch {}
  await self.registration.showNotification(m.title || 'YXWatch', {body:m.body || '', icon:'/icon-192.png', data:m.url || '/#/today'});
})()));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.openWindow(e.notification.data));
});
