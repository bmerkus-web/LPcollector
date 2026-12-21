// Eenvoudige servicewerker: eerst het netwerk, bij geen verbinding de laatst bekende versie.
// Altijd aan de server vragen of er iets nieuws is (cache: 'no-cache'): anders kan de
// browser na een update een nieuwe pagina met oude scripts uit zijn cache combineren.
const CACHE = 'lpcollector-v2';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const naam of await caches.keys()) if (naam !== CACHE) await caches.delete(naam);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then((antwoord) => {
        const kopie = antwoord.clone();
        caches.open(CACHE).then((c) => c.put(e.request, kopie));
        return antwoord;
      })
      .catch(() => caches.match(e.request)),
  );
});
