// App-Dateien: erst Netz, sonst Zwischenspeicher. vendor/ und icons/ ändern sich selten: erst Zwischenspeicher.
const CACHE = 'stadion-1';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'core.js', 'scan.js', 'foods.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-180.png',
  'vendor/zxing/reader/index.js', 'vendor/zxing/share.js', 'vendor/zxing/zxing_reader.wasm',
  ...['barlow-latin-400', 'barlow-latin-500', 'barlow-latin-600', 'barlow-condensed-latin-600', 'barlow-condensed-latin-700'].map(f => `vendor/fonts/${f}-normal.woff2`)];
addEventListener('install', e => { skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); });
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('stadion-') && x !== CACHE).map(x => caches.delete(x)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), hit = await c.match(e.request, { ignoreSearch: true });
    if (hit && /\/(vendor|icons)\//.test(u.pathname)) return hit;
    const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (!hit) return net;
    net.catch(() => {});
    return Promise.race([net, new Promise(ok => setTimeout(ok, 2500, hit))]).catch(() => hit);
  })());
});
