// Service worker de Forja. Todas las rutas son relativas (GitHub Pages sirve bajo /forja/).
// VERSION la actualiza `node scripts/bump_sw_version.mjs` antes de cada despliegue.
const VERSION = 'forja-20261208-022001';
const SHELL_CACHE = `${VERSION}-shell`;
const RUNTIME_CACHE = `${VERSION}-runtime`;
const ESM_CACHE = `${VERSION}-esm`;

const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './src/styles.css',
  './src/app.js',
  './src/config.js',
  './src/lib/api.js',
  './src/lib/barcode.js',
  './src/lib/compras.js',
  './src/lib/cooking.js',
  './src/lib/cortes.js',
  './src/lib/coach.js',
  './src/lib/metas.js',
  './src/lib/fotos.js',
  './src/lib/crear.js',
  './src/lib/receta.js',
  './src/lib/recetas.js',
  './src/lib/reloj.js',
  './src/lib/dates.js',
  './src/lib/entreno.js',
  './src/lib/local.js',
  './data/catalog/seed.json',
  './data/ejercicios.json',
  './data/productos_cl.json',
  './data/cortes_cl.json',
  './data/precios_cl.json',
  './src/lib/diario.js',
  './src/lib/nutrition.js',
  './src/lib/estado.js',
  './src/lib/etiqueta.js',
  './src/lib/plan.js',
  './src/lib/precios.js',
  './src/lib/productos.js',
  './src/lib/search.js',
  './src/lib/seleccion.js',
  './src/lib/suplementos.js',
  './src/lib/unidad.js',
  './src/lib/validate.js',
  './src/lib/yields.js',
  './src/ui/addfood.js',
  './src/ui/comida.js',
  './src/ui/crear.js',
  './src/ui/creditos.js',
  './src/ui/editarentrada.js',
  './src/ui/entreno.js',
  './src/ui/escaner.js',
  './src/ui/etiqueta.js',
  './src/ui/hoy.js',
  './src/ui/html.js',
  './src/ui/iconos.js',
  './src/ui/install.js',
  './src/ui/login.js',
  './src/ui/onboarding.js',
  './src/ui/plan.js',
  './src/ui/planprefs.js',
  './src/ui/progreso.js',
  './src/ui/reloj.js',
  './src/ui/metas.js',
  './src/ui/respaldo.js',
  './src/ui/seleccion.js',
  './src/ui/state.js',
  './src/ui/suplementos.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION + '-')).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const NAV_TIMEOUT_MS = 4000;

async function networkFirstNav(request) {
  const fallback = async () => (await caches.match('./index.html', { cacheName: SHELL_CACHE })) || Response.error();
  try {
    return await Promise.race([
      fetch(request),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), NAV_TIMEOUT_MS)),
    ]);
  } catch (e) {
    return fallback();
  }
}

// Lee y revalida en el MISMO cache: los archivos del shell viven en SHELL_CACHE, el resto en RUNTIME.
async function staleWhileRevalidate(event, request) {
  const shellHit = await caches.open(SHELL_CACHE).then((c) => c.match(request));
  const cache = shellHit ? await caches.open(SHELL_CACHE) : await caches.open(RUNTIME_CACHE);
  const hit = shellHit || (await cache.match(request));
  // no-cache: revalida con el servidor (ETag) en vez de aceptar la copia del caché HTTP del navegador,
  // que en GitHub Pages puede durar 10 min y dejar el shell un ciclo atrasado.
  const net = fetch(request, { cache: 'no-cache' }).then(async (res) => {
    if (res && res.ok) await cache.put(request, res.clone());
    return res;
  }).catch(() => null);
  if (hit) { event.waitUntil(net); return hit; }
  return (await net) || Response.error();
}

async function cacheFirst(request) {
  const cache = await caches.open(ESM_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res && res.ok) await cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.endsWith('.supabase.co')) return; // solo red: nunca cachear API/auth
  // El lector ZXing (escáner) y Open Food Facts siempre van por red, sin caché.
  if (url.hostname === 'esm.sh' && url.pathname.includes('@zxing')) return;
  if (url.hostname === 'esm.sh') { event.respondWith(cacheFirst(req)); return; }
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') { event.respondWith(networkFirstNav(req)); return; }
  event.respondWith(staleWhileRevalidate(event, req));
});
