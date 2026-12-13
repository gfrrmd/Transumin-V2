import test from 'node:test';
import assert from 'node:assert';
import { plan, walkGraph } from '../src/lib/planner.mjs';
const trip = (route, seq, extra = {}) => ({ route, shift: 0, stops: seq.map(([s, t]) => [s, t, t, 0]), frequencies: [], ...extra });
test('transfer lebih cepat dan opsi langsung tetap ada', () => {
  const r = plan([trip('slow', [['a', 100], ['c', 2000]]), trip('x', [['a', 100], ['b', 300]]), trip('y', [['b', 400], ['c', 600]])], new Map(), ['a'], ['c'], 0);
  assert.deepEqual(r.map(j => [j.transfers, j.arrival]), [[0, 2000], [1, 600]]);
});
test('sambungan jalan kaki', () => {
  const walks = walkGraph([{ id: 'b', lat: -6.2, lon: 106.8 }, { id: 'c', lat: -6.201, lon: 106.8 }, { id: 'z', lat: -6.3, lon: 106.8 }]);
  assert.equal(walks.get('z').length, 0);
  assert.equal(plan([trip('x', [['a', 100], ['b', 300]])], walks, ['a'], ['c'], 0)[0].legs[1].mode, 'walk');
});
test('headway: tunggu setengah interval', () => {
  const t = trip('bus', [['a', 0], ['b', 600]], { frequencies: [[0, 3600, 600]] });
  assert.equal(plan([t], new Map(), ['a'], ['b'], 1000)[0].arrival, 1900);
});
