import { activeServices } from './schedule.mjs';

export function meters(a, b) {
  const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos((a.lat + b.lat) * r / 2), y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * 6371000;
}
// Perkiraan: garis lurus x 1,3 pada 1,2 m/detik + 60 detik. Akses nyata belum diverifikasi.
export function walkGraph(stops, max = 400) {
  const sorted = [...stops].sort((a, b) => a.lat - b.lat), graph = new Map(stops.map(s => [s.id, []]));
  for (let i = 0; i < sorted.length; i++)
    for (let j = i + 1; j < sorted.length && (sorted[j].lat - sorted[i].lat) * 111000 <= max; j++) {
      const d = meters(sorted[i], sorted[j]);
      if (d > max) continue;
      const sec = Math.round(d * 1.3 / 1.2) + 60;
      graph.get(sorted[i].id).push([sorted[j].id, sec]);
      graph.get(sorted[j].id).push([sorted[i].id, sec]);
    }
  return graph;
}
export function dailyTrips(feeds, date, previous) {
  return feeds.flatMap(f => [[date, 0], [previous, -86400]].flatMap(([d, shift]) => {
    const on = activeServices(f.calendar, f.calendar_dates, d);
    return f.trips.filter(t => on.has(t.service)).map(t => ({ ...t, shift }));
  }));
}
// waktu berangkat paling awal dari indeks i setelah `ready`
function board(t, i, ready) {
  const [, , dep, noPickup] = t.stops[i];
  if (noPickup || dep === null) return null;
  if (!t.frequencies?.length) return dep + t.shift >= ready ? { delta: t.shift, at: dep + t.shift } : null;
  let best = null;
  for (const [start, end, headway] of t.frequencies) {
    const offset = dep - t.stops[0][2] + t.shift;
    const at = Math.max(ready, start + offset) + headway / 2; // rata-rata tunggu
    if (at < end + offset && (!best || at < best.at)) best = { at, delta: at - dep, headway };
  }
  return best;
}
// RAPTOR sederhana: putaran ke-k = maksimal k kali naik kendaraan
export function plan(trips, walks, from, to, start, maxRides = 6) {
  const goal = new Set(to), best = new Map(), results = [];
  let frontier = new Map(), target = Infinity;
  const put = (map, stop, label) => {
    if (label.time >= (best.get(stop) ?? Infinity) || label.time >= target) return false;
    best.set(stop, label.time); map.set(stop, label); return true;
  };
  const walk = (map, rides) => {
    for (const [stop, label] of rides) for (const [next, sec] of walks.get(stop) ?? [])
      put(map, next, { time: label.time + sec, prev: label, leg: { mode: 'walk', from: stop, to: next, dep: label.time, arr: label.time + sec, estimated: true } });
  };
  for (const s of from) put(frontier, s, { time: start });
  walk(frontier, [...frontier]);
  for (let k = 1; k <= maxRides && frontier.size; k++) {
    const rides = new Map();
    for (const t of trips) {
      let on = null;
      t.stops.forEach(([stop, arr], i) => {
        if (on && arr !== null) {
          const time = arr + on.delta;
          put(rides, stop, { time, prev: on.label, leg: { mode: 'ride', route: t.route, headsign: t.headsign, from: on.stop, to: stop, dep: on.at, arr: time, headway: on.headway, estimated: !!on.headway } });
        }
        const label = frontier.get(stop);
        if (!label) return;
        const b = board(t, i, label.time + (label.leg?.mode === 'ride' ? 60 : 0));
        if (b && (!on || b.delta < on.delta)) on = { ...b, stop, label };
      });
    }
    frontier = new Map(rides);
    walk(frontier, rides);
    const hit = [...frontier].filter(([s]) => goal.has(s)).sort((a, b) => a[1].time - b[1].time)[0];
    if (hit) {
      target = hit[1].time;
      const legs = [];
      for (let l = hit[1]; l.leg; l = l.prev) legs.unshift(l.leg);
      results.push({ arrival: target, duration: target - start, transfers: legs.filter(l => l.mode === 'ride').length - 1, legs });
    }
  }
  return results; // urut: transfer tersedikit -> tiba tercepat
}
