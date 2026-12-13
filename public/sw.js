const V = 'transumin-v10', DATA = 'transumin-data';
const SHELL = ['./', 'app.css', 'app.js', 'lib/schedule.mjs', 'lib/planner.mjs', 'lib/simulate.mjs', 'lib/search.mjs', 'lib/fare.mjs', 'lib/icons.mjs', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
addEventListener('install', e => e.waitUntil((async () => {
  await (await caches.open(V)).addAll(SHELL);
  // Daftar stop dan rute disimpan sejak awal agar pencarian jalan offline.
  // Ini best-effort: kegagalan precache data tidak boleh menggagalkan
  // instalasi service worker; data tetap bisa diunduh manual dari aplikasi.
  try {
    const data = await caches.open(DATA), res = await fetch('data/manifest.json');
    if (res.ok) {
      await data.put('data/manifest.json', res.clone());
      await data.addAll((await res.json()).flatMap(m => [`data/${m.operator}/stops.json`, `data/${m.operator}/routes.json`]));
    }
  } catch { /* offline saat instalasi: shell tetap terpasang */ }
  await skipWaiting();
})()));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V && x !== DATA).map(x => caches.delete(x)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const name = url.pathname.includes('/data/') ? DATA : V;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(name).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(async () => {
    const hit = await caches.match(e.request, { ignoreVary: true });
    if (hit) return hit;
    // navigasi offline ke rute hash mana pun dilayani shell yang tersimpan
    if (e.request.mode === 'navigate') return (await caches.match('./', { ignoreVary: true })) ?? Response.error();
    return Response.error();
  }));
});
