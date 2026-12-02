import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startKairo, openDateAhead } from './helpers/kairo.js';

// "I booked a client through the app. Can I put a message in the email?"
// Two ways: a message typed for this one booking, and a standing note in
// every confirmation (Settings → Messages).

let k, cookie;
const date = openDateAhead(95);
const STAFF = 2;

before(async () => {
  k = await startKairo();
  ({ cookie } = await k.login());
});
after(async () => { await k.stop(); });

const book = (start, first, extra = {}) => k.api('POST', '/api/appointments', {
  cookie,
  body: {
    staff_id: STAFF, date, start_min: start, end_min: start + 60, service_ids: [9],
    new_client: { first_name: first, email: `${first.toLowerCase()}@example.com` },
    notify_channel: 'email', force: true, ...extra,
  },
});

const confirmation = (apptId) => {
  const d = k.db();
  const row = d.prepare("SELECT body, html FROM messages WHERE appointment_id = ? AND kind = 'confirmation'").get(apptId);
  d.close();
  return row;
};

test('a message typed when booking goes in that client\'s confirmation, and only theirs', async () => {
  const a = await book(600, 'Mia', { client_message: 'Please come with clean lashes, no mascara.\nSee you soon!' });
  assert.equal(a.status, 200, a.text);
  const m = confirmation(a.json.id);
  assert.ok(m, 'a confirmation was queued');
  assert.match(m.body, /clean lashes, no mascara/);
  assert.match(m.html, /A message from/);
  assert.match(m.html, /no mascara\.<br>See you soon!/);

  const b = await book(720, 'Noah');
  assert.equal(b.status, 200, b.text);
  const n = confirmation(b.json.id);
  assert.doesNotMatch(n.body, /mascara/);
  assert.doesNotMatch(n.html, /A message from/);
});

test('the message is shown as text, never as HTML', async () => {
  const a = await book(840, 'Ivy', { client_message: '<script>alert(1)</script><b>hi</b>' });
  assert.equal(a.status, 200, a.text);
  const m = confirmation(a.json.id);
  assert.doesNotMatch(m.html, /<script>alert/);
  assert.match(m.html, /&lt;script&gt;/);
});

test('a standing note goes in every confirmation, after a personal message', async () => {
  const put = await k.api('PUT', '/api/settings', { cookie, body: { confirm_note: 'Running late? Text me.' } });
  assert.equal(put.status, 200, put.text);
  const a = await book(960, 'Zara', { client_message: 'So excited for your first set!' });
  const m = confirmation(a.json.id);
  assert.match(m.html, /Before your appointment/);
  assert.ok(m.html.indexOf('So excited') < m.html.indexOf('Running late'), 'personal message first');
  const b = await book(1080, 'Lena');
  assert.match(confirmation(b.json.id).body, /Running late\? Text me\./);
  await k.api('PUT', '/api/settings', { cookie, body: { confirm_note: '' } });
});

test('no confirmation means no message goes anywhere, and a too-long one is refused', async () => {
  const a = await book(1200, 'Remy', { notify_client: false, client_message: 'hello' });
  assert.equal(a.status, 200, a.text);
  assert.equal(confirmation(a.json.id), undefined);
  const long = await book(1260, 'Theo', { client_message: 'x'.repeat(601) });
  assert.equal(long.status, 400);
});
