// Service worker de Forever Armory: la app funciona sin conexión con los últimos datos vistos.
const CACHE = 'fa-v35';
const SHELL = ['/app/app.css', '/app/app.js', '/app/qrcode.js', '/app/icon.svg', '/app/icons/mark.svg', '/app/fonts/cinzel-latin-700-normal.woff2', '/app/fonts/metamorphous-latin-400-normal.woff2'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;

  // Iconos: caché primero (no cambian)
  if (url.pathname.startsWith('/api/icons/')) {
    e.respondWith(caches.open(CACHE).then(async (c) => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) c.put(e.request, res.clone());
      return res;
    }));
    return;
  }

  // Páginas, app y datos: red primero, caché si no hay conexión
  if (['/a/', '/c/', '/app/', '/api/a/', '/api/c/', '/api/g/', '/api/trees/'].some((p) => url.pathname.startsWith(p))) {
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((res) => {
      if (res.ok) caches.open(CACHE).then((c) => c.put(e.request, res.clone()));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: url.pathname.startsWith('/app/') })));
  }
});
