// Permite abrir la app instalada aunque falte cobertura. Siempre se intenta antes
// la red, asi que cada version nueva llega sola; la copia guardada solo se usa si
// la red falla. Los precios del Ministerio no pasan por aqui: nunca se guardan.
const COPIA = 'gasolineras-1';
// La version va en la direccion, asi que esta libreria no puede quedarse vieja.
const MAPA = 'https://unpkg.com/maplibre-gl@';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const c of await caches.keys()) if (c.startsWith('gasolineras-') && c !== COPIA) await caches.delete(c);
  await self.clients.claim();
})()));

async function guardar(peticion, respuesta) {
  if (!respuesta.ok) return;
  const copia = respuesta.clone();
  await (await caches.open(COPIA)).put(peticion, copia);
}

// Con muy mala señal no se espera a la red mas de PACIENCIA si ya hay una copia.
const PACIENCIA = 5000;
async function primeroRed(e) {
  const red = fetch(e.request).then((r) => {
    e.waitUntil(guardar(e.request, r.clone()).catch(() => {}));
    return r;
  });
  const copia = await caches.match(e.request, { ignoreSearch: e.request.mode === 'navigate' });
  if (!copia) return red;
  e.waitUntil(red.catch(() => {}));
  const tarde = new Promise((ok) => setTimeout(ok, PACIENCIA, copia));
  return Promise.race([red.then((r) => (r.ok ? r : copia), () => copia), tarde]);
}

async function primeroCopia(e) {
  const c = await caches.match(e.request);
  if (c) return c;
  const r = await fetch(e.request);
  e.waitUntil(guardar(e.request, r.clone()).catch(() => {}));
  return r;
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  if (e.request.url.startsWith(self.registration.scope)) e.respondWith(primeroRed(e));
  else if (e.request.url.startsWith(MAPA)) e.respondWith(primeroCopia(e));
});
