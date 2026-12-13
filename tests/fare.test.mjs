import test from 'node:test';
import assert from 'node:assert';
import { journeyFare } from '../src/lib/fare.mjs';
const tj = { fare_attributes: [{ fare_id: 'F', price: '3500', transfers: '', transfer_duration: '10800' }], fare_rules: [{ fare_id: 'F', route_id: '' }] };
const ride = (route, dep = 0) => ({ mode: 'ride', route, from: 'a', to: 'b', dep });
test('transfer flat berurutan dihitung sekali', () => assert.equal(journeyFare([ride('tj:1'), ride('tj:2', 600)], { tj }, new Map()).max, 3500));
test('lewat batas waktu bayar lagi', () => assert.equal(journeyFare([ride('tj:1'), ride('tj:2', 20000)], { tj }, new Map()).max, 7000));
test('tanpa data tarif ditandai sebagian', () => assert.equal(journeyFare([ride('tj:1'), ride('krl:B')], { tj }, new Map()).complete, false));
