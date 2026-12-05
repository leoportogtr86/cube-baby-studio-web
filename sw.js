const CACHE = 'cube-baby-web-v1';
const ASSETS = ['./', './index.html', './src/app.mjs', './src/styles.css', './src/protocol.mjs', './src/session.mjs', './src/library.mjs', './src/audio.mjs', './icon.svg', './manifest.webmanifest', './THIRD_PARTY_NOTICES.md'];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS))));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('cube-baby-web-') && key !== CACHE).map(key => caches.delete(key))))));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !ASSETS.some(asset => new URL(asset, self.registration.scope).pathname === url.pathname)) return;
  event.respondWith(fetch(event.request).catch(() => caches.match(event.request).then(response => response || Response.error())));
});
