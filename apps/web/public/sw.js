// Keeps the offline page and its scripts available without a connection. Book data is never cached here.
const CACHE = 'folio-shell-v1';

async function refresh() {
  const cache = await caches.open(CACHE);
  const page = await fetch('/offline', { cache: 'reload' });
  if (!page.ok) return;
  await cache.put('/offline', page.clone());
  const assets = [...new Set((await page.text()).match(/\/_next\/static\/[^"'\\\s)]+/g) ?? [])];
  await Promise.all(assets.map((url) => cache.add(url).catch(() => undefined)));
}

self.addEventListener('install', (event) => { self.skipWaiting(); event.waitUntil(refresh()); });
self.addEventListener('activate', (event) => { event.waitUntil(self.clients.claim()); });
self.addEventListener('message', (event) => { if (event.data === 'refresh') event.waitUntil(refresh().catch(() => undefined)); });

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(caches.match(event.request).then((hit) => hit ?? fetch(event.request)));
  } else if (event.request.mode === 'navigate') {
    // Without a connection every page leads to the downloads.
    event.respondWith(fetch(event.request, { cache: 'no-store' }).catch(async () => (url.pathname === '/offline' ? await caches.match('/offline') : Response.redirect('/offline')) ?? Response.error()));
  }
});
