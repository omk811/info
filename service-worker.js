const CACHE = 'info-shell-v6-0';
const SHELL = [
  './index.html',
  './assets/chat.css?v=6.0',
  './assets/chat.js?v=6.0',
  './assets/upgrade.css?v=6.0',
  './assets/design.css?v=6.0',
  './assets/upgrade.js?v=6.0',
  './assets/ask.css?v=6.0',
  './manifest.webmanifest',
  './assets/app-icon.svg',
  './assets/icon-180.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))));
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith('info-shell-') && k !== CACHE).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  )
);
self.addEventListener('fetch', (e) => {
  const r = e.request,
    u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  const base = new URL('./', self.location.href);
  if (!u.pathname.startsWith(base.pathname)) return;
  const allowed = SHELL.some((p) => new URL(p, base).href === u.href);
  if (
    r.mode === 'navigate' &&
    (u.pathname === base.pathname || u.pathname === base.pathname + 'index.html')
  ) {
    e.respondWith(
      fetch(r).catch(() => caches.open(CACHE).then((c) => c.match(new URL('./index.html', base).href)))
    );
    return;
  }
  if (allowed) e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(r)) || fetch(r)));
});
