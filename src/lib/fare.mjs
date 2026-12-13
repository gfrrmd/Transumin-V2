const raw = id => id.slice(id.indexOf(':') + 1);

// Tarif satu naik kendaraan menurut fare_rules; null jika tidak ada data
export function legFare(leg, feed, zones) {
  const route = raw(leg.route), from = zones.get(leg.from), to = zones.get(leg.to);
  const rules = feed.fare_rules.filter(r => (!r.route_id || r.route_id === route) && (!r.origin_id || r.origin_id === from) && (!r.destination_id || r.destination_id === to));
  const fares = rules.map(r => ({ ...feed.fare_attributes.find(a => a.fare_id === r.fare_id), flat: !r.origin_id && !r.destination_id })).filter(f => f.price);
  if (!fares.length) return null;
  const prices = fares.map(f => +f.price);
  return { min: Math.min(...prices), max: Math.max(...prices), fare: fares.length === 1 ? fares[0] : null };
}

export function journeyFare(legs, feeds, zones) {
  let min = 0, max = 0, complete = true, known = false, open = null;
  for (const leg of legs.filter(l => l.mode === 'ride')) {
    const op = leg.route.split(':')[0], f = feeds[op] && legFare(leg, feeds[op], zones);
    if (!f) { complete = false; open = null; continue; }
    known = true;
    // tarif flat yang sama, berurutan, dalam transfer_duration dan tanpa batas transfer: dihitung sekali
    const x = f.fare, key = x?.flat && x.transfers === '' && +x.transfer_duration ? `${op}:${x.fare_id}` : null;
    if (key && open?.key === key && leg.dep <= open.until) continue;
    open = key ? { key, until: leg.dep + +x.transfer_duration } : null;
    min += f.min; max += f.max;
  }
  return known ? { min, max, complete } : null;
}

export function formatFare(f) {
  if (!f) return 'Tarif tidak tersedia';
  const rp = n => 'Rp' + n.toLocaleString('id-ID');
  const range = f.min === f.max ? rp(f.min) : `${rp(f.min)}–${rp(f.max)}`;
  return f.complete === false ? `Sebagian: ${range}, belum termasuk moda tanpa data tarif` : `Perkiraan tarif ${range}`;
}
