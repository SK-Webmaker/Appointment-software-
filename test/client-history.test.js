import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startKairo, openDateAhead } from './helpers/kairo.js';

// The client's visit history: every past visit, what was done at it, who did
// it, and what it cost. It has to stay true after the menu changes, so a
// service renamed or repriced today does not rewrite what happened last year.

let k, cookie, clientId;

before(async () => {
  k = await startKairo();
  ({ cookie } = await k.login());
  const c = await k.api('POST', '/api/clients', { cookie, body: { first_name: 'Hist', last_name: 'Ory', phone: '0400 999 111' } });
  assert.equal(c.status, 200, c.text);
  clientId = c.json.id;
});
after(async () => { await k.stop(); });

const daysAgo = (n) => { const d = new Date(Date.now() - n * 86400000); return d.toISOString().slice(0, 10); };
const history = async () => {
  const r = await k.api('GET', `/api/clients/${clientId}/history`, { cookie });
  assert.equal(r.status, 200, r.text);
  return r.json;
};
function seed(fn) { const d = k.db(); try { return fn(d); } finally { d.close(); } }

// A past visit written straight into the database, the way months of real
// use leave it.
function pastVisit(d, { ago, status = 'completed', service, notes = '', start = 600, len = 60 }) {
  const a = d.prepare(`INSERT INTO appointments (client_id, staff_id, service_id, date, start_min, end_min, status, notes)
                        VALUES (?, 1, ?, ?, ?, ?, ?, ?)`).run(clientId, service, daysAgo(ago), start, start + len, status, notes);
  const id = Number(a.lastInsertRowid);
  d.prepare('INSERT INTO appointment_services (appointment_id, service_id, sort_order) VALUES (?, ?, 0)').run(id, service);
  return id;
}

test('a new client: no visits, nothing invented', async () => {
  const h = await history();
  assert.equal(h.summary.visits, 0);
  assert.deepEqual(h.log, []);
  assert.deepEqual(h.upcoming, []);
});

test('each visit shows what was done, by whom, for how much, and how it was paid', async () => {
  const svc = await k.api('POST', '/api/services', { cookie, body: { name: 'Lash Lift', duration_min: 45, price_cents: 8500 } });
  assert.equal(svc.status, 200, svc.text);
  const sid = svc.json.id;

  const ids = seed((d) => {
    const v1 = pastVisit(d, { ago: 60, service: sid, notes: 'Curl C, 8 min' });
    const v2 = pastVisit(d, { ago: 30, service: sid });
    const v3 = pastVisit(d, { ago: 14, status: 'no_show', service: sid });
    const v4 = pastVisit(d, { ago: 3, status: 'booked', service: sid }); // came in, never checked out
    // v2 was checked out: the lift plus a serum, paid half card half cash.
    const inv = Number(d.prepare(`INSERT INTO invoices (number, client_id, appointment_id, issue_date, status) VALUES ('T-1', ?, ?, ?, 'paid')`)
      .run(clientId, v2, daysAgo(30)).lastInsertRowid);
    d.prepare('INSERT INTO invoice_items (invoice_id, description, qty, unit_cents) VALUES (?, ?, 1, 8500)').run(inv, 'Lash Lift');
    d.prepare('INSERT INTO invoice_items (invoice_id, description, qty, unit_cents, product_id) VALUES (?, ?, 1, 3000, NULL)').run(inv, 'Tint');
    d.prepare(`INSERT INTO payments (invoice_id, amount_cents, method, paid_at) VALUES (?, 6000, 'card', ?), (?, 5500, 'cash', ?)`)
      .run(inv, daysAgo(30), inv, daysAgo(30));
    d.prepare('INSERT INTO reviews (appointment_id, client_id, staff_id, rating, comment) VALUES (?, ?, 1, 5, ?)').run(v2, clientId, 'Loved it');
    return { v1, v2, v3, v4 };
  });

  const h = await history();
  assert.deepEqual(h.log.map((v) => v.id), [ids.v4, ids.v3, ids.v2, ids.v1], 'newest first');
  const byId = Object.fromEntries(h.log.map((v) => [v.id, v]));

  assert.equal(byId[ids.v1].state, 'completed');
  assert.equal(byId[ids.v1].booked[0].name, 'Lash Lift');
  assert.equal(byId[ids.v1].booked[0].cents, 8500);
  assert.equal(byId[ids.v1].booked[0].minutes, 45);
  assert.equal(byId[ids.v1].notes, 'Curl C, 8 min');
  assert.ok(byId[ids.v1].staff, 'who did it');

  const paid = byId[ids.v2];
  assert.deepEqual(paid.invoices[0].lines.map((l) => [l.name, l.cents]), [['Lash Lift', 8500], ['Tint', 3000]]);
  assert.equal(paid.invoices[0].paid_cents, 11500);
  assert.deepEqual(paid.invoices[0].methods.sort(), ['card', 'cash']);
  assert.deepEqual(paid.review, { rating: 5, comment: 'Loved it' });

  assert.equal(byId[ids.v3].state, 'no_show');
  assert.equal(byId[ids.v4].state, 'unmarked', 'past but never checked out is said so, not called upcoming');

  const s = h.summary;
  assert.equal(s.visits, 3, 'two completed plus one that happened but was not checked out');
  assert.equal(s.unmarked, 1);
  assert.equal(s.no_shows, 1);
  assert.equal(s.spent_cents, 11500, 'what was actually paid');
  assert.equal(s.first_visit, daysAgo(60));
  assert.equal(s.last_visit, daysAgo(3));
  assert.equal(s.top_services[0].name, 'Lash Lift');
  assert.equal(s.every_days, Math.round(57 / 2));

  // The list agrees with the page.
  const list = await k.api('GET', '/api/clients', { cookie });
  const row = (list.json.clients || list.json).find((c) => c.id === clientId);
  assert.equal(row.visit_count, 3);
  assert.equal(row.no_show_count, 1);
  assert.equal(row.last_visit, daysAgo(3));
  assert.equal(row.total_paid_cents, 11500);
});

test('renaming, repricing or deleting a service does not rewrite past visits', async () => {
  const svc = await k.api('POST', '/api/services', { cookie, body: { name: 'Brow Shape', duration_min: 30, price_cents: 4000 } });
  const sid = svc.json.id;
  const date = openDateAhead(9);
  const b = await k.api('POST', '/api/appointments', { cookie, body: { client_id: clientId, staff_id: 1, service_id: sid, date, start_min: 600, force: true } });
  assert.equal(b.status, 200, b.text);
  // Move it into the past and mark it done, as if it happened a while ago.
  seed((d) => d.prepare("UPDATE appointments SET date = ?, status = 'completed' WHERE id = ?").run(daysAgo(90), b.json.id));

  await k.api('PUT', `/api/services/${sid}`, { cookie, body: { name: 'Brow Sculpt Deluxe', duration_min: 50, price_cents: 9900 } });
  let v = (await history()).log.find((x) => x.id === b.json.id);
  assert.equal(v.booked[0].name, 'Brow Shape', 'the name it had on the day');
  assert.equal(v.booked[0].cents, 4000, 'the price it had on the day');
  assert.equal(v.booked[0].minutes, 30);

  seed((d) => { d.exec('PRAGMA foreign_keys = ON'); d.prepare('UPDATE appointments SET service_id = NULL WHERE id = ?').run(b.json.id); d.prepare('DELETE FROM services WHERE id = ?').run(sid); });
  v = (await history()).log.find((x) => x.id === b.json.id);
  assert.equal(v.booked[0].name, 'Brow Shape', 'still there after the service is gone');
});

test('cancellations say who and why; void invoices are left out; counter sales are listed', async () => {
  const { cx, sale } = seed((d) => {
    const cx = pastVisit(d, { ago: 20, status: 'cancelled', service: 9 });
    d.prepare("UPDATE appointments SET cancelled_by = 'client', cancel_reason = 'Sick' WHERE id = ?").run(cx);
    const vd = Number(d.prepare(`INSERT INTO invoices (number, client_id, appointment_id, issue_date, status) VALUES ('T-V', ?, ?, ?, 'void')`).run(clientId, cx, daysAgo(20)).lastInsertRowid);
    d.prepare('INSERT INTO invoice_items (invoice_id, description, qty, unit_cents) VALUES (?, ?, 1, 999)').run(vd, 'Voided');
    const sale = Number(d.prepare(`INSERT INTO invoices (number, client_id, issue_date, status) VALUES ('T-S', ?, ?, 'paid')`).run(clientId, daysAgo(10)).lastInsertRowid);
    d.prepare('INSERT INTO invoice_items (invoice_id, description, qty, unit_cents) VALUES (?, ?, 2, 2500)').run(sale, 'Lash Serum');
    d.prepare(`INSERT INTO payments (invoice_id, amount_cents, method, paid_at) VALUES (?, 5000, 'card', ?)`).run(sale, daysAgo(10));
    return { cx, sale };
  });
  const h = await history();
  const c = h.log.find((v) => v.id === cx && v.kind === 'visit');
  assert.equal(c.state, 'cancelled');
  assert.deepEqual([c.cancelled.by, c.cancelled.reason], ['client', 'Sick']);
  assert.deepEqual(c.invoices, [], 'a void invoice is not money taken');
  assert.equal(h.summary.cancelled_by_client, 1);

  const s = h.log.find((v) => v.kind === 'sale' && v.id === sale);
  assert.equal(s.invoices[0].lines[0].name, 'Lash Serum');
  assert.equal(s.invoices[0].lines[0].cents, 5000);
  assert.equal(h.summary.visits, 4, 'a cancelled visit or a counter sale is not a visit');
  assert.equal(h.summary.spent_cents, 16500, 'a counter sale is money spent');
});

test('upcoming bookings sit apart from the history, soonest first', async () => {
  const near = await k.api('POST', '/api/appointments', { cookie, body: { client_id: clientId, staff_id: 1, service_id: 9, date: openDateAhead(4), start_min: 660, force: true } });
  const far = await k.api('POST', '/api/appointments', { cookie, body: { client_id: clientId, staff_id: 1, service_id: 9, date: openDateAhead(12), start_min: 660, force: true } });
  const h = await history();
  assert.deepEqual(h.upcoming.map((v) => v.id), [near.json.id, far.json.id]);
  assert.ok(!h.log.some((v) => v.id === near.json.id), 'not in the past log');
  assert.equal(h.summary.upcoming, 2);
});

test('someone else\'s client id is a 404', async () => {
  const r = await k.api('GET', '/api/clients/999999/history', { cookie });
  assert.equal(r.status, 404);
});
