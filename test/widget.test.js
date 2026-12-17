// The Home Screen widget's door into Kairo.
//
// The widget cannot see the app's cookie, so the app asks for a widget key
// once, from inside the signed-in page. That key must read today's book and
// nothing else, and must stop working the moment the owner's sessions do.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startKairo } from './helpers/kairo.js';

let k, cookie;
before(async () => {
  k = await startKairo();
  ({ cookie } = await k.login());
});
after(async () => { await k?.stop(); });

const bearer = (key) => ({ authorization: `Bearer ${key}` });
const mint = async () => {
  const r = await k.api('POST', '/api/app/widget-key', { cookie, body: { name: 'Test iPhone' } });
  assert.equal(r.status, 200, r.text);
  assert.match(r.json.key, /^[a-f0-9]{64}$/);
  return r.json.key;
};

test('a key is only handed to somebody signed in', async () => {
  const r = await k.api('POST', '/api/app/widget-key', { body: {} });
  assert.equal(r.status, 401);
});

test('without a key, or with a made-up one, there is nothing to read', async () => {
  assert.equal((await k.api('GET', '/api/app/today')).status, 401);
  assert.equal((await k.api('GET', '/api/app/today', { headers: bearer('a'.repeat(64)) })).status, 401);
  // The cookie alone is not the widget's door either: the widget never has one.
  assert.equal((await k.api('GET', '/api/app/today', { cookie })).status, 401);
});

test("today's book comes back in order, with times the widget can schedule on", async () => {
  const key = await mint();
  const r = await k.api('GET', '/api/app/today', { headers: bearer(key) });
  assert.equal(r.status, 200, r.text);
  const d = r.json;
  assert.match(d.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(typeof d.now, 'number');
  assert.ok(Array.isArray(d.appointments));
  assert.equal(typeof d.tomorrow.count, 'number');
  for (const a of d.appointments) {
    assert.ok(a.ends_at > a.starts_at);
    assert.equal(a.ends_at - a.starts_at, (a.end_min - a.start_min) * 60000);
    assert.ok(!('client_phone' in a) && !('client_email' in a) && !('client_notes' in a),
      'the widget gets a name and a time, never contact details or notes');
    assert.notEqual(a.status, 'cancelled');
  }
  const starts = d.appointments.map((a) => a.start_min);
  assert.deepEqual(starts, [...starts].sort((x, y) => x - y));
});

test('a booking for tomorrow counts as tomorrow, and a cancelled one not at all', async () => {
  const key = await mint();
  const before = (await k.api('GET', '/api/app/today', { headers: bearer(key) })).json;
  const d = k.db();
  const client = d.prepare('SELECT id FROM clients LIMIT 1').get().id;
  const staff = d.prepare('SELECT id FROM staff LIMIT 1').get().id;
  const add = d.prepare(`INSERT INTO appointments (client_id, staff_id, date, start_min, end_min, status, source)
                         VALUES (?, ?, ?, ?, ?, ?, 'manual')`);
  add.run(client, staff, before.tomorrow.date, 6 * 60, 6 * 60 + 45, 'booked');
  add.run(client, staff, before.date, 23 * 60, 23 * 60 + 30, 'cancelled');
  d.close();
  const after = (await k.api('GET', '/api/app/today', { headers: bearer(key) })).json;
  assert.equal(after.tomorrow.count, before.tomorrow.count + 1);
  assert.equal(after.total, before.total, 'a cancelled booking is not on the widget');
  assert.ok(after.tomorrow.first_at > after.now);
});

test('the key reads the book and cannot do anything else', async () => {
  const key = await mint();
  for (const [method, path] of [['GET', '/api/appointments'], ['GET', '/api/clients'], ['GET', '/api/settings'], ['GET', '/api/auth/me']]) {
    const r = await k.api(method, path, { headers: bearer(key) });
    assert.equal(r.status, 401, `${method} ${path} must not open with a widget key`);
  }
});

test('signing out on the phone retires its key', async () => {
  const key = await mint();
  assert.equal((await k.api('DELETE', '/api/app/widget-key', { headers: bearer(key) })).status, 200);
  assert.equal((await k.api('GET', '/api/app/today', { headers: bearer(key) })).status, 401);
});

test('"sign out everywhere" retires every widget key with the sessions', async () => {
  const key = await mint();
  assert.equal((await k.api('GET', '/api/app/today', { headers: bearer(key) })).status, 200);
  assert.equal((await k.api('POST', '/api/auth/logout-everywhere', { cookie })).status, 200);
  assert.equal((await k.api('GET', '/api/app/today', { headers: bearer(key) })).status, 401);
  ({ cookie } = await k.login());
});

test('only the newest few keys are kept per person', async () => {
  for (let i = 0; i < 8; i++) await mint();
  const d = k.db();
  const n = d.prepare('SELECT COUNT(*) AS n FROM widget_keys').get().n;
  const hashes = d.prepare('SELECT key_hash FROM widget_keys').all();
  d.close();
  assert.ok(n <= 5, `${n} keys kept`);
  assert.ok(hashes.every((h) => /^[a-f0-9]{64}$/.test(h.key_hash)), 'only hashes are stored');
});
