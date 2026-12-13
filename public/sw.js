// Web Transumin kini satu file mandiri; service worker lama dibersihkan
// agar cache PWA versi sebelumnya tidak menahan tampilan lama.
addEventListener('install', () => skipWaiting());
addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) await caches.delete(k);
  await registration.unregister();
  for (const c of await clients.matchAll()) c.navigate(c.url);
})()));
