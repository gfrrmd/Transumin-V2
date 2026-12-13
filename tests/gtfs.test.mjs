import test from 'node:test';
import assert from 'node:assert';
import { parseCSV, toSeconds, validate } from '../src/lib/gtfs.mjs';
test('CSV berkutip, CRLF, BOM', () => assert.deepEqual(parseCSV('\uFEFFa,b\r\n"x, ""y""",é\r\n'), [{ a: 'x, "y"', b: 'é' }]));
test('waktu lewat tengah malam', () => { assert.equal(toSeconds('24:04:00'), 86640); assert.equal(toSeconds('5:99:00'), null); });
test('referensi rusak terdeteksi', () => {
  const { issues } = validate({ stops: [], routes: [], trips: [{ trip_id: 't', route_id: 'r', service_id: 's' }], calendar: [], calendar_dates: [], stop_times: [] });
  assert.ok(issues.trip_tanpa_rute && issues.trip_tanpa_kalender && issues.trip_tanpa_stop_times);
});
