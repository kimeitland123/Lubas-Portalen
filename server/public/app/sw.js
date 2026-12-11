/* LuBaS APP: tjenestearbeider. Tar vare på selve appen, så den åpner uten nett. Data fra api.php lagres aldri her.
   Meldinger som ikke kommer fram, ligger i appens eget lager på telefonen og sendes av appen når det er nett. */
const KURV = 'lubas-app-v1';
const SKALL = ['./', 'manifest.webmanifest', 'ikon-192.png', 'ikon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(KURV).then(c => c.addAll(SKALL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== KURV).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || /api\.php/.test(u.pathname)) return;
  const scope = new URL(self.registration.scope);
  if (!u.pathname.startsWith(scope.pathname)) return;
  /* Nett først, så den nyeste appen brukes. Uten nett: den lagrede. */
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(KURV).then(c => c.put(e.request.mode === 'navigate' ? './' : e.request, k)); } return r; })
    .catch(() => caches.match(e.request.mode === 'navigate' ? './' : e.request).then(r => r || caches.match('./'))));
});
