// They pick a time, you approve — end to end. docs/15-approve-bookings.md
//
// The business this is for keeps her menu and her free times on show, but
// wants to say yes to every booking before it is real: the client picks a
// slot, she is told, she accepts or declines, and the client is told either
// way. What matters most here are the negative assertions — a request that
// becomes a booking without her, a held time somebody else can take, a
// declined request that leaves a client record behind — because each of those
// is worse than the feature not existing once she has been told it works.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startKairo, openDateAhead } from './helpers/kairo.js';

let k, cookie;

// Every test takes its own day, so a hold left by one test can never be the
// reason another one runs out of slots.
let dayCursor = 4;
const nextDate = () => openDateAhead((dayCursor += 1));

before(async () => { k = await startKairo(); ({ cookie } = await k.login()); });
after(async () => { await k.stop(); });

const setSettings = (body) => k.api('PUT', '/api/settings', { cookie, body });

async function firstFree(date) {
  const av = await k.api('GET', `/api/public/availability?date=${date}&staff_id=1&service_ids=9`);
  assert.equal(av.status, 200, av.text);
  assert.ok(av.json.slots.length, `no free slots on ${date}`);
  return av.json.slots[0].start_min;
}

async function ask(date, start, client) {
  return k.api('POST', '/api/public/book', {
    body: { service_ids: [9], staff_id: 1, date, start_min: start, notes: 'Lash refill please', client },
  });
}

function rows(sql, ...args) {
  const d = k.db();
  try { return d.prepare(sql).all(...args); } finally { d.close(); }
}

test('off by default: the booking page books straight in, exactly as before', async () => {
  const info = await k.api('GET', '/api/public/info');
  assert.equal(info.json.approve, false);
  const date = nextDate();
  const start = await firstFree(date);
  const r = await ask(date, start, { first_name: 'Straight', phone: '0400 000 001' });
  assert.equal(r.status, 200, r.text);
  assert.ok(r.json.appointment_id, 'a normal booking makes an appointment');
  assert.equal(r.json.requested, undefined);
});

test('switched on, a booking becomes a request: held, nothing booked, both sides told', async () => {
  assert.equal((await setSettings({ approve_bookings: '1' })).status, 200);
  const info = await k.api('GET', '/api/public/info');
  assert.equal(info.json.approve, true, 'the booking page is told so it can say "request"');
  assert.ok(info.json.services.length, 'the menu stays on show');

  const date = nextDate();
  const start = await firstFree(date);
  const before = rows('SELECT COUNT(*) AS n FROM clients')[0].n;
  const r = await ask(date, start, { first_name: 'Ava', last_name: 'Request', email: 'ava.request@example.com', phone: '0400 111 222' });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.requested, true);
  assert.equal(r.json.appointment_id, undefined, 'a request is not a booking');
  assert.equal(r.json.service, 'Cut & Finish');

  assert.equal(rows("SELECT COUNT(*) AS n FROM appointments WHERE date = ? AND start_min = ? AND status != 'cancelled'", date, start)[0].n, 0,
    'nothing is in the diary until the owner accepts');
  assert.equal(rows('SELECT COUNT(*) AS n FROM clients')[0].n, before, 'no client record until the owner accepts');

  const av = await k.api('GET', `/api/public/availability?date=${date}&staff_id=1&service_ids=9`);
  assert.ok(!av.json.slots.some((s) => s.start_min === start), 'the asked-for time is held from everybody else');
  const clash = await ask(date, start, { first_name: 'Second', phone: '0400 999 999' });
  assert.equal(clash.status, 409, 'a second person cannot ask for the same held time');

  const sent = rows("SELECT kind, to_addr, body FROM messages WHERE kind IN ('request_received', 'owner_booking_request') ORDER BY id DESC LIMIT 5");
  const toClient = sent.find((m) => m.kind === 'request_received' && m.to_addr === 'ava.request@example.com');
  assert.ok(toClient, 'the client is told their request is in');
  assert.match(toClient.body, /isn't booked until then/, 'and told plainly it is not booked yet');
  assert.ok(sent.some((m) => m.kind === 'owner_booking_request'), 'the owner is told (by email when no phone gets the push)');

  const list = await k.api('GET', '/api/booking-requests', { cookie });
  assert.equal(list.status, 200, list.text);
  const mine = list.json.requests.find((x) => x.first_name === 'Ava' && x.date === date);
  assert.ok(mine, 'the owner sees the request');
  assert.equal(mine.status, 'pending');
  assert.equal(mine.service, 'Cut & Finish');
  assert.equal(mine.phone, '0400 111 222', 'their details are captured');
  assert.equal(mine.notes, 'Lash refill please');
  assert.deepEqual(mine.clashes, [], 'nothing else is in the diary at that time');
  assert.ok(list.json.pending_count >= 1);
});

test('accept turns the request into the booking it would have been', async () => {
  const date = nextDate();
  const start = await firstFree(date);
  const r = await ask(date, start, { first_name: 'Mia', email: 'mia.accept@example.com', phone: '0400 333 444' });
  assert.equal(r.status, 200, r.text);
  const id = r.json.request_id;

  const acc = await k.api('POST', `/api/booking-requests/${id}/accept`, { cookie, body: {} });
  assert.equal(acc.status, 200, acc.text);
  const appt = rows('SELECT * FROM appointments WHERE id = ?', acc.json.appointment_id)[0];
  assert.ok(appt, 'accepting makes the appointment');
  assert.equal(appt.status, 'booked');
  assert.equal(appt.source, 'online');
  assert.equal(appt.date, date);
  assert.equal(appt.start_min, start);
  assert.equal(appt.notes, 'Lash refill please', 'what they wrote comes across');
  const client = rows('SELECT * FROM clients WHERE id = ?', appt.client_id)[0];
  assert.equal(client.email, 'mia.accept@example.com', 'the client record is made on accept');
  assert.ok(rows("SELECT id FROM messages WHERE appointment_id = ? AND kind = 'confirmation'", appt.id).length,
    'the client gets the ordinary booking confirmation');

  const again = await k.api('POST', `/api/booking-requests/${id}/accept`, { cookie, body: {} });
  assert.equal(again.status, 409, 'a request can only be accepted once');
  assert.equal(rows('SELECT COUNT(*) AS n FROM appointments WHERE client_id = ?', appt.client_id)[0].n, 1, 'no double booking');
  const list = await k.api('GET', '/api/booking-requests?all=1', { cookie });
  assert.equal(list.json.requests.find((x) => x.id === id).status, 'accepted');
});

test('decline releases the time and tells the client, with the owner\'s note', async () => {
  const date = nextDate();
  const start = await firstFree(date);
  const r = await ask(date, start, { first_name: 'Zoe', email: 'zoe.decline@example.com', phone: '0400 555 666' });
  const id = r.json.request_id;

  const dec = await k.api('POST', `/api/booking-requests/${id}/decline`, { cookie, body: { note: 'Could you do 3pm instead?' } });
  assert.equal(dec.status, 200, dec.text);
  const msg = rows("SELECT body FROM messages WHERE kind = 'request_declined' AND to_addr = 'zoe.decline@example.com'")[0];
  assert.ok(msg, 'the client is told');
  assert.match(msg.body, /Could you do 3pm instead\?/, 'with what the owner wrote');
  assert.equal(rows("SELECT COUNT(*) AS n FROM clients WHERE email = 'zoe.decline@example.com'")[0].n, 0,
    'a declined request leaves nobody in the client list');
  const av = await k.api('GET', `/api/public/availability?date=${date}&staff_id=1&service_ids=9`);
  assert.ok(av.json.slots.some((s) => s.start_min === start), 'the time is free again');
  const acc = await k.api('POST', `/api/booking-requests/${id}/accept`, { cookie, body: {} });
  assert.equal(acc.status, 409, 'a declined request cannot be accepted afterwards');
});

test('the owner booking over a held request is warned, and can go ahead', async () => {
  const date = nextDate();
  const start = await firstFree(date);
  await ask(date, start, { first_name: 'Held', phone: '0400 777 888' });
  const body = { client_id: 1, staff_id: 1, service_id: 9, date, start_min: start, end_min: start + 60 };
  const r = await k.api('POST', '/api/appointments', { cookie, body });
  assert.equal(r.status, 409, 'never silently booked over a request');
  assert.match(r.json.conflict?.client_name || '', /booking request/);
  const forced = await k.api('POST', '/api/appointments', { cookie, body: { ...body, force: true } });
  assert.equal(forced.status, 200, forced.text);
  const list = await k.api('GET', '/api/booking-requests', { cookie });
  const held = list.json.requests.find((x) => x.first_name === 'Held' && x.date === date);
  assert.equal(held.clashes.length, 1, 'the request now shows what it clashes with');
  assert.equal(held.clashes[0].kind, 'appointment');
  const acc = await k.api('POST', `/api/booking-requests/${held.id}/accept`, { cookie, body: {} });
  assert.equal(acc.status, 409, 'accepting into a clash is refused, not double-booked');
  const still = await k.api('GET', '/api/booking-requests', { cookie });
  assert.ok(still.json.requests.some((x) => x.id === held.id && x.status === 'pending'),
    'a refused accept leaves the request waiting, so the owner can decline it');
});

test('a request nobody answers runs out, releases its time and tells the client once', async () => {
  const date = nextDate();
  const start = await firstFree(date);
  const r = await ask(date, start, { first_name: 'Late', email: 'late.expire@example.com', phone: '0400 121 212' });
  const d = k.db();
  d.prepare("UPDATE booking_requests SET expires_at = '2000-01-01 00:00:00' WHERE id = ?").run(r.json.request_id);
  d.close();
  await k.api('GET', '/api/booking-requests', { cookie });
  await k.api('GET', '/api/booking-requests', { cookie });
  assert.equal(rows("SELECT COUNT(*) AS n FROM messages WHERE kind = 'request_expired' AND to_addr = 'late.expire@example.com'")[0].n, 1,
    'told exactly once, however many times the list is read');
  const av = await k.api('GET', `/api/public/availability?date=${date}&staff_id=1&service_ids=9`);
  assert.ok(av.json.slots.some((s) => s.start_min === start), 'the time is free again');
});

test('consultation-first still wins when both are on', async () => {
  await setSettings({ consult_mode: '1' });
  const info = await k.api('GET', '/api/public/info');
  assert.equal(info.json.approve, false);
  const r = await ask(nextDate(), 600, { first_name: 'Nope', phone: '0400 000 009' });
  assert.equal(r.status, 404);
  await setSettings({ consult_mode: '0' });
});

test('the owner list needs a login', async () => {
  const r = await k.api('GET', '/api/booking-requests');
  assert.equal(r.status, 401);
});
