import { nextDepartures, dayRange } from './lib/schedule.mjs';
import { positions } from './lib/simulate.mjs';
import { search } from './lib/search.mjs';
import { journeyFare, formatFare } from './lib/fare.mjs';
import { plan, walkGraph, dailyTrips, meters } from './lib/planner.mjs';
import { icon } from './lib/icons.mjs';
const $ = s => document.querySelector(s), view = $('#view');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const OPS = { tj: 'Transjakarta', krl: 'KRL', mrt: 'MRT', lrtj: 'LRT Jakarta', lrtjbd: 'LRT Jabodebek' };
const modeIcon = op => op === 'tj' ? 'bus' : op === 'krl' ? 'train' : 'tram';
const hex = c => /^[0-9a-f]{6}$/i.test(c ?? '') ? '#' + c : null;
const badge = r => {
  const bg = hex(r?.color) ?? 'var(--g)';
  let fg = hex(r?.textColor);
  if (!fg && hex(r?.color)) { const n = parseInt(r.color, 16), lum = (.299 * (n >> 16) + .587 * (n >> 8 & 255) + .114 * (n & 255)) / 255; fg = lum > .62 ? '#12211a' : '#fff'; }
  return `<span class="badge" style="--c:${bg};--ct:${fg ?? '#fff'}">${esc(r?.code ?? '?')}</span>`;
};
const loading = text => `<div class="loading">${icon('route', 'ic ic-lg')}<span>${text}</span><span class="track"></span></div>`;
const empty = (ic, text) => `<div class="empty">${icon(ic)}<p>${text}</p></div>`;
const NAV = [['home', 'search', 'Cari'], ['rute', 'route', 'Rute'], ['moda', 'compass', 'Moda'], ['favorit', 'star', 'Favorit'], ['data', 'gear', 'Lainnya']];
function paintNav() {
  const h = location.hash.slice(1);
  const active = h === 'rute' ? 'rute' : h.startsWith('moda') ? 'moda' : h === 'favorit' ? 'favorit' : h === 'data' ? 'data' : 'home';
  document.querySelectorAll('nav a').forEach(a => {
    const [key, ic, label] = NAV.find(n => n[0] === a.dataset.nav);
    a.innerHTML = icon(key === active && ['route', 'compass', 'star'].includes(ic) ? ic + 'Fill' : ic) + `<span>${label}</span>`;
    if (key === active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}
const cache = {}, json = p => cache[p] ??= fetch('data/' + p).then(r => { if (!r.ok) throw new Error(p); return r.json(); }).catch(e => { delete cache[p]; throw e; });
const favs = () => { try { return JSON.parse(localStorage.getItem('favs')) ?? []; } catch { return []; } };
const clock = d => d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
let stations, stops, manifest, timer;
const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const seen = key => set('recent', [key, ...get('recent', []).filter(k => k !== key)].slice(0, 8));
const theme = () => document.documentElement.dataset.theme = get('theme', 'auto');
theme();
const item = (k, i = 0) => k.startsWith('r/') ? `<a class="row" style="--i:${i}" href="#r/${encodeURIComponent(k.slice(2))}"><span class="tile">${icon(modeIcon(k.slice(2).split(':')[0]))}</span><span>Rute ${esc(k.split(':')[1])}<small>${OPS[k.slice(2).split(':')[0]]}</small></span>${icon('caret', 'ic caret')}</a>` : stations.has(k) ? link(stations.get(k), '', i) : '';
const section = (title, keys, ic = 'star') => { const rows = keys.map(item).join(''); return rows && `<h2>${icon(ic)}${title}</h2>${rows}`; };

async function load() {
  if (stations) return;
  manifest = await json('manifest.json');
  const lists = await Promise.all(manifest.map(async m => (await json(m.operator + '/stops.json')).map(s => ({ ...s, op: m.operator }))));
  stops = lists.flat(); stations = new Map();
  for (const s of stops) { const k = `${s.op}/${s.name}`; if (!stations.has(k)) stations.set(k, { key: k, name: s.name, op: s.op, stops: [] }); stations.get(k).stops.push(s); }
}
const link = (s, extra = '', i = 0) => `<a class="row" style="--i:${i}" href="#s/${encodeURIComponent(s.key)}"><span class="tile">${icon(modeIcon(s.op))}</span><span>${esc(s.name)}<small>${OPS[s.op]}</small></span>${extra ? `<b>${extra}</b>` : ''}${icon('caret', 'ic caret')}</a>`;

function home() {
  view.innerHTML = `<button id="open" aria-label="Cari halte, stasiun, atau rute">${icon('search')}<span id="hint"></span>${icon('caret', 'ic caret')}</button><dialog id="search" aria-label="Pencarian"><div class="bar"><span class="field">${icon('search')}<input id="q" type="search" aria-label="Cari halte, stasiun, atau rute" placeholder="Nama stasiun atau kode rute" autofocus></span><button id="close" class="ghost">${icon('x')}Tutup</button></div><div id="hits" aria-live="polite"></div></dialog><button id="near">${icon('nav')}Stasiun di dekat saya</button><select id="radius" aria-label="Radius"><option value="500">Radius 500 m</option><option value="1000">Radius 1 km</option><option value="1500" selected>Radius 1,5 km</option><option value="3000">Radius 3 km</option></select><select id="mode" aria-label="Moda"><option value="">Semua moda</option>${Object.entries(OPS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select><div id="out" aria-live="polite"></div><div id="mine">${section('Stasiun utama', [get('home', '')], 'home')}${section('Favorit', favs(), 'star')}${section('Terakhir dilihat', get('recent', []), 'clock')}</div><h2>${icon('compass')}Moda</h2><div class="chips">${MODES.map((m, i) => m[1] ? `<a style="--i:${i}" href="#moda/${i}">${icon(MODE_ICONS[i])}${m[0]}</a>` : `<span style="--i:${i}">${icon(MODE_ICONS[i])}${m[0]}<small>belum ada data</small></span>`).join('')}</div><h2>${icon('warning')}Info gangguan</h2><div class="note">${icon('info')}<p><small>Belum ada data gangguan langsung yang terverifikasi di aplikasi ini, jadi tidak ada peringatan yang dikarang. Periksa pengumuman resmi operator sebelum berangkat:</small></p></div><div class="chips">${manifest.filter(m => m.agency?.url).map(m => `<a href="${esc(m.agency.url)}" target="_blank" rel="noopener">${OPS[m.operator]}</a>`).join('')}</div>`;
  const q = $('#q'), out = $('#out'), hits = $('#hits'), hint = $('#hint'), box = $('#search');
  const hints = ['Mau ke mana hari ini?', 'Cari halte atau stasiun', 'Temukan transportasi terdekat'];
  let i = 0; hint.textContent = hints[0];
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) timer = setInterval(() => {
    hint.textContent = hints[++i % 3];
    hint.animate([{ transform: 'translateY(100%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 350, easing: 'ease-out' });
  }, 3000);
  $('#open').onclick = () => { box.showModal(); q.focus(); };
  $('#close').onclick = () => box.close();
  hits.onclick = e => { if (e.target.closest('a')) box.close(); };
  let lines = [];
  Promise.all(manifest.map(async m => (await json(m.operator + '/routes.json')).map(r => ({ ...r, op: m.operator })))).then(x => { lines = x.flat(); q.oninput(); }).catch(() => {});
  q.oninput = () => {
    const t = q.value.trim().toLowerCase();
    const hit = t.length < 2 ? [] : search([...stations.values()], t, x => `${x.name} ${OPS[x.op]}`);
    const exact = lines.filter(r => r.code?.toLowerCase() === t);
    const found = t.length < 2 ? exact : [...new Set([...exact, ...search(lines, t, r => `${r.code} ${r.name} ${OPS[r.op]}`, 10)])];
    const row = (r, i = 0) => `<a class="row" style="--i:${i}" href="#r/${encodeURIComponent(r.id)}">${badge(r)}<span>${esc(r.name)}<small>${OPS[r.op]}</small></span>${icon('caret', 'ic caret')}</a>`;
    // kode rute persis dulu, lalu stasiun, lalu rute lain
    hits.innerHTML = exact.map(row).join('') + hit.map((s, i) => link(s, '', i)).join('') + found.filter(r => !exact.includes(r)).map(row).join('') || (t.length < 2 ? empty('search', 'Ketik nama stasiun, halte, atau kode rute.') : empty('search', 'Tidak ada yang cocok. Coba nama yang lebih pendek.'));
  };
  let me = null;
  const drawNear = () => {
    if (!me) return;
    const radius = +$('#radius').value, mode = $('#mode').value;
    const list = [...stations.values()].filter(s => !mode || s.op === mode).map(s => [s, Math.min(...s.stops.map(p => meters(me, p)))]).filter(x => x[1] <= radius).sort((a, b) => a[1] - b[1]).slice(0, 20);
    out.innerHTML = list.map(([s, d], i) => link(s, d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1).replace('.', ',') + ' km', i)).join('') || empty('pin', 'Tidak ada halte dalam radius ini. Perbesar radius atau ganti moda.');
  };
  $('#radius').onchange = drawNear;
  $('#mode').onchange = drawNear;
  $('#near').onclick = () => {
    const fail = () => {
      out.innerHTML = `<div class="note">${icon('warning')}<p>Lokasi tidak bisa dibaca. Cari nama halte atau stasiun secara manual:</p></div><button id="manual" class="ghost">${icon('search')}Cari manual</button>`;
      $('#manual').onclick = () => { box.showModal(); q.focus(); };
    };
    if (!navigator.geolocation) return fail();
    out.textContent = 'Membaca lokasi…';
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      me = { lat: coords.latitude, lon: coords.longitude };
      drawNear();
    }, fail, { timeout: 10000 });
  };
}
async function feed(op) {
  const keys = ['trips', 'calendar', 'calendar_dates', 'routes', 'fare_attributes', 'fare_rules'];
  const values = await Promise.all(keys.map(f => json(`${op}/${f}.json`)));
  // transfers opsional: cache offline versi lama belum tentu memilikinya
  const transfers = await json(`${op}/transfers.json`).catch(() => []);
  return { op, transfers, ...Object.fromEntries(keys.map((k, i) => [k, values[i]])) };
}
async function station(key) {
  const s = stations.get(key);
  if (!s) return view.innerHTML = empty('pin', 'Stasiun tidak ditemukan.');
  seen(key);
  view.innerHTML = loading('Memuat jadwal…');
  const data = await feed(s.op).catch(() => null);
  if (!data) return view.innerHTML = `<p>Jadwal ${OPS[s.op]} belum tersimpan. Saat online, unduh lewat <a href="#data">Data offline</a>.</p>`;
  const routes = new Map(data.routes.map(r => [r.id, r]));
  if (location.hash !== '#s/' + encodeURIComponent(key)) return;
  const ids = s.stops.map(p => p.id), idSet = new Set(ids);
  const served = [...new Set(data.trips.filter(t => t.stops.some(x => idSet.has(x[0]))).map(t => t.route))].map(id => routes.get(id)).filter(Boolean);
  const local = new Date(Date.now() + 7 * 3600e3), today = local.toISOString().slice(0, 10).replaceAll('-', '');
  const range = dayRange(data, ids, today);
  const hhmm = sec => new Date((sec % 86400) * 1000).toISOString().slice(11, 16);
  const first = s.stops[0];
  // aksesibilitas hanya dari field wheelchair_boarding GTFS: 1 bisa, 2 tidak, selain itu tidak diketahui
  const wheel = s.stops.map(p => p.wheelchair).filter(v => v === 1 || v === 2);
  const access = !wheel.length ? 'Fasilitas aksesibilitas: tidak tersedia di data.'
    : wheel.includes(1) && wheel.includes(2) ? 'Akses kursi roda: sebagian titik tercatat bisa diakses, sebagian tidak (data GTFS operator).'
    : wheel.includes(1) ? 'Akses kursi roda: tercatat bisa diakses (data GTFS operator).'
    : 'Akses kursi roda: tercatat tidak bisa diakses (data GTFS operator).';
  // sambungan terdekat: grup stasiun lain dalam 400 m, jarak garis lurus (estimasi, akses belum diverifikasi)
  const near = [...stations.values()].filter(x => x.key !== key)
    .map(x => [x, Math.min(...x.stops.flatMap(a => s.stops.map(b => meters(a, b))))])
    .filter(x => x[1] <= 400).sort((a, b) => a[1] - b[1]).slice(0, 8);
  const m = manifest.find(x => x.operator === s.op);
  view.innerHTML = `<div class="hero"><span class="tile">${icon(modeIcon(s.op))}</span><span><h1>${esc(s.name)}</h1><small>${OPS[s.op]}${m.agency?.name ? ' · ' + esc(m.agency.name) : ''} · ${first.lat.toFixed(5)}, ${first.lon.toFixed(5)}</small></span></div>
  <div class="actions"><button id="fav" class="ghost"></button><button id="home" class="ghost"></button></div>
  <div class="actions"><button id="from">${icon('route')}Rencanakan dari sini</button><button id="to" class="ghost">${icon('pin')}Rencanakan ke sini</button></div>
  <h2>${icon('clock')}Keberangkatan berikutnya</h2><div id="deps" aria-live="polite"></div>
  ${range ? `<p><small>Hari ini berangkat pertama ${hhmm(range.first)}, terakhir ${hhmm(range.last)} menurut jadwal${range.last >= 86400 ? ' (lewat tengah malam)' : ''}.</small></p>` : '<p><small>Tidak ada layanan terjadwal hari ini.</small></p>'}
  <h2>${icon('list')}Rute yang melayani</h2>${served.map((r, i) => `<a class="row" style="--i:${i}" href="#r/${encodeURIComponent(r.id)}">${badge(r)}<span>${esc(r.name)}<small>${OPS[s.op]}</small></span>${icon('caret', 'ic caret')}</a>`).join('') || empty('list', 'Tidak ada rute yang berhenti di sini menurut data.')}
  ${near.length ? `<h2>${icon('walk')}Sambungan terdekat</h2><p><small>Jarak garis lurus, estimasi. Akses jalan sebenarnya belum diverifikasi; ini bukan klaim interchange resmi.</small></p>${near.map(([x, d], i) => link(x, Math.round(d) + ' m', i)).join('')}` : ''}
  <h2>${icon('info')}Info stasiun</h2><p>${icon('wheelchair')} <small style="display:inline">${access}</small><br><small>ID stop: ${ids.map(id => esc(id.split(':')[1])).join(', ')}${s.stops.some(p => p.code) ? '<br>Kode stop: ' + s.stops.filter(p => p.code).map(p => esc(p.code)).join(', ') : ''}<br>Sumber data: ${esc(m.source)}${m.version ? ' (' + esc(m.version) + ')' : ''}, diproses ${esc(m.generated.slice(0, 10))}. Bukan posisi langsung.</small></p>`;
  const favBtn = $('#fav'), homeBtn = $('#home');
  const labels = () => {
    const on = favs().includes(key);
    favBtn.innerHTML = icon(on ? 'starFill' : 'star') + (on ? 'Hapus dari favorit' : 'Simpan ke favorit');
    homeBtn.innerHTML = icon('home') + (get('home', '') === key ? 'Lepas stasiun utama' : 'Jadikan stasiun utama');
  };
  favBtn.onclick = () => { set('favs', favs().includes(key) ? favs().filter(k => k !== key) : [...favs(), key]); labels(); };
  homeBtn.onclick = () => { set('home', get('home', '') === key ? '' : key); labels(); };
  labels();
  $('#from').onclick = () => { set('planFrom', s.name); location.hash = '#rute'; };
  $('#to').onclick = () => { set('planTo', s.name); location.hash = '#rute'; };
  // hanya daftar keberangkatan yang digambar ulang tiap 30 detik,
  // agar posisi scroll dan fokus tombol tidak hilang
  const draw = () => {
    const seenEst = new Set();
    const rows = nextDepartures(data, ids, new Date(), 500).filter(d => {
      if (d.type !== 'estimated') return true;
      const k = d.route + d.headsign; return !seenEst.has(k) && seenEst.add(k);
    }).slice(0, s.op === 'tj' ? 12 : 8).map((d, i) => {
      const r = routes.get(d.route);
      const when = d.type !== 'estimated' ? `${d.minutes} mnt<small>${clock(d.at)}, terjadwal</small>`
        : d.minutes > d.headway / 60 ? `mulai ±${clock(d.at)}<small>estimasi</small>` : `tiap ±${Math.round(d.headway / 60)} mnt<small>estimasi</small>`;
      const trip = s.op === 'krl' && d.tripName ? ` · KA ${esc(d.tripName)}` : '';
      return `<a class="row" style="--i:${i}" href="#r/${encodeURIComponent(d.route)}">${badge(r)}<span>${esc(d.headsign)}${trip}<small>${OPS[s.op]}</small></span><b>${when}</b></a>`;
    }).join('');
    $('#deps').innerHTML = rows || empty('clock', 'Tidak ada keberangkatan terjadwal sampai besok.');
  };
  draw(); timer = setInterval(draw, 30000);
}
async function line(id) {
  const op = id.split(':')[0];
  view.innerHTML = loading('Memuat rute…');
  const data = await feed(op), r = data.routes.find(x => x.id === id);
  if (location.hash !== '#r/' + encodeURIComponent(id)) return;
  if (!r) return view.innerHTML = empty('route', 'Rute tidak ditemukan.');
  const patterns = new Map();
  for (const t of data.trips.filter(t => t.route === id)) {
    const k = t.stops.map(s => s[0]).join();
    if (!patterns.has(k)) patterns.set(k, []);
    patterns.get(k).push(t);
  }
  const list = [...patterns.values()].sort((a, b) => b.length - a.length), name = new Map(stops.map(s => [s.id, s.name])), groupOf = new Map(stops.map(s => [s.id, `${s.op}/${s.name}`]));
  const color = /^[0-9a-f]{6}$/i.test(r.color) ? '#' + r.color : 'var(--g)';
  const t = s => new Date(s * 1000).toISOString().slice(11, 16);
  const days = [['monday','Sen'],['tuesday','Sel'],['wednesday','Rab'],['thursday','Kam'],['friday','Jum'],['saturday','Sab'],['sunday','Min']];
  const heroBg = hex(r.color) && parseInt(r.color, 16) ? (() => { const n = parseInt(r.color, 16), lum = (.299 * (n >> 16) + .587 * (n >> 8 & 255) + .114 * (n & 255)) / 255; return lum < .62 ? ` style="background:${hex(r.color)}"` : ''; })() : '';
  view.innerHTML = `<div class="hero"${heroBg}><span class="tile">${icon(modeIcon(op))}</span><span><h1>${esc(r.code)}</h1><small>${esc(r.name)} · ${OPS[op]}</small></span></div><button id="fav" class="ghost"></button><select id="dir" aria-label="Arah dan pola">${list.map((p, i) => `<option value="${i}">${esc(name.get(p[0].stops[0][0]))} ke ${esc(name.get(p[0].stops.at(-1)[0]))} (${p[0].stops.length} stop, ${esc([...new Set(p.map(x => x.service))].join(', '))})</option>`).join('')}</select><div id="info"></div><p id="fare"></p><div class="note">${icon('info')}<p><strong>Simulasi berdasarkan jadwal — estimasi, bukan posisi GPS</strong><small id="sim" aria-live="polite"></small></p></div><ol id="line" style="--c:${color}"></ol>`;
  const key = 'r/' + id, fav = $('#fav');
  seen(key);
  const label = () => { const on = favs().includes(key); fav.innerHTML = icon(on ? 'starFill' : 'star') + (on ? 'Hapus dari favorit' : 'Simpan ke favorit'); };
  fav.onclick = () => { try { localStorage.setItem('favs', JSON.stringify(favs().includes(key) ? favs().filter(k => k !== key) : [...favs(), key])); } catch {} label(); };
  label();
  const prices = data.fare_rules.filter(f => !f.route_id || f.route_id === id.slice(op.length + 1)).map(f => +data.fare_attributes.find(a => a.fare_id === f.fare_id)?.price).filter(Number.isFinite);
  $('#fare').innerHTML = icon('ticket') + ' ' + esc(formatFare(prices.length ? { min: Math.min(...prices), max: Math.max(...prices) } : null));
  let pattern;
  const move = () => {
    const buses = positions(pattern, data.calendar, data.calendar_dates);
    const lineEl = $('#line'), marks = [...lineEl.querySelectorAll('.bus')];
    while (marks.length > buses.length) marks.pop().remove();
    buses.forEach((b, i) => {
      let mark = marks[i];
      if (!mark) { mark = document.createElement('i'); mark.className = 'bus'; mark.innerHTML = icon(modeIcon(op)); mark.style.top = '0%'; }
      const cell = lineEl.children[b.index];
      if (mark.parentElement !== cell) cell.appendChild(mark);
      // frame berikutnya agar perubahan top benar-benar ditransisikan browser
      requestAnimationFrame(() => mark.style.top = (b.progress * 100) + '%');
    });
    $('#sim').textContent = !buses.length ? 'Tidak ada perjalanan terjadwal saat ini.' : buses[0].headway ? `${buses.length} penanda. Berdasarkan headway, hanya menggambarkan jarak antarkendaraan.` : `${buses.length} perjalanan sedang berjalan menurut jadwal.`;
  };
  const draw = () => {
    pattern = list[$('#dir').value];
    const first = pattern[0];
    const times = pattern.flatMap(x => x.frequencies.length
      ? x.frequencies.flatMap(([a, b, h]) => h > 0 && b > a ? [a, a + Math.floor((b - 1 - a) / h) * h] : [a])
      : [x.stops[0][2]]).filter(x => x !== null);
    const cal = data.calendar.filter(c => pattern.some(x => x.service === c.service_id));
    $('#info').innerHTML = `<p>${icon('clock')} <strong>Jam layanan ${t(Math.min(...times))}–${t(Math.max(...times))}</strong><small>Hari: ${days.filter(([d]) => cal.some(c => c[d] === '1')).map(d => d[1]).join(', ')}. Lama perjalanan ±${Math.round((first.stops.at(-1)[1] - first.stops[0][2]) / 60)} mnt. Gabungan semua kalender untuk pola ini.</small></p>`;
    $('#line').innerHTML = first.stops.map((s, i) => `<li style="--i:${i}"><a href="#s/${encodeURIComponent(groupOf.get(s[0]) ?? '')}">${esc(name.get(s[0]))}</a><small>${esc(s[0].split(':')[1])}</small></li>`).join('');
    move();
  };
  $('#dir').onchange = draw; draw(); timer = setInterval(move, 5000);
}
function planner() {
  const names = [...new Set(stops.map(s => s.name))];
  const wibNow = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 16);
  view.innerHTML = `<h1>${icon('route', 'ic ic-lg')} Rencanakan perjalanan</h1><label><small>${icon('pin')} Dari</small><input id="a" list="n" placeholder="Stasiun atau halte asal" aria-label="Dari"></label><button id="swap" type="button" class="ghost">${icon('swap')}Tukar asal dan tujuan</button><label><small>${icon('flag')} Ke</small><input id="b" list="n" placeholder="Stasiun atau halte tujuan" aria-label="Ke"></label><label><small>${icon('clock')} Waktu berangkat (WIB)</small><input id="when" type="datetime-local" value="${wibNow}"></label><button id="me" class="ghost">${icon('nav')}Berangkat dari lokasi saya</button><datalist id="n">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist><button id="go">${icon('search')}Cari rute</button><div id="out" aria-live="polite"></div>`;
  // jalan pintas dari halaman stasiun: "Rencanakan dari/ke sini"
  if (get('planFrom', '')) { $('#a').value = get('planFrom', ''); set('planFrom', ''); }
  if (get('planTo', '')) { $('#b').value = get('planTo', ''); set('planTo', ''); }
  $('#swap').onclick = () => { const a = $('#a'); [a.value, $('#b').value] = [$('#b').value, a.value]; here = null; };
  let here = null;
  $('#a').oninput = () => here = null;
  $('#me').onclick = () => {
    const out = $('#out'), fail = () => out.textContent = 'Lokasi tidak bisa dibaca. Ketik nama asal secara manual.';
    if (!navigator.geolocation) return fail();
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const me = { lat: coords.latitude, lon: coords.longitude };
      here = stops.map(s => [s.id, meters(me, s)]).filter(x => x[1] <= 800).map(([id, d]) => [id, Math.round(d * 1.3 / 1.2)]);
      if (!here.length) { here = null; return out.textContent = 'Tidak ada halte dalam 800 m. Ketik nama asal secara manual.'; }
      $('#a').value = 'Lokasi saya'; out.textContent = '';
    }, fail, { timeout: 10000 });
  };
  $('#go').onclick = async () => {
    const out = $('#out'), find = v => stops.filter(s => s.name.toLowerCase() === v.trim().toLowerCase()).map(s => s.id);
    const from = here ?? find($('#a').value), to = find($('#b').value);
    if (!from.length || !to.length) return out.textContent = 'Pilih asal dan tujuan dari daftar saran.';
    const when = $('#when').value;
    const day = when ? when.slice(0, 10) : new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
    const start = when ? (+when.slice(11, 13)) * 3600 + (+when.slice(14, 16)) * 60 : (() => { const l = new Date(Date.now() + 7 * 3600e3); return l.getUTCHours() * 3600 + l.getUTCMinutes() * 60; })();
    out.innerHTML = loading('Menghitung rute…');
    try {
      const got = await Promise.allSettled(manifest.map(m => feed(m.operator)));
      const feeds = got.filter(g => g.status === 'fulfilled').map(g => g.value);
      const missing = manifest.filter((m, i) => got[i].status === 'rejected').map(m => OPS[m.operator]);
      if (!feeds.length) throw new Error('kosong');
      const ymd = d => d.toISOString().slice(0, 10).replaceAll('-', ''), date = new Date(day + 'T00:00:00Z');
      // sambungan resmi transfers.txt (selain type 3 = tidak bisa transfer)
      const official = feeds.flatMap(f => (f.transfers ?? []).filter(t => t.transfer_type !== '3')
        .map(t => [`${f.op}:${t.from_stop_id}`, `${f.op}:${t.to_stop_id}`, t.min_transfer_time ? +t.min_transfer_time : null]));
      const res = plan(dailyTrips(feeds, ymd(date), ymd(new Date(date - 86400e3)), ymd(new Date(+date + 86400e3))), walkGraph(stops, 400, official), from, to, start);
      const name = new Map([['me', 'Lokasi saya'], ...stops.map(s => [s.id, s.name])]), code = new Map(feeds.flatMap(f => f.routes.map(r => [r.id, r.code])));
      const t = sec => new Date(Math.round(sec) * 1000).toISOString().slice(11, 16);
      const zones = new Map(stops.map(s => [s.id, s.zone])), byOp = Object.fromEntries(feeds.map(f => [f.op, f]));
      // graf jarak antarstasiun KRL berurutan untuk tarif berbasis jarak
      const krlGraph = new Map(), stopById = new Map(stops.map(s => [s.id, s]));
      for (const trip of byOp.krl?.trips ?? []) for (let i = 0; i + 1 < trip.stops.length; i++) {
        const [a, b] = [trip.stops[i][0], trip.stops[i + 1][0]];
        if (!stopById.has(a) || !stopById.has(b)) continue;
        const km = meters(stopById.get(a), stopById.get(b)) / 1000;
        for (const [x, y] of [[a, b], [b, a]]) {
          if (!krlGraph.has(x)) krlGraph.set(x, []);
          if (!krlGraph.get(x).some(([id]) => id === y)) krlGraph.get(x).push([y, km]);
        }
      }
      for (const r of res) {
        r.fare = journeyFare(r.legs, byOp, zones, krlGraph);
        r.walkSec = r.legs.filter(l => l.mode === 'walk').reduce((a, l) => a + (l.arr - l.dep), 0);
        r.modes = [...new Set(r.legs.filter(l => l.mode === 'ride').map(l => OPS[l.route.split(':')[0]] + ' ' + (code.get(l.route) ?? '')))];
        r.points = r.legs.filter(l => l.mode === 'ride').slice(1).map(l => name.get(l.from));
        // rekomendasi menyeimbangkan waktu tiba, jumlah transfer, dan jalan kaki
        r.score = r.arrival + Math.max(r.transfers, 0) * 300 + r.walkSec / 2;
      }
      const fastest = Math.min(...res.map(r => r.arrival)), fewest = Math.min(...res.map(r => r.transfers));
      const recommended = res.length ? res.reduce((a, b) => b.score < a.score ? b : a) : null;
      // "termurah" hanya jika semua pilihan punya tarif lengkap dan pasti
      const cheap = res.length > 1 && res.every(r => r.fare?.complete && r.fare.min === r.fare.max) ? Math.min(...res.map(r => r.fare.min)) : null;
      const tags = r => [r === recommended && 'Rekomendasi', r.arrival === fastest && 'Tercepat', r.transfers === fewest && 'Transfer paling sedikit', r.fare?.min === cheap && 'Termurah'].filter(Boolean).join(', ');
      const ordered = [...res].sort((a, b) => (b === recommended) - (a === recommended) || a.arrival - b.arrival);
      out.innerHTML = ordered.map((r, i) => `<section class="card" style="--i:${i}"><h2>${icon('clock')}${Math.round(r.duration / 60)} mnt, tiba ${t(r.arrival)}${r.arrival >= 86400 ? ' besok' : ''}, ${Math.max(r.transfers, 0)} transfer</h2>
        <p>${icon('ticket')} ${formatFare(r.fare)}<small>${tags(r)}</small></p>
        <p><small>${esc(r.modes.join(' → ') || 'Jalan kaki')}${r.walkSec ? ` · jalan kaki ±${Math.max(1, Math.round(r.walkSec / 60))} mnt` : ''}${r.points.length ? ` · transfer di ${esc(r.points.join(', '))}` : ''}</small></p>
        <details><summary>${icon('caret')}Lihat detail</summary>${r.legs.map((l, j) =>
          `<div class="row" style="--i:${j}"><span class="tile">${icon(l.mode === 'walk' ? 'walk' : modeIcon(l.route.split(':')[0]))}</span><span>${l.mode === 'walk' ? 'Jalan kaki' + (l.official ? ' (sambungan resmi)' : '') : OPS[l.route.split(':')[0]] + ' ' + esc(code.get(l.route))}<small>${esc(name.get(l.from))} ke ${esc(name.get(l.to))}${l.headsign ? ' · arah ' + esc(l.headsign) : ''}${l.tripName && l.route.startsWith('krl:') ? ' · KA ' + esc(l.tripName) : ''}</small></span><b>${t(l.dep)}–${t(l.arr)}<small>${l.estimated ? 'estimasi' : 'terjadwal'}</small></b></div>`).join('')}</details></section>`).join('')
        || empty('route', 'Tidak ada rute dari jadwal pada waktu itu. Coba waktu berangkat lain.');
      if (res.length > 1) out.insertAdjacentHTML('beforeend', '<p><small>Rekomendasi menyeimbangkan waktu tiba, jumlah transfer, dan jalan kaki. Waktu jalan kaki adalah estimasi garis lurus.</small></p>');
      if (missing.length) out.insertAdjacentHTML('afterbegin', `<p><strong>Hasil tidak lengkap.</strong> Jadwal belum tersimpan: ${missing.join(', ')}.</p>`);
    } catch { out.textContent = 'Jadwal belum tersimpan dan jaringan tidak tersedia. Coba lagi saat online.'; }
  };
}
const FILES = ['stops', 'routes', 'trips', 'calendar', 'calendar_dates', 'fare_attributes', 'fare_rules', 'transfers'];
async function offline() {
  if (!('caches' in window)) return view.innerHTML = empty('download', 'Browser ini tidak mendukung penyimpanan offline.');
  const store = await caches.open('transumin-data');
  const have = new Set(await Promise.all(manifest.map(async m => (await store.match(`data/${m.operator}/trips.json`)) ? m.operator : null)));
  if (location.hash !== '#data') return;
  view.innerHTML = `<h1>${icon('download', 'ic ic-lg')} Data offline</h1>${manifest.map(m => `<label class="row"><span>${OPS[m.operator]}<small>${esc(m.agency?.name ?? '')} · sumber ${esc(m.source)}${m.version ? ' · versi ' + esc(m.version) : ''}<br>Diproses ${esc(m.generated.slice(0, 10))}. ${have.has(m.operator) ? 'Sudah tersimpan' : 'Belum tersimpan'}</small></span><input type="checkbox" value="${m.operator}" checked></label>`).join('')}<p></p><button id="save">${icon('download')}Unduh pilihan</button><button id="del" class="ghost">${icon('trash')}Hapus data unduhan</button><p id="msg" aria-live="polite"></p><small>Tanpa internet, jadwal memakai salinan ini dan bisa sudah usang.</small><h2>${icon('gear')}Pengaturan</h2><select id="theme" aria-label="Tema"><option value="auto">Tema mengikuti perangkat</option><option value="light">Tema terang</option><option value="dark">Tema gelap</option></select><button id="clear" class="ghost">${icon('trash')}Hapus riwayat</button><button id="reset" class="ghost">${icon('trash')}Hapus favorit dan stasiun utama</button><p id="done" aria-live="polite"></p>`;
  $('#theme').value = get('theme', 'auto');
  $('#theme').onchange = e => { set('theme', e.target.value); theme(); };
  $('#clear').onclick = () => { set('recent', []); $('#done').textContent = 'Riwayat dihapus.'; };
  $('#reset').onclick = e => {
    if (!e.target.dataset.sure) { e.target.dataset.sure = 1; return e.target.textContent = 'Tekan sekali lagi untuk menghapus'; }
    set('favs', []); set('home', ''); $('#done').textContent = 'Favorit dan stasiun utama dihapus.';
  };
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
    for (const op of manifest.map(m => m.operator)) for (const f of ['trips', 'calendar', 'calendar_dates', 'fare_attributes', 'fare_rules', 'transfers']) await store.delete(`data/${op}/${f}.json`);
    await offline(); $('#msg').textContent = 'Jadwal unduhan dihapus.';
  };
}
const MODES = [['KRL', 'krl'], ['Basoetta'], ['MRT', 'mrt'], ['Transjakarta', 'tj'], ['Mikrotrans', 'tj', 'Mikrotrans'], ['Royaltrans', 'tj', 'Royaltrans'], ['Transjabodetabek', 'tj', 'Transjabodetabek'], ['LRT Jakarta', 'lrtj'], ['LRT Jabodebek', 'lrtjbd']];
const MODE_ICONS = ['train', 'train', 'tram', 'bus', 'bus', 'bus', 'bus', 'tram', 'tram'];
async function directory(pick) {
  const all = {};
  await Promise.all(manifest.map(async m => all[m.operator] = await json(m.operator + '/routes.json')));
  if (location.hash.slice(1) !== (pick === undefined ? 'moda' : 'moda/' + pick)) return;
  // "Transjakarta" = semua rute operator selain tiga layanan yang punya daftar sendiri
  const of = ([, op, cat]) => !op ? [] : all[op].filter(r => cat ? r.category === cat : op !== 'tj' || !['Mikrotrans', 'Royaltrans', 'Transjabodetabek'].includes(r.category));
  const mode = MODES[pick];
  if (!mode) return view.innerHTML = `<h1>${icon('compass', 'ic ic-lg')} Moda</h1>` + MODES.map((m, i) => m[1] ? `<a class="row" style="--i:${i}" href="#moda/${i}"><span class="tile">${icon(MODE_ICONS[i])}</span><span>${m[0]}</span><b>${of(m).length} rute</b>${icon('caret', 'ic caret')}</a>` : `<div class="row" style="--i:${i}"><span class="tile">${icon(MODE_ICONS[i])}</span><span>${m[0]}<small>Belum ada data jadwal terverifikasi</small></span><b>Tidak tersedia</b></div>`).join('');
  const count = !mode[2] && `${manifest.find(m => m.operator === mode[1]).counts.stops} stop dalam data ${OPS[mode[1]]}`;
  view.innerHTML = `<h1>${icon(MODE_ICONS[pick], 'ic ic-lg')} ${mode[0]}</h1>${count ? `<small>${count}</small>` : ''}` + of(mode).sort((a, b) => String(a.code).localeCompare(b.code, 'id', { numeric: true })).map((r, i) => `<a class="row" style="--i:${i}" href="#r/${encodeURIComponent(r.id)}">${badge({ ...r, op: mode[1] })}<span>${esc(r.name)}<small>${OPS[mode[1]]}</small></span>${icon('caret', 'ic caret')}</a>`).join('');
}
function favorites() {
  const rows = favs().map(k => {
    const inner = k.startsWith('r/')
      ? `<a href="#r/${encodeURIComponent(k.slice(2))}">Rute ${esc(k.split(':')[1])}<small>${OPS[k.slice(2).split(':')[0]]}</small></a>`
      : stations.has(k) ? `<a href="#s/${encodeURIComponent(k)}">${esc(stations.get(k).name)}<small>${OPS[stations.get(k).op]}</small></a>` : '';
    return inner && `<div class="row"><span class="tile">${icon('starFill')}</span><span>${inner}</span><button class="small ghost" data-remove="${esc(k)}" aria-label="Hapus dari favorit">${icon('trash')}Hapus</button></div>`;
  }).join('');
  view.innerHTML = `<h1>${icon('star', 'ic ic-lg')} Favorit</h1>` + (rows || empty('star', 'Belum ada. Buka stasiun atau rute lalu pilih Simpan ke favorit.'));
  view.querySelectorAll('[data-remove]').forEach(b => b.onclick = () => { set('favs', favs().filter(k => k !== b.dataset.remove)); favorites(); });
}
async function route() {
  clearInterval(timer);
  paintNav();
  view.classList.remove('enter'); void view.offsetWidth; view.classList.add('enter');
  try {
    if (!stations) view.innerHTML = loading('Memuat data transportasi…');
    await load();
    const h = location.hash.slice(1);
    if (h.startsWith('s/')) await station(decodeURIComponent(h.slice(2)));
    else if (h.startsWith('r/')) await line(decodeURIComponent(h.slice(2)));
    else if (h === 'rute') planner();
    else if (h === 'moda') await directory();
    else if (h.startsWith('moda/')) await directory(+h.slice(5));
    else if (h === 'data') await offline();
    else if (h === 'favorit') favorites();
    else home();
  } catch { view.innerHTML = empty('warning', 'Data gagal dimuat. Periksa koneksi lalu muat ulang.'); }
}
const net = () => $('#net').innerHTML = navigator.onLine ? '' : icon('warning') + ' Offline, data tersimpan';
addEventListener('online', net); addEventListener('offline', net); net();
addEventListener('hashchange', route); route();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
