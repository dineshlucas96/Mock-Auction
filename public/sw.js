// Code: network first, so a new version always wins; the last good copy is used offline.
// Pictures, fonts and sounds: the copy on the phone at once, refreshed in the background.
const C = 'elam-veedu-29', KEEP = /\.(webp|png|svg|woff2|wav)$/;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api')) return;
  const net = () => fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)); } return r; });
  if (KEEP.test(u.pathname)) return e.respondWith(caches.match(e.request).then(hit => { if (!hit) return net(); e.waitUntil(net().catch(() => {})); return hit; }));
  e.respondWith(net().catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === 'navigate' ? caches.match('./') : Response.error()))));
});
