// Booking requests — "they pick a time, you approve".
//
// A business that wants its menu and its free times on show, but wants to say
// yes to each booking before it is real. The client does everything they would
// on a normal booking page: picks services, a time, types their details, agrees
// to any consent wording. Instead of an appointment, that makes a REQUEST. The
// time is held, the owner's phone is told, and the owner taps Accept or
// Decline. Accept turns the request into the booking it would have been,
// through the very same code that books everybody else, so the confirmation,
// the reminder, the consent record and the patch test all happen exactly as
// they always do.
//
// Its own table, like booking invites, and for the same reason
// (docs/09-consultation-first.md): an appointment that might not be real leaks
// into counts, reminders, reports and the diary, and every one of those then
// has to learn to ignore it. Only an ACCEPTED request has an appointment
// behind it. See docs/15-approve-bookings.md.
import { db, getSetting } from './db.js';

/** SQLite's datetime('now') format, for comparing against stored timestamps. */
const nowSql = () => new Date().toISOString().slice(0, 19).replace('T', ' ');

/**
 * Is "they pick a time, you approve" switched on?
 *
 * Consultation-first wins when both are on: that mode closes the booking page
 * altogether, so there is nothing for a client to pick from and nothing to
 * approve.
 */
export function approveMode() {
  return getSetting('approve_bookings', '0') === '1' && getSetting('consult_mode', '0') !== '1';
}

/**
 * How long a request holds its time while it waits for an answer.
 *
 * Bounded at both ends: an hour is the least that gives a busy owner a chance
 * to see it, and a fortnight is the most a client can sensibly be left
 * wondering. A request also stops holding the moment its own time passes.
 */
export function expiryHours() {
  const n = Number(getSetting('request_expiry_hours', '48'));
  if (!Number.isFinite(n)) return 48;
  return Math.min(336, Math.max(1, Math.floor(n)));
}

/**
 * Times held by waiting requests for one team member on one date — the main
 * appointment and, when one was needed, its patch test.
 *
 * Shaped exactly like blocksFor() so freeSlotsFor can push it straight onto the
 * busy list. `exceptId` lets the request being accepted ignore its own hold.
 */
export function heldSlotsFor(staffId, date, { exceptId = 0 } = {}) {
  const now = nowSql();
  const ex = Number(exceptId) || 0;
  const main = db.prepare(
    `SELECT start_min, end_min FROM booking_requests
      WHERE status = 'pending' AND staff_id = ? AND date = ? AND id != ?
        AND (expires_at = '' OR expires_at > ?)`
  ).all(staffId, date, ex, now);
  const patch = db.prepare(
    `SELECT patch_start_min AS start_min, patch_end_min AS end_min FROM booking_requests
      WHERE status = 'pending' AND patch_staff_id = ? AND patch_date = ? AND id != ?
        AND (expires_at = '' OR expires_at > ?)`
  ).all(staffId, date, ex, now);
  return [...main, ...patch];
}

/** A waiting request sitting across this range, if there is one. */
export function heldConflict(staffId, date, startMin, endMin, { exceptId = 0 } = {}) {
  return db.prepare(
    `SELECT * FROM booking_requests
      WHERE status = 'pending' AND staff_id = ? AND date = ? AND id != ?
        AND start_min < ? AND end_min > ?
        AND (expires_at = '' OR expires_at > ?)
      LIMIT 1`
  ).get(staffId, date, Number(exceptId) || 0, endMin, startMin, nowSql()) || null;
}

/**
 * Write the request.
 *
 * Validation lives in the booking route, which has run every check a booking
 * gets before it arrives here. `payload` is the booking exactly as asked for,
 * kept so that Accept can put it through the same route later.
 */
export function create({
  staffId, serviceIds, date, startMin, endMin, patch = null,
  clientId = null, firstName = '', lastName = '', email = '', phone = '', notes = '',
  payload = {},
}) {
  const expires = new Date(Date.now() + expiryHours() * 3600000)
    .toISOString().slice(0, 19).replace('T', ' ');
  const info = db.prepare(
    `INSERT INTO booking_requests
       (status, staff_id, service_ids, date, start_min, end_min,
        patch_staff_id, patch_date, patch_start_min, patch_end_min,
        client_id, first_name, last_name, email, phone, notes, payload, expires_at)
     VALUES ('pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(staffId, serviceIds.join(','), date, startMin, endMin,
    patch ? patch.staffId : null, patch ? patch.date : '', patch ? patch.start : null,
    patch ? patch.start + patch.duration : null,
    clientId || null, String(firstName).slice(0, 100), String(lastName).slice(0, 100),
    String(email).slice(0, 200).toLowerCase(), String(phone).slice(0, 50),
    String(notes).slice(0, 1000), JSON.stringify(payload), expires);
  return byId(Number(info.lastInsertRowid));
}

export function byId(id) {
  return db.prepare('SELECT * FROM booking_requests WHERE id = ?').get(Number(id) || 0) || null;
}

/**
 * Claim a waiting request for a decision, so a double tap (or the owner's
 * phone and laptop at once) cannot accept it twice. Returns false if it was
 * no longer waiting.
 */
export function claimForDecision(id) {
  return db.prepare(
    "UPDATE booking_requests SET status = 'deciding' WHERE id = ? AND status = 'pending'"
  ).run(Number(id)).changes === 1;
}

/** Put a request back to waiting after an Accept that could not go through. */
export function release(id) {
  db.prepare("UPDATE booking_requests SET status = 'pending' WHERE id = ? AND status = 'deciding'").run(Number(id));
}

export function markAccepted(id, appointmentId) {
  db.prepare(
    `UPDATE booking_requests SET status = 'accepted', appointment_id = ?, decided_at = ?
      WHERE id = ?`
  ).run(appointmentId, nowSql(), Number(id));
}

export function markDeclined(id, note = '') {
  db.prepare(
    `UPDATE booking_requests SET status = 'declined', decline_note = ?, decided_at = ?
      WHERE id = ?`
  ).run(String(note).slice(0, 600), nowSql(), Number(id));
}

/**
 * Requests that ran out of time: past their hold, or past the time they were
 * for. Each is retired exactly once — the UPDATE only counts a row it moved
 * from 'pending' — so the "we couldn't confirm" message can never go twice.
 *
 * `isPast(date, startMin)` is passed in because "now" in the business's own
 * time zone is worked out in the route layer.
 */
export function expireStale(isPast) {
  const now = nowSql();
  const rows = db.prepare("SELECT * FROM booking_requests WHERE status = 'pending'").all();
  const out = [];
  const upd = db.prepare(
    "UPDATE booking_requests SET status = 'expired', decided_at = ? WHERE id = ? AND status = 'pending'"
  );
  for (const r of rows) {
    const ranOut = (r.expires_at && r.expires_at <= now) || isPast(r.date, r.start_min);
    if (ranOut && upd.run(now, r.id).changes === 1) out.push(byId(r.id));
  }
  return out;
}
