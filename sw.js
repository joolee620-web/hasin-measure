const CACHE_NAME = 'hasin-measure-v2.3.1';
const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './css/base.css',
  './css/canvas.css',
  './css/sheets.css',
  './css/elev_photo.css',
  './css/elev_floating.css',
  './css/viewer_3d.css',
  './css/stage4.css',
  './css/scene_v2.css',
  './css/trade_rail.css',
  './js/world_coords.js',
  './js/geometry.js',
  './js/geometry_math.js',
  './js/storage.js',
  './js/pbd.js',
  './js/ble.js',
  './js/canvas_math.js',
  './js/canvas_symbols.js',
  './js/canvas.js',
  './js/photo_store.js',
  './js/elevation.js',
  './js/elev_dims.js',
  './js/vendor/three.min.js',
  './js/scene_meshes.js',
  './js/scene_interact.js',
  './js/scene_engine.js',
  './js/export.js',
  './js/ui.js',
  './js/app_gestures.js',
  './js/app_modals.js',
  './js/objects.js',
  './js/cad_input.js',
  './js/catalog_24.js',
  './js/trade_rail.js',
  './js/saved_plans.js',
  './js/cad_symbols.js',
  './js/zone_view.js',
  './js/scene_draft3d.js',
  './js/app.js',
  './data/HASIN_Measure_32pyeong_Apartment.json',
  './data/HASIN_Measure_LShape_MultiCol.json',
  './data/HASIN_Measure_Bathroom_1500x2000.json',
  './data/HASIN_Measure_24pyeong_Compact.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isHtml = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
  const isCode = url.pathname.endsWith('.css') || url.pathname.endsWith('.js');

  if (isHtml || isCode) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => {
          if (r) return r;
          return isHtml ? caches.match('./index.html') : Response.error();
        }))
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    })
  );
});
