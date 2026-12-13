import { mkdirSync, writeFileSync, readFileSync, cpSync } from 'node:fs';
import { unzip, parseCSV, validate, toSeconds } from '../src/lib/gtfs.mjs';
const FEEDS = [
  ['tj', 'file_gtfs.zip', 'resmi (diunduh pengguna)'], ['krl', 'GTFS_KRL_Gapeka_2026.zip', 'olahan pihak ketiga'],
  ['mrt', 'mrt-jakarta.zip', 'komunitas'], ['lrtj', 'lrt-jakarta.zip', 'komunitas'], ['lrtjbd', 'lrt-jabodebek.zip', 'komunitas']];
const TABLES = ['routes','stops','trips','stop_times','calendar','calendar_dates','frequencies','transfers','fare_attributes','fare_rules','feed_info'];
const save = (p, d) => writeFileSync(p, JSON.stringify(d));
const generated = new Date().toISOString(), manifest = [];
for (const [op, file, source] of FEEDS) {
  const files = unzip('data/sources/' + file);
  const g = Object.fromEntries(TABLES.map(t => [t, parseCSV(files[t + '.txt'])]));
  const { issues, byTrip } = validate(g);
  const dir = `public/data/${op}`; mkdirSync(dir + '/schedules', { recursive: true });
  const id = x => `${op}:${x}`;
  save(dir + '/stops.json', g.stops.map(s => ({ id: id(s.stop_id), name: s.stop_name, lat: +s.stop_lat, lon: +s.stop_lon, parent: s.parent_station ? id(s.parent_station) : null })));
  save(dir + '/routes.json', g.routes.map(r => ({ id: id(r.route_id), code: r.route_short_name, name: r.route_long_name, category: r.route_desc || null, color: r.route_color || null })));
  const freq = Map.groupBy(g.frequencies, f => f.trip_id), byRoute = Map.groupBy(g.trips, t => t.route_id);
  for (const [route, trips] of byRoute) save(`${dir}/schedules/${encodeURIComponent(route)}.json`, trips.map(t => ({
    id: id(t.trip_id), service: t.service_id, headsign: t.trip_headsign, direction: t.direction_id,
    stops: (byTrip.get(t.trip_id) ?? []).map(s => [id(s.stop_id), toSeconds(s.arrival_time), toSeconds(s.departure_time), s.pickup_type === '1' ? 1 : 0]),
    frequencies: (freq.get(t.trip_id) ?? []).map(f => [toSeconds(f.start_time), toSeconds(f.end_time), +f.headway_secs, +f.exact_times || 0]) })));
  save(dir + '/trips.json', [...byRoute.keys()].flatMap(r => JSON.parse(readFileSync(`${dir}/schedules/${encodeURIComponent(r)}.json`)).map(t => ({ ...t, route: id(r) }))));
  for (const t of ['calendar','calendar_dates','transfers','fare_attributes','fare_rules']) save(`${dir}/${t}.json`, g[t]);
  const categories = {}; for (const r of g.routes) if (r.route_desc) categories[r.route_desc] = (categories[r.route_desc] ?? 0) + 1;
  manifest.push({ operator: op, source, file, generated, version: g.feed_info[0]?.feed_version || null,
    validFrom: g.calendar.map(c => c.start_date).sort()[0], validTo: g.calendar.map(c => c.end_date).sort().at(-1),
    counts: Object.fromEntries(['routes','stops','trips','stop_times','frequencies','transfers','fare_rules'].map(t => [t, g[t].length])),
    categories, issues });
}
save('public/data/manifest.json', manifest);
console.log(JSON.stringify(manifest.map(({ generated, file, ...m }) => m)));
cpSync('src/lib', 'public/lib', { recursive: true });
