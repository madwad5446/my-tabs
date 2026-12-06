// Offline support: the app files are cached so the app opens without signal.
// Song data lives in the browser's storage, so songs you have opened still show offline.
const CACHE = 'mytabs-v11';
const FILES = ['./', 'index.html', 'css/styles.css', 'js/chords.js', 'js/seed.js', 'js/popularity.js', 'js/suggestions.js', 'js/store.js', 'js/app.js', 'js/sendbutton.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== 'GET') return; // never cache GitHub API calls
  // network first, so updates you push to GitHub show up; fall back to cache offline
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
