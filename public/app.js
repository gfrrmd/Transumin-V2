import { nextDepartures } from './lib/schedule.mjs';
import { positions } from './lib/simulate.mjs';
import { plan, walkGraph, dailyTrips, meters } from './lib/planner.mjs';
const $ = s => document.querySelector(s), view = $('#view');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const OPS = { tj: 'Transjakarta', krl: 'KRL', mrt: 'MRT', lrtj: 'LRT Jakarta', lrtjbd: 'LRT Jabodebek' };
const cache = {}, json = p => cache[p] ??= fetch('data/' + p).then(r => { if (!r.ok) throw new Error(p); return r.json(); }).catch(e => { delete cache[p]; throw e; });
const favs = () => { try { return JSON.parse(localStorage.getItem('favs')) ?? []; } catch { return []; } };
const clock = d => d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
let stations, stops, manifest, timer;

async function load() {
  if (stations) return;
  manifest = await json('manifest.json');
  const lists = await Promise.all(manifest.map(async m => (await json(m.operator + '/stops.json')).map(s => ({ ...s, op: m.operator }))));
  stops = lists.flat(); stations = new Map();
  for (const s of stops) { const k = `${s.op}/${s.name}`; if (!stations.has(k)) stations.set(k, { key: k, name: s.name, op: s.op, stops: [] }); stations.get(k).stops.push(s); }
}
const link = (s, extra = '') => `<a class="row" href="#s/${encodeURIComponent(s.key)}"><span>${esc(s.name)}<small>${OPS[s.op]}</small></span><b>${extra}</b></a>`;

function home() {
  view.innerHTML = `<input id="q" type="search" aria-label="Cari halte atau stasiun"><button id="near">Stasiun di dekat saya</button><div id="out" aria-live="polite"></div>`;
  const q = $('#q'), out = $('#out'), hints = ['Mau ke mana hari ini?', 'Cari halte atau stasiun', 'Temukan transportasi terdekat'];
  let i = 0; q.placeholder = hints[0];
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) timer = setInterval(() => q.placeholder = hints[++i % 3], 3000);
  let lines = [];
  Promise.all(manifest.map(async m => (await json(m.operator + '/routes.json')).map(r => ({ ...r, op: m.operator })))).then(x => { lines = x.flat(); q.oninput(); }).catch(() => {});
  q.oninput = () => {
    const t = q.value.trim().toLowerCase();
    const hit = t.length < 2 ? [] : [...stations.values()].filter(s => s.name.toLowerCase().includes(t)).slice(0, 30);
    const found = t ? lines.filter(r => r.code?.toLowerCase() === t || (t.length > 1 && `${r.code} ${r.name} ${OPS[r.op]}`.toLowerCase().includes(t))).slice(0, 10) : [];
    out.innerHTML = found.map(r => `<a class="row" href="#r/${encodeURIComponent(r.id)}"><span>${esc(r.code)}<small>${esc(r.name)}</small></span><b>${OPS[r.op]}</b></a>`).join('') + hit.map(s => link(s)).join('') || (t.length < 2 ? '' : '<p>Tidak ada yang cocok. Coba nama yang lebih pendek.</p>');
  };
  $('#near').onclick = () => {
    const fail = () => out.innerHTML = '<p>Lokasi tidak bisa dibaca. Cari nama halte atau stasiun di kolom atas.</p>';
    if (!navigator.geolocation) return fail();
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const me = { lat: coords.latitude, lon: coords.longitude };
      const list = [...stations.values()].map(s => [s, Math.min(...s.stops.map(p => meters(me, p)))]).filter(x => x[1] <= 1500).sort((a, b) => a[1] - b[1]).slice(0, 20);
      out.innerHTML = list.map(([s, d]) => link(s, Math.round(d) + ' m')).join('') || '<p>Tidak ada halte dalam 1,5 km.</p>';
    }, fail, { timeout: 10000 });
  };
}
async function feed(op) {
  const [trips, calendar, calendar_dates, routes] = await Promise.all(['trips', 'calendar', 'calendar_dates', 'routes'].map(f => json(`${op}/${f}.json`)));
  return { trips, calendar, calendar_dates, routes };
}
async function station(key) {
  const s = stations.get(key);
  if (!s) return view.innerHTML = '<p>Stasiun tidak ditemukan.</p>';
  view.innerHTML = 'Memuat jadwal…';
  const data = await feed(s.op).catch(() => null);
  if (!data) return view.innerHTML = `<p>Jadwal ${OPS[s.op]} belum tersimpan. Saat online, unduh lewat <a href="#data">Data offline</a>.</p>`;
  const routes = new Map(data.routes.map(r => [r.id, r]));
  if (location.hash !== '#s/' + encodeURIComponent(key)) return;
  const draw = () => {
    const seen = new Set();
    const rows = nextDepartures(data, s.stops.map(p => p.id), new Date(), 500).filter(d => {
      if (d.type !== 'estimated') return true;
      const k = d.route + d.headsign; return !seen.has(k) && seen.add(k);
    }).slice(0, s.op === 'tj' ? 12 : 8).map(d => {
      const r = routes.get(d.route), color = /^[0-9a-f]{6}$/i.test(r?.color) ? '#' + r.color : 'var(--g)';
      const when = d.type !== 'estimated' ? `${d.minutes} mnt<small>${clock(d.at)}, terjadwal</small>`
        : d.minutes > d.headway / 60 ? `mulai ±${clock(d.at)}<small>estimasi</small>` : `tiap ±${Math.round(d.headway / 60)} mnt<small>estimasi</small>`;
      return `<a class="row" href="#r/${encodeURIComponent(d.route)}" style="--c:${color}"><span>${esc(r?.code)}<small>${esc(d.headsign)}</small></span><b>${when}</b></a>`;
    }).join('');
    const on = favs().includes(key), m = manifest.find(x => x.operator === s.op);
    view.innerHTML = `<h1>${esc(s.name)}</h1><button id="fav">${on ? 'Hapus dari favorit' : 'Simpan ke favorit'}</button><h2>Keberangkatan berikutnya</h2>${rows || '<p>Tidak ada keberangkatan terjadwal sampai besok.</p>'}<small>${OPS[s.op]}, sumber ${esc(m.source)}. Data diproses ${esc(m.generated.slice(0, 10))}. Bukan posisi langsung.</small>`;
    $('#fav').onclick = () => { try { localStorage.setItem('favs', JSON.stringify(on ? favs().filter(k => k !== key) : [...favs(), key])); } catch {} draw(); };
  };
  draw(); timer = setInterval(draw, 30000);
}
async function line(id) {
  const op = id.split(':')[0];
  view.textContent = 'Memuat rute…';
  const data = await feed(op), r = data.routes.find(x => x.id === id);
  if (location.hash !== '#r/' + encodeURIComponent(id)) return;
  if (!r) return view.textContent = 'Rute tidak ditemukan.';
  const patterns = new Map();
  for (const t of data.trips.filter(t => t.route === id)) {
    const k = t.stops.map(s => s[0]).join();
    if (!patterns.has(k)) patterns.set(k, []);
    patterns.get(k).push(t);
  }
  const list = [...patterns.values()].sort((a, b) => b.length - a.length), name = new Map(stops.map(s => [s.id, s.name]));
  const color = /^[0-9a-f]{6}$/i.test(r.color) ? '#' + r.color : 'var(--g)';
  const t = s => new Date(s * 1000).toISOString().slice(11, 16);
  const days = [['monday','Sen'],['tuesday','Sel'],['wednesday','Rab'],['thursday','Kam'],['friday','Jum'],['saturday','Sab'],['sunday','Min']];
  view.innerHTML = `<h1>${esc(r.code)} ${esc(r.name)}</h1><button id="fav"></button><select id="dir" aria-label="Arah dan pola">${list.map((p, i) => `<option value="${i}">${esc(name.get(p[0].stops[0][0]))} ke ${esc(name.get(p[0].stops.at(-1)[0]))} (${p[0].stops.length} stop, ${esc([...new Set(p.map(x => x.service))].join(', '))})</option>`).join('')}</select><div id="info"></div><p><strong>Estimasi, bukan posisi GPS</strong><small id="sim" aria-live="polite"></small></p><ol id="line" style="--c:${color}"></ol>`;
  const key = 'r/' + id, fav = $('#fav');
  const label = () => fav.textContent = favs().includes(key) ? 'Hapus dari favorit' : 'Simpan ke favorit';
  fav.onclick = () => { try { localStorage.setItem('favs', JSON.stringify(favs().includes(key) ? favs().filter(k => k !== key) : [...favs(), key])); } catch {} label(); };
  label();
  let pattern;
  const move = () => {
    const buses = positions(pattern, data.calendar, data.calendar_dates);
    document.querySelectorAll('.bus').forEach(e => e.remove());
    for (const b of buses) $('#line').children[b.index].insertAdjacentHTML('beforeend', `<i class="bus" style="top:${b.progress * 100}%"></i>`);
    $('#sim').textContent = !buses.length ? 'Tidak ada perjalanan terjadwal saat ini.' : buses[0].headway ? `${buses.length} penanda. Berdasarkan headway, hanya menggambarkan jarak antarkendaraan.` : `${buses.length} perjalanan sedang berjalan menurut jadwal.`;
  };
  const draw = () => {
    pattern = list[$('#dir').value];
    const first = pattern[0];
    const times = pattern.flatMap(x => x.frequencies.length ? x.frequencies.flatMap(f => [f[0], f[1]]) : [x.stops[0][2]]).filter(x => x !== null);
    const cal = data.calendar.filter(c => pattern.some(x => x.service === c.service_id));
    $('#info').innerHTML = `<p>Jam layanan ${t(Math.min(...times))}–${t(Math.max(...times))}<small>Hari: ${days.filter(([d]) => cal.some(c => c[d] === '1')).map(d => d[1]).join(', ')}. Lama perjalanan ±${Math.round((first.stops.at(-1)[1] - first.stops[0][2]) / 60)} mnt. Gabungan semua kalender untuk pola ini.</small></p>`;
    $('#line').innerHTML = first.stops.map(s => `<li>${esc(name.get(s[0]))}<small>${esc(s[0].split(':')[1])}</small></li>`).join('');
    move();
  };
  $('#dir').onchange = draw; draw(); timer = setInterval(move, 5000);
}
function planner() {
  const names = [...new Set(stops.map(s => s.name))];
  view.innerHTML = `<h1>Rencanakan perjalanan</h1><input id="a" list="n" placeholder="Dari" aria-label="Dari"><input id="b" list="n" placeholder="Ke" aria-label="Ke"><datalist id="n">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist><button id="go">Cari rute</button><div id="out" aria-live="polite"></div>`;
  $('#go').onclick = async () => {
    const out = $('#out'), find = v => stops.filter(s => s.name.toLowerCase() === v.trim().toLowerCase()).map(s => s.id);
    const from = find($('#a').value), to = find($('#b').value);
    if (!from.length || !to.length) return out.textContent = 'Pilih asal dan tujuan dari daftar saran.';
    out.textContent = 'Menghitung…';
    try {
      const got = await Promise.allSettled(manifest.map(m => feed(m.operator)));
      const feeds = got.filter(g => g.status === 'fulfilled').map(g => g.value);
      const missing = manifest.filter((m, i) => got[i].status === 'rejected').map(m => OPS[m.operator]);
      if (!feeds.length) throw new Error('kosong');
      const local = new Date(Date.now() + 7 * 3600e3), ymd = d => d.toISOString().slice(0, 10).replaceAll('-', '');
      const now = local.getUTCHours() * 3600 + local.getUTCMinutes() * 60;
      const res = plan(dailyTrips(feeds, ymd(local), ymd(new Date(local - 86400e3))), walkGraph(stops), from, to, now);
      const name = new Map(stops.map(s => [s.id, s.name])), code = new Map(feeds.flatMap(f => f.routes.map(r => [r.id, r.code])));
      const t = s => new Date(Math.round(s) * 1000).toISOString().slice(11, 16);
      out.innerHTML = res.reverse().map(r => `<h2>${Math.round(r.duration / 60)} mnt, tiba ${t(r.arrival)}, ${Math.max(r.transfers, 0)} transfer</h2>` + r.legs.map(l =>
        `<div class="row"><span>${l.mode === 'walk' ? 'Jalan kaki' : OPS[l.route.split(':')[0]] + ' ' + esc(code.get(l.route))}<small>${esc(name.get(l.from))} ke ${esc(name.get(l.to))}</small></span><b>${t(l.dep)}–${t(l.arr)}<small>${l.estimated ? 'estimasi' : 'terjadwal'}</small></b></div>`).join('')).join('') || 'Tidak ada rute dari jadwal saat ini.';
      if (missing.length) out.insertAdjacentHTML('afterbegin', `<p><strong>Hasil tidak lengkap.</strong> Jadwal belum tersimpan: ${missing.join(', ')}.</p>`);
    } catch { out.textContent = 'Jadwal belum tersimpan dan jaringan tidak tersedia. Coba lagi saat online.'; }
  };
}
const FILES = ['stops', 'routes', 'trips', 'calendar', 'calendar_dates'];
async function offline() {
  if (!('caches' in window)) return view.textContent = 'Browser ini tidak mendukung penyimpanan offline.';
  const store = await caches.open('transumin-data');
  const have = new Set(await Promise.all(manifest.map(async m => (await store.match(`data/${m.operator}/trips.json`)) ? m.operator : null)));
  if (location.hash !== '#data') return;
  view.innerHTML = `<h1>Data offline</h1>${manifest.map(m => `<label class="row"><span>${OPS[m.operator]}<small>Diproses ${esc(m.generated.slice(0, 10))}. ${have.has(m.operator) ? 'Sudah tersimpan' : 'Belum tersimpan'}</small></span><input type="checkbox" value="${m.operator}" checked></label>`).join('')}<p></p><button id="save">Unduh pilihan</button><button id="del">Hapus data unduhan</button><p id="msg" aria-live="polite"></p><small>Tanpa internet, jadwal memakai salinan ini dan bisa sudah usang.</small>`;
  $('#save').onclick = async () => {
    const ops = [...view.querySelectorAll('input:checked')].map(i => i.value), msg = $('#msg');
    if (!ops.length) return msg.textContent = 'Pilih minimal satu moda.';
    msg.textContent = 'Mengunduh…';
    try {
      await store.addAll(['data/manifest.json', ...ops.flatMap(op => FILES.map(f => `data/${op}/${f}.json`))]);
      await offline(); $('#msg').textContent = 'Unduhan tersimpan.';
    } catch { msg.textContent = 'Unduhan gagal. Periksa koneksi dan ruang penyimpanan, lalu coba lagi.'; }
  };
  $('#del').onclick = async () => {
    for (const op of manifest.map(m => m.operator)) for (const f of ['trips', 'calendar', 'calendar_dates']) await store.delete(`data/${op}/${f}.json`);
    await offline(); $('#msg').textContent = 'Jadwal unduhan dihapus.';
  };
}
async function route() {
  clearInterval(timer);
  try {
    await load();
    const h = location.hash.slice(1);
    if (h.startsWith('s/')) await station(decodeURIComponent(h.slice(2)));
    else if (h.startsWith('r/')) await line(decodeURIComponent(h.slice(2)));
    else if (h === 'rute') planner();
    else if (h === 'data') await offline();
    else if (h === 'favorit') view.innerHTML = '<h1>Favorit</h1>' + (favs().map(k => stations.get(k)).filter(Boolean).map(s => link(s)).join('') + favs().filter(k => k.startsWith('r/')).map(k => `<a class="row" href="#r/${encodeURIComponent(k.slice(2))}"><span>Rute ${esc(k.split(':')[1])}<small>${OPS[k.slice(2).split(':')[0]]}</small></span></a>`).join('') || '<p>Belum ada. Buka stasiun atau rute lalu pilih Simpan ke favorit.</p>');
    else home();
  } catch { view.innerHTML = '<p>Data gagal dimuat. Periksa koneksi lalu muat ulang.</p>'; }
}
const net = () => $('#net').textContent = navigator.onLine ? '' : 'Offline, memakai data tersimpan';
addEventListener('online', net); addEventListener('offline', net); net();
addEventListener('hashchange', route); route();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
