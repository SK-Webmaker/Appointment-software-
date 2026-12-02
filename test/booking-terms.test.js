import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startKairo, openDateAhead } from './helpers/kairo.js';

// The business's own terms and conditions on the booking page. Written in
// Settings → Online booking → Terms & conditions; optionally a tick the
// booking can't go through without.

let k, cookie;
let day = 20;
const nextDate = () => openDateAhead((day += 1));

before(async () => { k = await startKairo(); ({ cookie } = await k.login()); });
after(async () => { await k.stop(); });

const setSettings = (body) => k.api('PUT', '/api/settings', { cookie, body });
async function firstFree(date) {
  const av = await k.api('GET', `/api/public/availability?date=${date}&staff_id=1&service_ids=9`);
  assert.equal(av.status, 200, av.text);
  return av.json.slots[0].start_min;
}
async function book(extra = {}, name = 'Terra') {
  const date = nextDate();
  const start = await firstFree(date);
  return k.api('POST', '/api/public/book', {
    body: { service_ids: [9], staff_id: 1, date, start_min: start, client: { first_name: name, phone: `0400 111 ${String(day).padStart(3, '0')}` }, ...extra },
  });
}
const agreedAt = (id) => {
  const d = k.db();
  try { return d.prepare('SELECT terms_agreed_at FROM appointments WHERE id = ?').get(id).terms_agreed_at; } finally { d.close(); }
};

test('no terms written: nothing on the page, nothing asked', async () => {
  const info = await k.api('GET', '/api/public/info');
  assert.equal(info.json.terms, null);
  const r = await book();
  assert.equal(r.status, 200, r.text);
});

test('terms written: the page gets them as text, long ones kept whole', async () => {
  const long = 'Deposits are non-refundable.\n' + 'x'.repeat(5000) + '\nThe end.';
  assert.equal((await setSettings({ page_terms: long })).status, 200);
  const info = await k.api('GET', '/api/public/info');
  assert.equal(info.json.terms.text, long);
  assert.equal(info.json.terms.required, false);
  const r = await book();
  assert.equal(r.status, 200, 'not required: booking goes through without a tick');
});

test('"must tick I agree": refused without the tick, booked and recorded with it', async () => {
  assert.equal((await setSettings({ page_terms: 'Please arrive on time.', page_terms_required: '1' })).status, 200);
  assert.equal((await k.api('GET', '/api/public/info')).json.terms.required, true);

  const no = await book();
  assert.equal(no.status, 400);
  assert.match(no.json.error || no.text, /terms and conditions/);

  const yes = await book({ agreed_terms: true }, 'Agreed');
  assert.equal(yes.status, 200, yes.text);
  assert.ok(agreedAt(yes.json.appointment_id), 'when they agreed is kept on the booking');
});

test('switched on with no terms written, nothing is asked', async () => {
  assert.equal((await setSettings({ page_terms: '', page_terms_required: '1' })).status, 200);
  assert.equal((await k.api('GET', '/api/public/info')).json.terms, null);
  const r = await book();
  assert.equal(r.status, 200, r.text);
  await setSettings({ page_terms_required: '0' });
});
