// SQLite persistence via Node's built-in node:sqlite — zero external dependencies.
// The whole business lives in one file: data/kairo.db (easy to back up / restore).
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword, verifyPassword } from './auth.js';
import { dateStr } from './util.js';
import { VERSION } from './version.js';
import { current, setOpenHook, DATA_DIR as TENANT_DATA_DIR } from './tenant.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
/** The data root. In multi-tenant mode each business has its own folder under it. */
export const DATA_DIR = TENANT_DATA_DIR;

/**
 * Is this database sitting somewhere that will be wiped?
 *
 * Render, Railway, Fly and Heroku all give a container a fresh filesystem on
 * every deploy and restart. Anything written inside the app's own folder goes
 * with it — so a salon that has been taking bookings for a month loses the lot
 * the next time the code is updated, silently, with no error anywhere.
 *
 * The fix is always the same: attach a persistent disk and point
 * KAIRO_DATA_DIR at its mount path. This detects the dangerous case so it can
 * be said out loud at boot and shown in the app, rather than discovered later.
 *
 * Returns null when the storage is safe, or when we can't tell — a plain VPS
 * keeps its disk, so there is nothing to warn about there.
 */
export function storageWarning() {
  const host = process.env.RENDER ? 'Render'
    : process.env.RAILWAY_ENVIRONMENT ? 'Railway'
      : process.env.FLY_APP_NAME ? 'Fly.io'
        : process.env.DYNO ? 'Heroku' : null;
  if (!host) return null;
  const dir = path.resolve(DATA_DIR);
  const appDir = path.resolve(ROOT);
  // Inside the checked-out app directory = on the container's own throwaway disk.
  if (dir !== appDir && !dir.startsWith(appDir + path.sep)) return null;
  return {
    host,
    dir,
    message: `This database is inside the app folder on ${host}, which is erased on every deploy `
      + 'and restart. Every client, booking and invoice would be lost. Attach a persistent disk '
      + 'and set KAIRO_DATA_DIR to its mount path (e.g. /var/data).',
  };
}

/**
 * The current business's database.
 *
 * Every module imports `db` and calls db.prepare()/db.exec() as if there were
 * one database. There is one — per tenant. This proxy resolves the handle at
 * call time from the tenant context (src/tenant.js), so thirteen thousand
 * lines of callers did not change when Kairo learned to serve many salons.
 * In single-tenant mode it is always DATA_DIR/kairo.db, exactly as before.
 */
export const db = new Proxy({}, {
  get(_, prop) {
    const real = current().db;
    const v = real[prop];
    return typeof v === 'function' ? v.bind(real) : v;
  },
});

/** Size of the database file on disk — the whole business, in bytes. */
export function dbFileBytes() {
  try { return fs.statSync(current().dbPath).size; } catch { return 0; }
}

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS users (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      name       TEXT NOT NULL,
      email      TEXT NOT NULL UNIQUE,
      pass_hash  TEXT NOT NULL,
      salt       TEXT NOT NULL,
      role       TEXT NOT NULL DEFAULT 'owner',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS staff (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      name       TEXT NOT NULL,
      title      TEXT NOT NULL DEFAULT '',
      color      TEXT NOT NULL DEFAULT '#3987e5',
      active     INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS clients (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      first_name TEXT NOT NULL,
      last_name  TEXT NOT NULL DEFAULT '',
      email      TEXT NOT NULL DEFAULT '',
      phone      TEXT NOT NULL DEFAULT '',
      notes      TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS services (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      name         TEXT NOT NULL,
      category     TEXT NOT NULL DEFAULT 'General',
      duration_min INTEGER NOT NULL DEFAULT 30,
      price_cents  INTEGER NOT NULL DEFAULT 0,
      price_type   TEXT NOT NULL DEFAULT 'fixed', -- fixed|from|free
      description  TEXT NOT NULL DEFAULT '',
      active       INTEGER NOT NULL DEFAULT 1,
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id  INTEGER REFERENCES clients(id) ON DELETE SET NULL,
      staff_id   INTEGER NOT NULL REFERENCES staff(id),
      service_id INTEGER REFERENCES services(id) ON DELETE SET NULL,
      date       TEXT NOT NULL,             -- YYYY-MM-DD
      start_min  INTEGER NOT NULL,          -- minutes from midnight
      end_min    INTEGER NOT NULL,
      status     TEXT NOT NULL DEFAULT 'booked', -- booked|confirmed|completed|cancelled|no_show
      notes      TEXT NOT NULL DEFAULT '',
      source     TEXT NOT NULL DEFAULT 'staff',  -- staff|online
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_appointments_date  ON appointments(date);
    CREATE INDEX IF NOT EXISTS idx_appointments_staff ON appointments(staff_id, date);

    -- One appointment can bundle several services (e.g. Colour + Blow Dry).
    -- appointments.service_id stays as the "primary" (first) service for
    -- backward compatibility; this table holds the full ordered list.
    CREATE TABLE IF NOT EXISTS appointment_services (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      appointment_id INTEGER NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
      service_id     INTEGER REFERENCES services(id) ON DELETE SET NULL,
      sort_order     INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_appt_services ON appointment_services(appointment_id);

    -- Retail products sold at the counter (POS) alongside services.
    CREATE TABLE IF NOT EXISTS products (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      name          TEXT NOT NULL,
      category      TEXT NOT NULL DEFAULT 'General',
      supplier      TEXT NOT NULL DEFAULT '',
      sku           TEXT NOT NULL DEFAULT '',
      barcode       TEXT NOT NULL DEFAULT '',
      retail_cents  INTEGER NOT NULL DEFAULT 0,
      cost_cents    INTEGER NOT NULL DEFAULT 0,
      stock_qty     INTEGER NOT NULL DEFAULT 0,
      low_stock_at  INTEGER NOT NULL DEFAULT 3,
      image         TEXT NOT NULL DEFAULT '',   -- data: URI, like brand images
      taxable       INTEGER NOT NULL DEFAULT 1, -- GST applies
      active        INTEGER NOT NULL DEFAULT 1,
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      number         TEXT NOT NULL UNIQUE,
      client_id      INTEGER REFERENCES clients(id) ON DELETE SET NULL,
      appointment_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL,
      issue_date     TEXT NOT NULL,
      due_date       TEXT NOT NULL DEFAULT '',
      status         TEXT NOT NULL DEFAULT 'draft', -- draft|sent|paid|void
      tax_rate       REAL NOT NULL DEFAULT 0,
      discount_cents INTEGER NOT NULL DEFAULT 0,
      notes          TEXT NOT NULL DEFAULT '',
      created_at     TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS invoice_items (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id  INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      description TEXT NOT NULL DEFAULT '',
      qty         REAL NOT NULL DEFAULT 1,
      unit_cents  INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_invoice_items ON invoice_items(invoice_id);

    CREATE TABLE IF NOT EXISTS payments (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id   INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      amount_cents INTEGER NOT NULL,
      method       TEXT NOT NULL DEFAULT 'card', -- card|cash|transfer|other
      paid_at      TEXT NOT NULL,
      note         TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_payments ON payments(invoice_id);

    CREATE TABLE IF NOT EXISTS locations (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      name       TEXT NOT NULL,
      address    TEXT NOT NULL DEFAULT '',
      phone      TEXT NOT NULL DEFAULT '',
      active     INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS messages (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      appointment_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL,
      client_id      INTEGER REFERENCES clients(id) ON DELETE SET NULL,
      channel        TEXT NOT NULL DEFAULT 'email',  -- email|sms
      kind           TEXT NOT NULL DEFAULT 'reminder', -- confirmation|reminder|receipt|review_request|test
      to_addr        TEXT NOT NULL DEFAULT '',
      subject        TEXT NOT NULL DEFAULT '',
      body           TEXT NOT NULL DEFAULT '',
      status         TEXT NOT NULL DEFAULT 'queued', -- queued|sent|failed|skipped
      detail         TEXT NOT NULL DEFAULT '',
      send_after     TEXT NOT NULL DEFAULT '',       -- local 'YYYY-MM-DD HH:MM'
      sent_at        TEXT NOT NULL DEFAULT '',
      created_at     TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_messages_status ON messages(status, send_after);

    CREATE TABLE IF NOT EXISTS reviews (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      appointment_id INTEGER UNIQUE NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
      client_id      INTEGER REFERENCES clients(id) ON DELETE SET NULL,
      staff_id       INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      rating         INTEGER NOT NULL, -- 1..5
      comment        TEXT NOT NULL DEFAULT '',
      response       TEXT NOT NULL DEFAULT '',
      created_at     TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Owner-only blocked time (lunch, training, holiday…). Blocked periods are
    -- removed from online-booking availability; the reason is never shown to
    -- customers, only on the owner's calendar. staff_id NULL = the whole team.
    CREATE TABLE IF NOT EXISTS time_blocks (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      staff_id   INTEGER REFERENCES staff(id) ON DELETE CASCADE,
      date       TEXT NOT NULL,             -- YYYY-MM-DD
      start_min  INTEGER NOT NULL,          -- minutes from midnight
      end_min    INTEGER NOT NULL,
      reason     TEXT NOT NULL DEFAULT '',  -- owner's note, private
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_time_blocks_date ON time_blocks(date);

    -- When each team member works. Two kinds of row live here:
    --   the weekly pattern  → weekday 0-6, date ''
    --   a one-off for a day → weekday NULL, date 'YYYY-MM-DD'
    -- A one-off with working = 0 is a day off. See public/js/roster.js for how
    -- the two are resolved against each other and against opening hours.
    -- Clients waiting for a time that isn't free yet. The whole point of a
    -- waitlist is the moment a cancellation happens: that slot is money already
    -- earned and handed back, and somebody here has said in advance they want it.
    -- Marketing automations: one row per kind, off until the owner turns it on.
    -- Settings rather than code, because the words and the channel belong to
    -- the business — Kairo supplies a starting draft and then gets out of the way.
    CREATE TABLE IF NOT EXISTS automations (
      kind          TEXT PRIMARY KEY,
      enabled       INTEGER NOT NULL DEFAULT 0,
      channel       TEXT NOT NULL DEFAULT 'sms',   -- sms|email|both
      subject       TEXT NOT NULL DEFAULT '',
      body          TEXT NOT NULL DEFAULT '',
      cooldown_days INTEGER NOT NULL DEFAULT 14,
      max_per_day   INTEGER NOT NULL DEFAULT 20,
      last_run      TEXT NOT NULL DEFAULT '',
      updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- What an automation has already done, so it can never do it twice.
    --
    -- The ref column is what the send was ABOUT — an appointment id, a birthday
    -- year, a lapse. The unique index across (kind, client_id, ref) makes "once
    -- per first visit" and "once a year" true by construction rather than by a
    -- query remembering to check. A marketing message sent twice is the fastest
    -- way for a salon's regulars to start ignoring them.
    CREATE TABLE IF NOT EXISTS automation_sends (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      kind       TEXT NOT NULL,
      client_id  INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      message_id INTEGER REFERENCES messages(id) ON DELETE SET NULL,
      ref        TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_automation_once
      ON automation_sends(kind, client_id, ref);

    -- Someone who started booking and stopped.
    --
    -- This holds contact details for a person who never completed anything, so
    -- it is deliberately narrow, and four rules keep it that way. Nothing is
    -- written unless the owner has switched the follow-up on. Nothing is
    -- written until they have typed a first name AND a way to reach them, so
    -- arriving on the page records nobody. Nothing is written for somebody who
    -- is not already a client — a first-timer never agreed to be contacted and
    -- has no unsubscribe to honour, so there is no purpose in keeping them.
    -- And everything unconverted is deleted after seven days, whether or not
    -- the follow-up is still on, because the booking page promises exactly that
    -- above the button in words the customer read before typing.
    CREATE TABLE IF NOT EXISTS booking_attempts (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      first_name  TEXT NOT NULL DEFAULT '',
      email       TEXT NOT NULL DEFAULT '',
      phone       TEXT NOT NULL DEFAULT '',
      service_id  INTEGER REFERENCES services(id) ON DELETE SET NULL,
      date        TEXT NOT NULL DEFAULT '',
      start_min   INTEGER,
      client_id   INTEGER REFERENCES clients(id) ON DELETE CASCADE,
      converted   INTEGER NOT NULL DEFAULT 0,
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_attempts_open ON booking_attempts(converted, created_at);

    CREATE TABLE IF NOT EXISTS waitlist (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id  INTEGER REFERENCES clients(id) ON DELETE CASCADE,
      service_id INTEGER REFERENCES services(id) ON DELETE SET NULL,
      staff_id   INTEGER REFERENCES staff(id) ON DELETE SET NULL,  -- NULL = anyone
      -- Which weekdays suit them, as a CSV of 0-6. Empty means any day.
      weekdays   TEXT NOT NULL DEFAULT '',
      -- The window they are interested in, so a waitlist entry from March isn't
      -- still being offered slots in August.
      from_date  TEXT NOT NULL DEFAULT '',
      until_date TEXT NOT NULL DEFAULT '',
      note       TEXT NOT NULL DEFAULT '',
      status     TEXT NOT NULL DEFAULT 'waiting',  -- waiting|offered|booked|removed
      offered_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_waitlist_status ON waitlist(status);

    CREATE TABLE IF NOT EXISTS staff_shifts (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      staff_id   INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
      weekday    INTEGER,                       -- 0=Sun … 6=Sat, NULL for a one-off
      date       TEXT NOT NULL DEFAULT '',      -- '' for the weekly pattern
      start_min  INTEGER NOT NULL DEFAULT 0,
      end_min    INTEGER NOT NULL DEFAULT 0,
      working    INTEGER NOT NULL DEFAULT 1,    -- 0 = explicitly not working
      note       TEXT NOT NULL DEFAULT '',      -- "Annual leave", owner-only
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    -- One row per member per weekday, and per member per date: writing a shift
    -- replaces what was there rather than stacking a second one behind it.
    CREATE UNIQUE INDEX IF NOT EXISTS idx_shift_weekly ON staff_shifts(staff_id, weekday) WHERE date = '';
    CREATE UNIQUE INDEX IF NOT EXISTS idx_shift_date ON staff_shifts(staff_id, date) WHERE date != '';

    -- ── Treatment records ───────────────────────────────────────────────────
    --
    -- Everything below holds HEALTH INFORMATION, which the Australian Privacy
    -- Principles treat as a higher-sensitivity category than anything else in
    -- this file. That is the reason it lives in its own tables rather than as
    -- extra columns on clients: the client list, the CSV export, the duplicate
    -- finder and half a dozen SELECTs elsewhere all read the clients table, and
    -- a pregnancy flag added as a column there would eventually be exported by
    -- a query written for something else entirely. Separate tables mean the
    -- only code that can spill this is code that asked for it by name.
    --
    -- Kairo STORES these records. It never decides whether a treatment is safe.

    -- What a service needs before it can be booked. One row per service per
    -- kind, so a colour can require both a patch test and a signed consent.
    CREATE TABLE IF NOT EXISTS service_requirements (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      service_id   INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
      kind         TEXT NOT NULL,                   -- patch_test|consent
      valid_months INTEGER NOT NULL DEFAULT 6,      -- how long a patch test lasts
      consent_text TEXT NOT NULL DEFAULT '',        -- the wording, for kind=consent
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_service_req ON service_requirements(service_id, kind);

    -- Contraindications as real fields rather than a sentence buried in a note.
    -- One row per client, created the first time anything is recorded.
    CREATE TABLE IF NOT EXISTS client_safety (
      client_id   INTEGER PRIMARY KEY REFERENCES clients(id) ON DELETE CASCADE,
      pregnant    INTEGER NOT NULL DEFAULT 0,
      allergies   TEXT NOT NULL DEFAULT '',
      medications TEXT NOT NULL DEFAULT '',
      conditions  TEXT NOT NULL DEFAULT '',
      notes       TEXT NOT NULL DEFAULT '',
      updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
      updated_by  TEXT NOT NULL DEFAULT ''
    );

    -- Patch tests, kept as a history rather than a single date. A test that
    -- FAILED is the most important row in this table and overwriting it with
    -- the next one would destroy the only evidence that matters.
    CREATE TABLE IF NOT EXISTS patch_tests (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id   INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      service_id  INTEGER REFERENCES services(id) ON DELETE SET NULL, -- NULL = covers everything
      tested_on   TEXT NOT NULL,                    -- YYYY-MM-DD
      result      TEXT NOT NULL DEFAULT 'pass',     -- pass|fail
      product     TEXT NOT NULL DEFAULT '',
      note        TEXT NOT NULL DEFAULT '',
      recorded_by TEXT NOT NULL DEFAULT '',
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_patch_client ON patch_tests(client_id, tested_on);

    -- The exact wording agreed to, copied in at the moment of agreement.
    -- Deliberately NOT a foreign key to the requirement's text: a tick against
    -- a form that has since been edited is not a record of what anyone agreed
    -- to, and that difference is the whole point of keeping consents at all.
    CREATE TABLE IF NOT EXISTS consents (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id      INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      appointment_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL,
      service_id     INTEGER REFERENCES services(id) ON DELETE SET NULL,
      service_name   TEXT NOT NULL DEFAULT '',      -- kept as text: services get renamed
      body           TEXT NOT NULL,
      typed_name     TEXT NOT NULL,
      taken_by       TEXT NOT NULL DEFAULT '',      -- client|the staff name who recorded it
      agreed_at      TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_consents_client ON consents(client_id);

    -- Before/after photos, stored as data URIs the way brand images already
    -- are. The persistent disk is 1 GB; see PHOTO_MAX_BYTES in safety.js for
    -- the cap that keeps this from eating it.
    CREATE TABLE IF NOT EXISTS treatment_photos (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id      INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      appointment_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL,
      kind           TEXT NOT NULL DEFAULT 'after', -- before|after
      image          TEXT NOT NULL,
      note           TEXT NOT NULL DEFAULT '',
      bytes          INTEGER NOT NULL DEFAULT 0,
      created_at     TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_photos_client ON treatment_photos(client_id);
    CREATE INDEX IF NOT EXISTS idx_photos_appt ON treatment_photos(appointment_id);

    -- The owner's phones. One row per device token, so reinstalling the app on
    -- the same phone updates rather than accumulates. Tokens are Apple's
    -- handles, not secrets about the salon, but they identify a physical phone
    -- so they are treated like one: never exported, never shown.
    CREATE TABLE IF NOT EXISTS devices (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id       INTEGER REFERENCES users(id) ON DELETE CASCADE,
      token         TEXT NOT NULL UNIQUE,
      platform      TEXT NOT NULL DEFAULT 'ios',   -- ios|android
      name          TEXT NOT NULL DEFAULT '',      -- "Sha's iPhone", as the phone reports itself
      last_push_at  TEXT NOT NULL DEFAULT '',
      failed_at     TEXT NOT NULL DEFAULT '',      -- Apple said this token is dead
      failed_reason TEXT NOT NULL DEFAULT '',
      last_seen_at  TEXT NOT NULL DEFAULT (datetime('now')),
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_devices_user ON devices(user_id);
  `);
  migrate();
}

/** Additive column migrations so existing v1 databases upgrade in place. */
function migrate() {
  const addColumn = (table, column, ddl) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  };
  addColumn('staff', 'location_id', 'location_id INTEGER REFERENCES locations(id)');
  // The last time Apple refused an alert for this phone, and why. Cleared by
  // the next one it accepts. Unlike failed_at, the phone is still tried: a
  // refusal like this is usually about Kairo's key, not about the phone.
  addColumn('devices', 'last_error', "last_error TEXT NOT NULL DEFAULT ''");
  addColumn('devices', 'last_error_at', "last_error_at TEXT NOT NULL DEFAULT ''");
  addColumn('appointments', 'deposit_cents', "deposit_cents INTEGER NOT NULL DEFAULT 0");
  addColumn('appointments', 'deposit_status', "deposit_status TEXT NOT NULL DEFAULT ''"); // ''|pending|paid
  addColumn('appointments', 'stripe_session_id', "stripe_session_id TEXT NOT NULL DEFAULT ''");
  addColumn('services', 'price_type', "price_type TEXT NOT NULL DEFAULT 'fixed'");
  // A photo of each service on the booking page ("this is what a hybrid set
  // looks like"). The picture itself lives in service_photos, so the many
  // places that read the menu never carry images around; photo_v is just
  // enough to know there is one and to bust a cached copy when it changes.
  addColumn('services', 'photo_v', "photo_v TEXT NOT NULL DEFAULT ''");
  addColumn('appointments', 'terms_agreed_at', "terms_agreed_at TEXT NOT NULL DEFAULT ''");
  // What each service was called, cost and took when it was booked, kept on the
  // visit itself. Without it a client's history quietly rewrites itself when a
  // service is renamed or repriced, and goes blank when one is deleted.
  // Filled once, from the menu as it stands, when the columns first arrive.
  // Only then: run on every boot it would keep rewriting rows, and a database
  // moved between servers would no longer match itself.
  const snapNew = !db.prepare("SELECT 1 FROM pragma_table_info('appointment_services') WHERE name = 'svc_name'").get();
  addColumn('appointment_services', 'svc_name', "svc_name TEXT NOT NULL DEFAULT ''");
  addColumn('appointment_services', 'price_cents', 'price_cents INTEGER');
  addColumn('appointment_services', 'price_type', "price_type TEXT NOT NULL DEFAULT ''");
  addColumn('appointment_services', 'duration_min', 'duration_min INTEGER');
  if (snapNew) db.exec(`UPDATE appointment_services SET
      svc_name = COALESCE((SELECT name FROM services WHERE id = appointment_services.service_id), ''),
      price_cents = (SELECT price_cents FROM services WHERE id = appointment_services.service_id),
      price_type = COALESCE((SELECT price_type FROM services WHERE id = appointment_services.service_id), ''),
      duration_min = (SELECT duration_min FROM services WHERE id = appointment_services.service_id)
    WHERE svc_name = '' AND service_id IS NOT NULL`);
  db.exec(`
    CREATE TABLE IF NOT EXISTS service_photos (
      service_id  INTEGER PRIMARY KEY REFERENCES services(id) ON DELETE CASCADE,
      mime        TEXT NOT NULL,
      data        BLOB NOT NULL,
      updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  addColumn('appointments', 'review_token', "review_token TEXT NOT NULL DEFAULT ''");
  addColumn('messages', 'html', "html TEXT NOT NULL DEFAULT ''");
  addColumn('users', 'email_verified', 'email_verified INTEGER NOT NULL DEFAULT 0');
  addColumn('users', 'verify_token', "verify_token TEXT NOT NULL DEFAULT ''");
  addColumn('users', 'verify_sent_at', "verify_sent_at TEXT NOT NULL DEFAULT ''");
  // Bumped on password change / "sign out everywhere" to invalidate old cookies.
  addColumn('users', 'token_version', 'token_version INTEGER NOT NULL DEFAULT 0');
  // POS: link invoice line items to products (for inventory + purchase history),
  // track the Stripe Checkout session on the invoice, whether stock has been
  // decremented (exactly once), and the payment intent on payments (for refunds).
  addColumn('invoice_items', 'product_id', 'product_id INTEGER REFERENCES products(id) ON DELETE SET NULL');
  addColumn('invoices', 'stripe_session_id', "stripe_session_id TEXT NOT NULL DEFAULT ''");
  addColumn('invoices', 'pos_fulfilled', 'pos_fulfilled INTEGER NOT NULL DEFAULT 0');
  // Random per-sale token used as the Stripe idempotency key: unlike the
  // invoice id it can never collide after a demo reset re-uses id numbers.
  addColumn('invoices', 'pos_token', "pos_token TEXT NOT NULL DEFAULT ''");
  addColumn('payments', 'stripe_pi', "stripe_pi TEXT NOT NULL DEFAULT ''");
  // Whether the invoice's prices already include its GST. New invoices take it
  // from the salon's "prices include GST" setting; every invoice made before
  // that existed added the tax on top, so they start at 0 and keep the totals
  // they were paid at.
  addColumn('invoices', 'tax_inclusive', 'tax_inclusive INTEGER NOT NULL DEFAULT 0');
  // Self-service cancellation: the token is the client's link from their
  // confirmation message; who/when is kept so the owner can see at a glance
  // whether the client dropped out or the salon called it off.
  addColumn('appointments', 'cancel_token', "cancel_token TEXT NOT NULL DEFAULT ''");
  addColumn('appointments', 'cancelled_at', "cancelled_at TEXT NOT NULL DEFAULT ''");
  addColumn('appointments', 'cancelled_by', "cancelled_by TEXT NOT NULL DEFAULT ''"); // ''|client|owner
  addColumn('appointments', 'cancel_reason', "cancel_reason TEXT NOT NULL DEFAULT ''");
  // What the appointment was before it was cancelled, so an undo can put it
  // back exactly as it stood rather than guessing at 'booked'.
  addColumn('appointments', 'prev_status', "prev_status TEXT NOT NULL DEFAULT ''");

  // "Don't send me offers." Separate from having no email address, and separate
  // from the cooldown, because it is the client's decision rather than a timing
  // rule — it never expires and no campaign may override it. Confirmations,
  // reminders and receipts still go: those are the appointment they booked, not
  // marketing, and a client who opted out of offers still needs to know what
  // time to turn up.
  // ── Attribution ───────────────────────────────────────────────────────────
  // Which message led to which booking. Without this every "recovered revenue"
  // figure is an estimate wearing the clothes of a fact, and an owner who
  // catches one of those stops believing the rest of the screen.
  //
  // Deliberately NOT done by widening appointments.source. That column means
  // "how it was entered" — staff or online — and two things already depend on
  // it reading exactly that: the dashboard's online-bookings count and the
  // calendar's ⚡ online badge. Somebody who books through a win-back text did
  // book online; they should keep counting as one. So attribution is its own
  // dimension beside it, not a replacement for it.
  addColumn('messages', 'token', "token TEXT NOT NULL DEFAULT ''");
  db.exec('CREATE INDEX IF NOT EXISTS idx_messages_token ON messages(token)');
  addColumn('appointments', 'source_message_id',
    'source_message_id INTEGER REFERENCES messages(id) ON DELETE SET NULL');
  addColumn('appointments', 'referrer_client_id',
    'referrer_client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL');

  // ── Bringing new people in ────────────────────────────────────────────────
  //
  // The answer to a marketplace, without building one. A client gets a link;
  // somebody who books through it is recorded against them, and both sides get
  // whatever the owner decided to offer.
  //
  // The token lives on the client rather than on a campaign because it is meant
  // to be theirs for good — texted to a sister once and still working two years
  // later. Minted on first use, so a client who is never given one never has a
  // token to leak.
  addColumn('clients', 'referral_token', "referral_token TEXT NOT NULL DEFAULT ''");
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_clients_referral ON clients(referral_token) WHERE referral_token != ''");

  // How somebody says they found the salon, in their own words from a short
  // list. Deliberately NOT appointments.source — that column means "how it was
  // entered", staff or online, and the dashboard's online-booking count depends
  // on it reading exactly that. Squeezing "Instagram" in there would quietly
  // break a number the owner already trusts.
  addColumn('appointments', 'heard_from', "heard_from TEXT NOT NULL DEFAULT ''");

  // Whether the review request was opened, and whether they went on to Google.
  // Two different facts: one says the message worked, the other says the review
  // probably happened. An owner chasing reviews needs to know which half is
  // failing before they can fix anything.
  addColumn('appointments', 'review_opened_at', "review_opened_at TEXT NOT NULL DEFAULT ''");
  addColumn('appointments', 'review_clicked_at', "review_clicked_at TEXT NOT NULL DEFAULT ''");
  addColumn('appointments', 'review_chased_at', "review_chased_at TEXT NOT NULL DEFAULT ''");

  // ── The slot a message was actually offering ──────────────────────────────
  //
  // "We've had 2:30 on Thursday come free" should land the client ON 2:30 on
  // Thursday, not on a general booking page where they hunt for it and give up.
  //
  // It hangs off the MESSAGE rather than off the link, and that is the whole
  // design. The alternative — service, staff, date and time as query
  // parameters — adds about thirty characters to every text, and an SMS
  // segment is 160. The salon pays for those characters. The token is already
  // in the link for attribution, so the offer travels for free by hanging off
  // the thing the token already names. It also means the offer is a record
  // rather than a claim: what was offered, to whom, for when, is answerable
  // afterwards instead of being lost in a URL somebody clicked once.
  //
  // Query parameters are still accepted by the booking page, because an owner
  // pasting a link into Instagram has no message to hang anything off. They
  // just are not what the salon's own texts use.
  // ── "Yes, I'll be there" ──────────────────────────────────────────────────
  //
  // A no-show costs a whole slot and there is nothing to sell in its place, so
  // the cheapest thing a salon can do about it is ask. The status column
  // already has 'confirmed' in it; this records WHEN, and by whom, which is
  // what separates a client who actively said yes from an owner who ticked the
  // box for them. The difference matters: only the first one is evidence the
  // client is actually coming.
  addColumn('appointments', 'confirmed_at', "confirmed_at TEXT NOT NULL DEFAULT ''");

  // ── The one client the usual rules should not apply to ────────────────────
  //
  // Blank means "whatever the salon's rule says", and almost everybody stays
  // blank. The two overrides exist because an automatic rule that cannot be
  // overruled is a rule that eventually insults somebody's best client:
  //   trusted — never ask this person for a deposit, whatever the count says.
  //   blocked — this person books by phone only.
  addColumn('clients', 'booking_rule', "booking_rule TEXT NOT NULL DEFAULT ''");

  addColumn('messages', 'offer_service_ids', "offer_service_ids TEXT NOT NULL DEFAULT ''");
  addColumn('messages', 'offer_staff_id', 'offer_staff_id INTEGER REFERENCES staff(id) ON DELETE SET NULL');
  addColumn('messages', 'offer_date', "offer_date TEXT NOT NULL DEFAULT ''");
  addColumn('messages', 'offer_start_min', 'offer_start_min INTEGER');
  // What a Kai message promised ("a free Deep Conditioning"), so the booking
  // it brings carries the promise into the diary.
  addColumn('messages', 'perk', "perk TEXT NOT NULL DEFAULT ''");

  // Birthday as MM-DD, never the year.
  //
  // The automation only needs the day, and a salon has no business holding
  // somebody's age — collecting less is both the privacy answer and the reason
  // clients will actually give it. Blank for almost everyone at first; the
  // field has to exist before it can start filling.
  addColumn('clients', 'birthday', "birthday TEXT NOT NULL DEFAULT ''");

  addColumn('clients', 'marketing_opt_out', 'marketing_opt_out INTEGER NOT NULL DEFAULT 0');
  // The client's own way out, without having to ask the salon.
  //
  // Generated lazily, the first time a marketing message actually goes to them,
  // so a client who is never sent an offer never has a token to leak. Kept per
  // client rather than per message: somebody who unsubscribes from one offer
  // means all of them, and a token that only worked for the email it came in
  // would be a worse promise than none.
  addColumn('clients', 'unsub_token', "unsub_token TEXT NOT NULL DEFAULT ''");
  // Which processor took the money for this booking. Kept per appointment
  // rather than read from settings at verify time: an owner who switches from
  // Stripe to Square must not make yesterday's pending payments unverifiable.
  addColumn('appointments', 'pay_provider', "pay_provider TEXT NOT NULL DEFAULT ''");

  // Sample data, marked as sample.
  //
  // A fresh Kairo seeds a demo salon so the screens are not empty on the first
  // login — fourteen clients with names, phone numbers and a year of history.
  // That is genuinely useful for looking around and genuinely dangerous the
  // moment a real business starts using it: the owner cannot tell their first
  // real client from Jeanen Brooks, the dashboard reports revenue that never
  // happened, and an automation switched on in week one tries to text people
  // who do not exist.
  //
  // A flag per row is what makes all three answerable. Every sample row can be
  // labelled on screen, removed in one press, and excluded from anything that
  // sends — and REAL rows are never touched by any of it, because the delete is
  // scoped to the flag rather than to "everything, probably".
  for (const t of ['clients', 'appointments', 'services', 'staff', 'products']) {
    addColumn(t, 'is_demo', 'is_demo INTEGER NOT NULL DEFAULT 0');
  }

  // ── The patch test and the treatment it clears ────────────────────────────
  //
  // Set on the PATCH TEST appointment, naming the colour it was booked for.
  // That direction rather than the other because the patch test is the row
  // that would otherwise be a mystery in the diary — a free ten-minute slot on
  // Thursday with no explanation — and because "is this booking still waiting
  // on a test" is then one query rather than a column that has to be kept
  // truthful as the test passes, fails or gets cancelled.
  addColumn('appointments', 'patch_for_id',
    'patch_for_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL');

  // ── Consultation-first booking ────────────────────────────────────────────
  // One slot, held, with a link the owner pastes into a conversation. See
  // docs/09-consultation-first.md. Its own table rather than an appointment
  // with a flag: an appointment that might not be real leaks into counts,
  // reminders and the diary, and every one of those then has to learn to
  // ignore it.
  db.exec(`
    CREATE TABLE IF NOT EXISTS booking_invites (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      token        TEXT NOT NULL UNIQUE,
      client_id    INTEGER REFERENCES clients(id) ON DELETE SET NULL,
      staff_id     INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
      service_ids  TEXT NOT NULL DEFAULT '',      -- csv, first is primary
      date         TEXT NOT NULL,                 -- YYYY-MM-DD
      start_min    INTEGER NOT NULL,
      end_min      INTEGER NOT NULL,
      price_cents  INTEGER NOT NULL DEFAULT 0,
      note         TEXT NOT NULL DEFAULT '',      -- shown to the client
      -- open|claimed|paid|confirmed|expired|cancelled|declined.
      -- Only 'confirmed' has an appointment behind it.
      status       TEXT NOT NULL DEFAULT 'open',
      appointment_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL,
      client_name  TEXT NOT NULL DEFAULT '',
      client_email TEXT NOT NULL DEFAULT '',
      client_phone TEXT NOT NULL DEFAULT '',
      pay_mode     TEXT NOT NULL DEFAULT '',      -- checkout|link|none, as at send time
      -- This invite's own payment link, overriding the salon-wide one. A
      -- consultation is where a price is agreed, so it is also where a
      -- one-off Stripe/PayPal link for that price gets pasted.
      pay_link     TEXT NOT NULL DEFAULT '',
      -- When the client actually opened the payment page. "I have paid"
      -- cannot be tapped before this: see docs/09-consultation-first.md.
      link_opened_at TEXT NOT NULL DEFAULT '',
      pay_ref      TEXT NOT NULL DEFAULT '',      -- provider session id
      pay_provider TEXT NOT NULL DEFAULT '',
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at   TEXT NOT NULL DEFAULT '',
      claimed_at   TEXT NOT NULL DEFAULT '',
      paid_at      TEXT NOT NULL DEFAULT '',
      confirmed_at TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_invites_slot ON booking_invites(date, staff_id);
    CREATE INDEX IF NOT EXISTS idx_invites_status ON booking_invites(status);
  `);

  // ── Booking requests: they pick a time, you approve ───────────────────────
  // docs/15-approve-bookings.md. A held time and the booking as it was asked
  // for, waiting for the owner's Accept. Its own table for the same reason as
  // booking_invites: only an ACCEPTED request has an appointment behind it.
  db.exec(`
    CREATE TABLE IF NOT EXISTS booking_requests (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      -- pending|deciding|accepted|declined|expired. Only 'accepted' has an
      -- appointment behind it; 'deciding' is the moment between a tap on
      -- Accept and the booking existing, so a double tap cannot book twice.
      status          TEXT NOT NULL DEFAULT 'pending',
      staff_id        INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
      service_ids     TEXT NOT NULL DEFAULT '',     -- csv, first is primary
      date            TEXT NOT NULL,                -- YYYY-MM-DD
      start_min       INTEGER NOT NULL,
      end_min         INTEGER NOT NULL,
      -- The patch test the booking needs first, held alongside it.
      patch_staff_id  INTEGER,
      patch_date      TEXT NOT NULL DEFAULT '',
      patch_start_min INTEGER,
      patch_end_min   INTEGER,
      -- Who asked. A client record is matched if one exists, never created:
      -- a declined request must not leave somebody in the client list.
      client_id       INTEGER REFERENCES clients(id) ON DELETE SET NULL,
      first_name      TEXT NOT NULL DEFAULT '',
      last_name       TEXT NOT NULL DEFAULT '',
      email           TEXT NOT NULL DEFAULT '',
      phone           TEXT NOT NULL DEFAULT '',
      notes           TEXT NOT NULL DEFAULT '',
      -- The booking exactly as asked for, put through the booking route on Accept.
      payload         TEXT NOT NULL DEFAULT '{}',
      appointment_id  INTEGER REFERENCES appointments(id) ON DELETE SET NULL,
      decline_note    TEXT NOT NULL DEFAULT '',
      created_at      TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at      TEXT NOT NULL DEFAULT '',
      decided_at      TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_breq_slot ON booking_requests(date, staff_id);
    CREATE INDEX IF NOT EXISTS idx_breq_status ON booking_requests(status);
  `);

  // ── Special requests ──────────────────────────────────────────────────────
  // "Can you do Tuesday at seven?" when Tuesday at seven is not on the page.
  // Not the waitlist: that matches a freed slot automatically and only for a
  // day the salon already offers. This asks for anything, and the reply is the
  // product. See docs/11-special-requests.md.
  db.exec(`
    CREATE TABLE IF NOT EXISTS enquiries (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id   INTEGER REFERENCES clients(id) ON DELETE SET NULL,
      name        TEXT NOT NULL DEFAULT '',
      email       TEXT NOT NULL DEFAULT '',
      phone       TEXT NOT NULL DEFAULT '',
      -- What they were hoping for. The date is the easy half; when_text is the
      -- half that actually helps ("any evening after 6", "Sunday if you ever
      -- do them") and no date picker can hold it.
      want_date   TEXT NOT NULL DEFAULT '',
      when_text   TEXT NOT NULL DEFAULT '',
      service_id  INTEGER REFERENCES services(id) ON DELETE SET NULL,
      message     TEXT NOT NULL DEFAULT '',
      status      TEXT NOT NULL DEFAULT 'new',   -- new|done
      created_at  TEXT NOT NULL DEFAULT (datetime('now')),
      done_at     TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_enquiries_status ON enquiries(status, id);
  `);

  // ── Signing in from kairobookings.com ─────────────────────────────────────
  // login.kairobookings.com checks the password where the account lives, then
  // hands the browser to the salon's own address with one of these. The salon
  // swaps it for its ordinary session cookie. See docs/12-central-login.md.
  //
  // Only the HASH is stored. The token itself travels once, in a redirect, and
  // is worthless after: single use, and dead in sixty seconds either way.
  db.exec(`
    CREATE TABLE IF NOT EXISTS login_handoffs (
      token_hash  TEXT PRIMARY KEY,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at  TEXT NOT NULL,
      ip          TEXT NOT NULL DEFAULT '',
      user_agent  TEXT NOT NULL DEFAULT '',
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // ── "Forgot password?" ─────────────────────────────────────────────────────
  // A reset link is only ever sent to an address the owner has CONFIRMED.
  // Several accounts were set up under an email the owner does not read, and a
  // reset link in somebody else's inbox is a key to the business. See
  // docs/13-password-reset.md.
  //
  // Same shape as login_handoffs, for the same reasons: only the hash is kept,
  // it works once, and it dies on its own (thirty minutes).
  db.exec(`
    CREATE TABLE IF NOT EXISTS password_resets (
      token_hash  TEXT PRIMARY KEY,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at  TEXT NOT NULL,
      ip          TEXT NOT NULL DEFAULT '',
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  // The six digits emailed before a refund. One row per person, only the
  // keyed hash kept, and the recent send times for the throttle. See
  // src/refund-code.js.
  db.exec(`
    CREATE TABLE IF NOT EXISTS refund_codes (
      user_id     INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      code_hash   TEXT NOT NULL DEFAULT '',
      expires_at  INTEGER NOT NULL DEFAULT 0,
      tries_left  INTEGER NOT NULL DEFAULT 0,
      sends       TEXT NOT NULL DEFAULT ''
    );
  `);
  // Kai's conversations with the owner: what was said (the model's own
  // history, kept exactly as the API returned it), what the owner sees, and
  // anything waiting on a Confirm press. See src/kai-agent.js.
  db.exec(`
    CREATE TABLE IF NOT EXISTS kai_chats (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title         TEXT NOT NULL DEFAULT '',
      messages      TEXT NOT NULL DEFAULT '[]',
      events        TEXT NOT NULL DEFAULT '[]',
      pending       TEXT NOT NULL DEFAULT '',
      input_tokens  INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0,
      created_at    TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS kai_chats_user ON kai_chats(user_id, updated_at);
  `);

  // The Home Screen widget on the owner's iPhone (ios/KairoWidget). A widget
  // cannot see the app's web-view cookie, so it carries its own key. The key
  // reads today's book and nothing else, only its hash is kept, and it dies
  // with every other session when the password changes or "sign out
  // everywhere" is pressed (token_version, as for cookies).
  db.exec(`
    CREATE TABLE IF NOT EXISTS widget_keys (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      key_hash      TEXT NOT NULL UNIQUE,
      token_version INTEGER NOT NULL DEFAULT 0,
      name          TEXT NOT NULL DEFAULT '',
      last_used_at  TEXT NOT NULL DEFAULT '',
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_widget_keys_user ON widget_keys(user_id);
  `);


  // Added after booking_invites shipped: a per-invite payment link, and the
  // proof that the client opened it.
  addColumn('booking_invites', 'pay_link', "pay_link TEXT NOT NULL DEFAULT ''");
  addColumn('booking_invites', 'link_opened_at', "link_opened_at TEXT NOT NULL DEFAULT ''");

  // A team member's own calendar, linked both ways (src/gcal.js). Its own
  // table rather than staff columns because two of these are secrets (the feed
  // token and the Google address), and staff rows go to every signed-in user.
  db.exec(`
    CREATE TABLE IF NOT EXISTS staff_calendar (
      staff_id   INTEGER PRIMARY KEY REFERENCES staff(id) ON DELETE CASCADE,
      feed_on    INTEGER NOT NULL DEFAULT 0,
      feed_token TEXT NOT NULL DEFAULT '',
      import_on  INTEGER NOT NULL DEFAULT 0,
      import_url TEXT NOT NULL DEFAULT '',
      checked_at TEXT NOT NULL DEFAULT '',
      error      TEXT NOT NULL DEFAULT '',
      busy_count INTEGER NOT NULL DEFAULT 0
    );
  `);
  // '' = blocked by hand in Kairo; 'gcal' = busy time read from the member's
  // own calendar, replaced on every read and not editable here.
  addColumn('time_blocks', 'source', "source TEXT NOT NULL DEFAULT ''");

  // Backfill appointment_services from the legacy single service_id so every
  // existing appointment has at least its primary service listed. Runs once:
  // guarded by "no rows yet" and only touches appointments that have a service.
  const hasApptServices = db.prepare('SELECT id FROM appointment_services LIMIT 1').get();
  if (!hasApptServices) {
    db.prepare(
      `INSERT INTO appointment_services (appointment_id, service_id, sort_order, svc_name, price_cents, price_type, duration_min)
       SELECT a.id, a.service_id, 0, sv.name, sv.price_cents, sv.price_type, sv.duration_min
         FROM appointments a JOIN services sv ON sv.id = a.service_id`
    ).run();
  }
}

// --- settings helpers -------------------------------------------------------

export function getSetting(key, fallback = '') {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

export function setSetting(key, value) {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, String(value));
}

// Secret settings never leave the server as plaintext. getSettings() replaces
// each with an empty string plus a `<key>_set` boolean, so the UI can show
// "configured — leave blank to keep" without the value ever reaching a browser.
export const SECRET_SETTINGS = new Set([
  // A Square access token charges cards on the business's own account. It is
  // exactly as dangerous as the Stripe key sitting beside it.
  'session_secret', 'resend_api_key', 'stripe_secret_key', 'square_access_token',
  'twilio_token', 'clicksend_api_key', 'telnyx_api_key',
  // The owner's own ClickSend dashboard password: read back only through
  // POST /api/sms/login/reveal, never in the settings list.
  'clicksend_login_password',
  // Shared with Cloudflare, never with the browser.
  'cf_origin_secret', 'turnstile_secret_key',
]);

/**
 * The address this business is reached at, used to build every link that
 * leaves the building: cancel links, review links, the ICS file, the QR code.
 *
 * Settable from the environment, and when it is set there it wins. On the
 * platform each business is deployed to its own service and given its own
 * subdomain in the same breath, so the address is known at deploy time and
 * should not depend on anyone remembering a settings field afterwards —
 * forgetting it doesn't break anything visibly, it just quietly puts the wrong
 * domain in every message the salon sends.
 *
 * A malformed value is ignored rather than obeyed. Half a URL in every
 * confirmation email is worse than the stored setting it would have replaced.
 */
const VALID_SITE = /^https?:\/\/[^\s/]+$/i;
/** The address pinned for this tenant at provisioning (tenant.json), if any. */
function pinnedUrl() {
  const t = current();
  const fromTenant = String(t.config?.public_url || '').trim().replace(/\/+$/, '');
  if (fromTenant && VALID_SITE.test(fromTenant)) return fromTenant;
  const fromEnv = String(process.env.KAIRO_PUBLIC_URL || '').trim().replace(/\/+$/, '');
  if (fromEnv && VALID_SITE.test(fromEnv)) return fromEnv;
  // Said once per bad value, not once per link built — this runs on every
  // message that goes out, and a warning repeated a thousand times stops being
  // read at all.
  if (fromEnv && t.state.warnedAboutPublicUrl !== fromEnv) {
    t.state.warnedAboutPublicUrl = fromEnv;
    console.error(`KAIRO_PUBLIC_URL is not a valid site address, ignoring it: "${fromEnv.slice(0, 60)}"`);
  }
  return '';
}
export function publicUrl() {
  return pinnedUrl() || String(getSetting('public_url', '') || '').trim().replace(/\/+$/, '');
}

/**
 * Is this instance being looked at by whoever runs the platform, rather than by
 * the business owner?
 *
 * A handful of controls exist for the operator and would only confuse an owner
 * — Cloudflare's origin lock and bot check are infrastructure, not salon
 * settings, and a hairdresser being asked to reason about a Transform Rule is a
 * support call waiting to happen. Set KAIRO_OPERATOR=1 on the service and they
 * appear; leave it off, which is every business, and they do not exist.
 */
export const operatorMode = () => String(process.env.KAIRO_OPERATOR || '').trim() === '1';

/**
 * Hosting addresses a business should never be handing to its customers.
 *
 * Every platform gives a service a free default hostname, and it works — which
 * is exactly the problem. A salon whose booking link says
 * "hairbysha-booking.onrender.com" has a link that functions perfectly, so
 * nobody notices for months, and by then it is in their Instagram bio and on
 * their business cards.
 */
/* Anchored at both ends of a label, so a business that genuinely owns
   "onrender.com.au" or "notonrender.com" is left alone. */
const RAW_HOSTS = /\.(onrender\.com|railway\.app|fly\.dev|herokuapp\.com|vercel\.app|netlify\.app|ondigitalocean\.app)$/i;

/**
 * Is the address customers see still the raw hosting one — or missing?
 *
 * Localhost is excluded: that is somebody running Kairo on their own machine,
 * which is not a business handing out a link.
 */
export function publicUrlIsRaw() {
  const url = publicUrl();
  if (!url) return true;
  let host = '';
  try { host = new URL(url).hostname; } catch { return true; }
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/i.test(host)) return false;
  return RAW_HOSTS.test(host);
}

/** True when the address is pinned (environment or tenant.json), so the screen can say so. */
export const publicUrlFromEnv = () => publicUrl() !== '' && pinnedUrl().toLowerCase() === publicUrl().toLowerCase();

/**
 * Where a client's reply actually goes.
 *
 * Mail leaves from the business's own domain — hello@business.kairobookings.com
 * — which exists to send and has no inbox behind it. Without a reply-to, a
 * client who hits Reply on their confirmation (and plenty do: "can I move to
 * 3?") gets a bounce, and the salon never learns the message existed. A lost
 * client, silently.
 *
 * Whatever the owner set, or failing that the business email they already gave
 * during setup. Blank only when there is genuinely nowhere to send it.
 */
export function replyToAddress() {
  // First candidate that is actually usable — not merely first non-empty. A
  // typo in the reply-to box would otherwise take precedence over a perfectly
  // good business email and send every reply to nowhere, which is the exact
  // failure this exists to prevent, arrived at by a different route.
  const looksLikeEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  return [getSetting('notif_reply_to', ''), getSetting('business_email', '')]
    .map((v) => String(v || '').trim())
    .find(looksLikeEmail) || '';
}

/**
 * The platform's own sender — one account, every salon that has not brought its
 * own. Set on the shard, never in a salon's settings, because it is not theirs
 * and must not appear on a screen they can edit.
 */
const SHARED_RESEND_KEY = () => String(process.env.KAIRO_SHARED_RESEND_KEY || '').trim();
const SHARED_RESEND_FROM = () => String(process.env.KAIRO_SHARED_FROM || '').trim();

/**
 * Which credentials this salon actually sends email with, or null for neither.
 *
 * A salon that brought its own Resend account keeps using it — checked first,
 * deliberately, so nothing changes for a business already set up. Everyone
 * else falls through to the platform's account, which is what lets a salon
 * send from the moment it is created rather than after somebody pastes an API
 * key into a dashboard they have never seen.
 *
 * The client cannot tell the difference: the From display name is the salon's
 * name either way, and replies go to the salon's own inbox either way.
 *
 * Lives here rather than in notify.js because the checklist and the dashboard
 * both need to ask the same question, and neither should have to import the
 * sender to find out whether sending works.
 */
export function emailSender() {
  const own = String(getSetting('resend_api_key', '') || '').trim();
  const ownFrom = String(getSetting('notif_from_email', '') || '').trim();
  if (own && ownFrom) return { key: own, from: ownFrom, shared: false };
  return kairoSender();
}

/** The platform's own sender whatever the salon has set up, or null. */
export function kairoSender() {
  if (SHARED_RESEND_KEY() && SHARED_RESEND_FROM()) {
    return { key: SHARED_RESEND_KEY(), from: SHARED_RESEND_FROM(), shared: true };
  }
  return null;
}

/** True when this salon can send email at all, by whichever route. */
export const canSendEmail = () => emailSender() !== null;

/** True when the owner typed something in the reply-to box that isn't an address. */
export function replyToLooksWrong() {
  const typed = String(getSetting('notif_reply_to', '') || '').trim();
  return typed !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(typed);
}

/**
 * Is this instance still texting from the sender we lent it?
 *
 * At handover the operator registers a placeholder sender so the keys work on
 * day one, and records it here. Kairo has no access to the business's ClickSend
 * account and cannot swap it for them — all it can do is keep saying so until
 * the sender changes.
 *
 * Derived rather than stored, on purpose, and the same shape as
 * `default_password_active`: the moment the owner puts their own sender in, the
 * comparison stops matching and the nag disappears on its own. There is no flag
 * left behind to go stale, and nothing to remember to clear.
 */
export function starterSenderActive() {
  const starter = String(getSetting('clicksend_starter_from', '') || '').trim();
  if (!starter) return false;
  return String(getSetting('clicksend_from', '') || '').trim().toLowerCase() === starter.toLowerCase();
}

/**
 * The links a signed-in owner follows back to the platform.
 *
 * They live in the tenant's own tenant.json rather than its settings table,
 * because they are not the owner's to edit — so they are read from there in
 * one place, and everything that needs them (the API, the checklist) asks here
 * rather than reaching into the config itself.
 */
export function platformHandles() {
  const cfg = current().config || {};
  return {
    platform_url: String(cfg.platform_url || ''),
    connect_token: String(cfg.connect_token || ''),
  };
}

export function getSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const out = {};
  for (const r of rows) {
    if (SECRET_SETTINGS.has(r.key)) {
      out[`${r.key}_set`] = r.value ? '1' : '';
    } else {
      out[r.key] = r.value;
    }
  }
  delete out.session_secret_set; // internal only — never referenced by the UI
  delete out.invoice_seq;
  // Derived, so the screen can never disagree with what actually happens when a
  // message goes out. Read-only: writing either of these back is ignored,
  // because neither is in EDITABLE_SETTINGS.
  out.operator_mode = operatorMode() ? '1' : '0';
  out.public_url_effective = publicUrl();
  // How this salon sends email, so no screen has to infer it from whether a key
  // happens to be present. 'own' — their own Resend account. 'kairo' — the
  // platform's, with their name on the message and replies to their inbox.
  // 'none' — a Kairo running outside the platform with nothing set up.
  const sender = emailSender();
  out.email_sending = sender ? (sender.shared ? 'kairo' : 'own') : 'none';
  out.public_url_from_env = publicUrlFromEnv() ? '1' : '0';
  out.public_url_is_raw = publicUrlIsRaw() ? '1' : '0';
  out.reply_to_effective = replyToAddress();
  out.reply_to_invalid = replyToLooksWrong() ? '1' : '0';
  out.clicksend_starter_active = starterSenderActive() ? '1' : '0';
  // Where the owner goes for what only the platform can do. Read-only and
  // absent on a self-hosted install, where the checklist explains the manual
  // route instead.
  Object.assign(out, platformHandles());
  return out;
}

export function nextInvoiceNumber() {
  const seq = Number(getSetting('invoice_seq', '1000')) + 1;
  setSetting('invoice_seq', seq);
  const prefix = getSetting('invoice_prefix', 'INV-');
  return `${prefix}${seq}`;
}

// --- first-run bootstrap -----------------------------------------------------

const DEFAULT_SETTINGS = {
  business_name: 'Demo Studio',
  business_email: 'hello@demostudio.com',
  business_phone: '(555) 010-2030',
  business_address: '12 Market Street',
  currency: '$',
  tax_rate: '0',
  // Prices on the menu already include GST, as Australian law requires of any
  // price shown to a consumer. Invoices show the GST inside the price rather
  // than adding it; '0' adds it on top, for a salon that quotes ex-GST.
  prices_include_tax: '1',
  open_min: '480',        // 08:00
  close_min: '1200',      // 20:00
  open_days: '1,2,3,4,5,6', // weekday numbers, 0=Sun … 6=Sat (default Mon–Sat)
  // Per-weekday exceptions, keyed by weekday number:
  //   {"0":{"every_weeks":2,"anchor":"2026-08-09","open_min":600,"close_min":900}}
  // every_weeks 2-4 runs the day only on alternating weeks counted from the
  // anchor date; open_min/close_min override the usual hours for that day.
  // Empty object = every open day runs weekly on the usual hours.
  day_rules: '{}',
  slot_interval: '15',
  // IANA time zone (e.g. 'Australia/Melbourne'), auto-captured from the owner's
  // browser. Empty = use the server's own clock. Makes the booking page's
  // "no past times today" filter correct even when the server runs in UTC.
  business_tz: '',
  booking_lead_min: '0',  // minimum notice before an online slot can be booked (minutes)
  // How far ahead customers may book online, and how late they may cancel
  // themselves. The cancellation window is the owner's protection: inside it
  // the link stops working and the client is told to ring instead, so a
  // no-notice drop-out is always a conversation rather than a silent gap.
  // What this business is paying whoever sold them Kairo. Set per deployment by
  // the reseller; the owner sees it read-only on their Account page. Kept as
  // settings rather than a table because one instance is one business on one
  // plan — an invoice history table can come when there are invoices to store.
  plan_name: 'Kairo',
  plan_status: 'active',        // active | trial | pilot | past_due | cancelled
  plan_price_cents: '0',
  plan_interval: 'month',       // month | year | once
  plan_started_at: '',          // YYYY-MM-DD
  plan_renews_at: '',           // YYYY-MM-DD, blank while nothing is being charged
  billing_contact: '',          // who the owner asks about their bill
  billing_note: '',

  booking_horizon_days: '90',
  cancel_window_hours: '12',
  client_cancel_enabled: '1',
  rebook_weeks_default: '4', // "see you in N weeks" — the usual gap for this business
  // Owner's preferred visible calendar window (minutes from midnight). Empty =
  // auto (a couple of hours around opening time). Purely a display preference.
  cal_start_min: '',
  cal_end_min: '',
  booking_enabled: '1',
  invoice_prefix: 'INV-',
  invoice_due_days: '7',
  invoice_footer: 'Thank you for your business!',
  // Printed on receipts and invoices. With it and a tax rate, a receipt is
  // titled "Tax invoice", which is what an Australian client claiming GST needs.
  business_abn: '',
  // Notifications (work out of the box once provider keys are pasted in Settings)
  confirm_enabled: '1',
  confirm_note: '',
  page_terms: '',
  page_terms_required: '0',
  reminders_enabled: '1',
  reminder_hours: '24',
  owner_notify_enabled: '1',  // email the owner when a customer books online
  receipts_enabled: '1',
  review_requests_enabled: '1',
  review_delay_hours: '1',
  // Per-type delivery channel: email | sms | both. Default email so nothing
  // costs money until the owner opts a type into SMS (and turns SMS on).
  chan_confirmation: 'email',
  chan_reminder: 'email',
  chan_receipt: 'email',
  chan_review_request: 'email',
  google_review_url: '',
  public_url: '',  // captured automatically by the setup wizard (location.origin)
  notif_from_email: '',
  // Where a client's reply lands. Blank falls back to business_email, because
  // the sending subdomain has no inbox and a reply there simply bounces.
  notif_reply_to: '',
  // How long before the same client can be sent another campaign message —
  // across every campaign kind, not per kind. A fortnight is the difference
  // between a useful nudge and a salon's regulars muting them.
  marketing_cooldown_days: '14',
  // Phase 3 automation. OFF on every install: it messages customers without the
  // owner in the loop, so it is opted into deliberately or not at all.
  waitlist_enabled: '0',           // show "join the waitlist" on the booking page
  waitlist_autofill: '0',          // offer a cancelled slot to the waitlist automatically
  waitlist_channel: 'email',       // email | sms | both
  waitlist_max_offers: '5',        // how many people one freed slot goes to
  // Roughly what one SMS segment costs, so the preview can price a send
  // honestly before the owner commits. Providers differ; the owner can correct it.
  sms_cost_cents: '8',
  // The sender the operator registered during handover, so Kairo can tell a
  // starter number from one the business chose. See starterSenderActive().
  clicksend_starter_from: '',
  clicksend_starter_dismissed: '0',
  resend_api_key: '',
  // SMS provider is selectable: clicksend (default, simplest AU setup) | telnyx
  // (cheapest, more setup) | twilio. Only the chosen provider's keys are used.
  sms_provider: 'clicksend',
  clicksend_username: '',
  clicksend_api_key: '',
  clicksend_from: '',      // sender ID (business name) or dedicated number
  telnyx_api_key: '',
  telnyx_from: '',         // Telnyx number or alphanumeric sender ID
  telnyx_profile_id: '',   // optional messaging profile id
  twilio_sid: '',
  twilio_token: '',
  twilio_from: '',
  // SMS costs money per message — off by default so a new deployment never
  // sends a paid text without the owner opting in.
  sms_notifications_enabled: '0',
  // A copy of the whole business, emailed off the machine it lives on. On by
  // default and weekly: losing the disk is the one failure a salon cannot
  // recover from, and a backup nobody switched on is no backup at all. Costs
  // one email a week and sends nothing until an email provider is configured.
  backup_email_enabled: '1',
  backup_frequency: 'weekly',      // see FREQUENCIES in src/backup.js
  backup_email_to: '',             // blank = the business email
  // The edge. Both off until deliberately configured — a half-set-up origin
  // lock that started enforcing would shut the owner out of their own salon.
  origin_lock_mode: 'off',         // off | monitor | enforce
  cf_origin_secret: '',
  origin_direct_count: '0',
  origin_direct_last_at: '',
  origin_direct_last_path: '',
  turnstile_enabled: '0',
  turnstile_site_key: '',
  turnstile_secret_key: '',
  // Online deposits via Stripe Checkout
  stripe_secret_key: '',
  currency_code: 'usd',
  deposit_type: 'none',   // none|fixed|percent
  deposit_value: '20',
  // How in-person POS card payments are taken:
  //   stripe → Kairo generates a checkout/pay-link the customer completes (auto-confirmed)
  //   square → owner charges on their own Square reader/app, then taps "Paid" in Kairo
  pos_card_method: 'stripe',
  // Booking page branding (per business)
  brand_accent: '#38bdf8',
  brand_theme: 'dark',    // dark|light (base mode; superseded by brand_scheme when set)
  brand_scheme: '',       // preset scheme id ('noir','cream',…) or '' = follow brand_theme
  brand_font: 'modern',   // modern|classic|rounded
  brand_logo: '',         // data: URI, uploaded in Settings
  brand_cover: '',        // data: URI, hero banner on the booking page
  brand_gallery: '',      // JSON array of data: URIs (up to 4 photos)
  brand_tagline: '',
  // Safety gates. All inert until a service is actually marked as needing
  // something — a salon that never opens the Requirements panel sees no change
  // anywhere, which is the same rule every other gate in Kairo follows.
  // Setup checklist. The two ticks are for the things Kairo genuinely cannot
  // see: whether the link is in their bio, and whether the app is on the phone.
  checklist_link_shared: '0',
  checklist_app_installed: '0',
  acma_registered: '0',
  // A payment link the salon already has (Stripe Payment Link, Square Online,
  // PayPal.me). The lowest-effort way to take card money: no keys, no account
  // to connect, and the till can share it.
  pos_payment_link: '',
  // ── Consultation-first booking (docs/09-consultation-first.md) ────────────
  // OFF everywhere by default. A salon that never turns it on sees no change.
  consult_mode: '0',
  // Where the "book now" button should send people instead of a slot picker.
  consult_channel: 'instagram',   // instagram|whatsapp|facebook|phone|email|other
  consult_handle: '',             // @name, a number, or a full URL
  consult_note: '',               // the salon's own words, shown on /book
  // How long a held slot waits for an answer before releasing itself.
  invite_expiry_hours: '48',
  // ── They pick a time, you approve (docs/15-approve-bookings.md) ───────────
  // OFF by default: bookings go straight in, exactly as before.
  approve_bookings: '0',
  // How long a request holds its time while it waits for Accept or Decline.
  request_expiry_hours: '48',
  // checkout → Stripe/Square hosted checkout, confirmed by the provider
  // link     → a payment link; the client opens it, pays, and says so
  // none     → no payment step
  invite_pay: 'link',
  // Under the `link` route only, who turns "I have paid" into a booking:
  //   auto  → the client does. They must open the payment link first, and the
  //           confirmation goes out the moment they confirm they have paid.
  //   owner → the salon checks the money landed and confirms it themselves.
  // Neither can verify the payment — a payment link reports nothing back — so
  // this is a choice about who carries that risk, said plainly in Settings.
  invite_confirm: 'auto',
  // ── What the owner's phone is allowed to interrupt them for ───────────────
  // Each one is a real event the owner might want to know about the moment it
  // happens. All default ON except the daily summary, because an owner who
  // installed the app did so to be told things — but a notification at 7am is
  // a choice, not a default.
  push_new_booking: '1',      // somebody booked
  push_cancellation: '1',     // somebody cancelled or moved
  push_payment_check: '1',    // a booking link says it has been paid
  push_daily_summary: '0',    // "6 appointments today", once each morning
  push_summary_hour: '7',     // when that lands, business time (0-23)
  push_enquiry: '1',          // somebody sent a special request
  // ── Special requests (docs/11-special-requests.md) ────────────────────────
  // ON by default, unlike the waitlist: this sends nothing to anybody on its
  // own, it puts a message in front of the owner and stops. Having it off
  // costs a customer who silently leaves, which is the thing it exists to
  // prevent.
  enquiries_enabled: '1',
  enquiries_note: '',         // the salon's own wording, if they want their own
  patch_service_id: '',   // the (usually free, 10-minute) service used for patch tests
  patch_lead_hours: '48', // how long before the treatment a patch test must sit
  patch_valid_months: '6',// default validity when a service doesn't say otherwise
};

/**
 * Make a consistent, safe copy of the database before an update applies its
 * migrations — so an upgrade is always reversible. Uses VACUUM INTO (atomic,
 * WAL-safe). Keeps the 5 most recent backups.
 */
function backupBeforeUpdate(fromVersion) {
  try {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const dir = current().dir;
    const dest = path.join(dir, `backup-v${fromVersion}-${stamp}.db`);
    db.exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`);
    const backups = fs.readdirSync(dir)
      .filter((f) => f.startsWith('backup-') && f.endsWith('.db'))
      .sort()
      .reverse();
    for (const old of backups.slice(5)) {
      try { fs.unlinkSync(path.join(dir, old)); } catch { /* ignore */ }
    }
    console.log(`  ↳ database backed up before update → data/${path.basename(dest)}`);
  } catch (err) {
    console.error('  ↳ pre-update backup failed (continuing):', err.message);
  }
}

/** Read a setting even before initSchema has run (returns '' if unavailable). */
function settingIfExists(key) {
  try { return getSetting(key, ''); } catch { return ''; }
}

export function bootstrap() {
  // If this database was created by an older version, snapshot it before the
  // new version's migrations touch the schema. Fresh databases have no prior
  // version, so nothing is backed up on first install.
  const priorVersion = settingIfExists('app_version');
  if (priorVersion && priorVersion !== VERSION) backupBeforeUpdate(priorVersion);

  initSchema();
  setSetting('app_version', VERSION);
  if (!getSetting('session_secret')) {
    setSetting('session_secret', crypto.randomBytes(32).toString('hex'));
  }
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    if (getSetting(k, null) === null) setSetting(k, v);
  }
  const hasUser = db.prepare('SELECT COUNT(*) AS n FROM users').get().n > 0;
  const tenantCfg = current().config || {};
  if (!hasUser && tenantCfg.owner && tenantCfg.owner.pass_hash && tenantCfg.owner.salt) {
    // A provisioned tenant: the platform already hashed the password the owner
    // typed at signup, so no plaintext ever reaches this process.
    db.prepare('INSERT INTO users (name, email, pass_hash, salt) VALUES (?, ?, ?, ?)').run(
      String(tenantCfg.owner.name || 'Owner').slice(0, 100),
      String(tenantCfg.owner.email || '').trim().toLowerCase(),
      String(tenantCfg.owner.pass_hash), String(tenantCfg.owner.salt),
    );
  } else if (!hasUser) {
    const handover = String(process.env.KAIRO_ADMIN_PASSWORD || '').trim();
    const { salt, hash } = hashPassword(handover || 'admin123');
    db.prepare('INSERT INTO users (name, email, pass_hash, salt) VALUES (?, ?, ?, ?)').run(
      'Admin',
      // Lowercased, because login lowercases what the owner types. Stored as
      // typed, "Owner@Salon.example" could never sign in — found by the test
      // harness, 2026-09-05.
      String(process.env.KAIRO_ADMIN_EMAIL || 'admin@kairo.local').trim().toLowerCase(),
      hash,
      salt
    );
    // A password somebody else chose and sent them.
    //
    // When Kairo is handed over remotely there is no moment where the owner
    // types their own password with the operator looking away — they are sent
    // one in an email, and that email sits in two inboxes forever. The default
    // -password flag below cannot catch this: the password is a good one, it
    // is just not theirs and not private.
    //
    // Set once, here, and only ever cleared — by changing the password. It
    // cannot be recomputed on later boots (that would mean storing the
    // password), so it is deliberately one-way: the failure mode is nagging an
    // owner who has already changed it, which cannot happen, rather than
    // staying silent for one who hasn't, which is the one that matters.
    if (handover) setSetting('handover_password_active', '1');
  }
  // Flag whether the built-in default password ('admin123') is still in use, so
  // the app can nag the owner to change it — a live instance on its default
  // credentials is the single biggest real-world risk. Recomputed every boot,
  // and also cleared the moment the password is changed.
  const admin = db.prepare('SELECT salt, pass_hash FROM users ORDER BY id LIMIT 1').get();
  const onDefault = admin && verifyPassword('admin123', admin.salt, admin.pass_hash);
  setSetting('default_password_active', onDefault ? '1' : '0');

  const hasStaff = db.prepare('SELECT COUNT(*) AS n FROM staff').get().n > 0;
  // A provisioned business starts empty and meets the wizard; the demo salon
  // is for a laptop and for the demo tenant, never for a paying salon.
  if (!hasStaff && tenantCfg.seed !== 'none') seedDemo();
  else if (!hasStaff && tenantCfg.name) setSetting('business_name', String(tenantCfg.name).slice(0, 150));
  // A brand-new deployment (no prior user) starts un-configured, so the owner
  // meets the guided setup wizard on first login. Existing installs are
  // grandfathered in as already set up — no surprise wizard.
  if (getSetting('setup_complete', null) === null) {
    setSetting('setup_complete', hasUser ? '1' : '');
  }
}

// --- demo seed ----------------------------------------------------------------
// Deterministic pseudo-random so every fresh install demos identically.

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedDemo() {
  const rand = mulberry32(20260710);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];

  setSetting('business_name', 'Luxe Hair Studio');
  setSetting('business_email', 'hello@luxehair.studio');
  setSetting('business_phone', '(555) 010-2030');
  setSetting('business_address', '12 Market Street');
  setSetting('tax_rate', '10');
  setSetting('open_days', '1,2,3,4,5,6'); // the demo salon is closed Sundays (matches seeded appointments)

  const locationId = Number(
    db.prepare('INSERT INTO locations (name, address, phone) VALUES (?, ?, ?)')
      .run('Main Studio', '12 Market Street', '(555) 010-2030').lastInsertRowid
  );

  const insStaff = db.prepare('INSERT INTO staff (name, title, color, location_id) VALUES (?, ?, ?, ?)');
  const staffIds = [
    insStaff.run('Sha', 'Senior Stylist', '#3987e5', locationId).lastInsertRowid,
    insStaff.run('Maya', 'Colour Specialist', '#199e70', locationId).lastInsertRowid,
    insStaff.run('Jordan', 'Stylist', '#9085e9', locationId).lastInsertRowid,
  ].map(Number);

  // duration-min price-cents price-type — 'from' demos variable-length services
  // (colour/braids where the real price depends on hair length/thickness),
  // 'free' demos a no-charge consult.
  const services = [
    ['K18 Treatment', 'Treatments', 45, 8500, 'fixed'],
    ['Deep Conditioning', 'Treatments', 30, 4500, 'fixed'],
    ['Scalp Therapy', 'Treatments', 40, 6000, 'fixed'],
    ['Colour Consultation', 'Treatments', 15, 0, 'free'],
    ['Root Colour + Refresh', 'Colour', 105, 14500, 'fixed'],
    ['Full Colour', 'Colour', 120, 16500, 'from'],
    ['Balayage', 'Colour', 150, 22000, 'from'],
    ['Toner + Gloss', 'Colour', 45, 7500, 'fixed'],
    ['Cut & Finish', 'Styling', 60, 9500, 'fixed'],
    ['Blow Dry', 'Styling', 45, 5500, 'fixed'],
    ['Silk Press', 'Styling', 90, 12000, 'fixed'],
    ['Braids — Full Head', 'Braids', 240, 25000, 'from'],
    ['Braids Removal', 'Braids', 90, 6500, 'fixed'],
  ];
  const insService = db.prepare(
    'INSERT INTO services (name, category, duration_min, price_cents, price_type) VALUES (?, ?, ?, ?, ?)'
  );
  const serviceRows = services.map(([name, cat, dur, price, ptype]) => ({
    id: Number(insService.run(name, cat, dur, price, ptype).lastInsertRowid),
    name, duration_min: dur, price_cents: price, price_type: ptype,
  }));

  // Retail products for the POS counter — realistic salon shelf.
  const products = [
    // name, category, supplier, sku, retail, cost, stock, low_at
    ['Olaplex No.3 Hair Perfector', 'Hair care', 'Olaplex AU', 'OLA-N3', 4500, 2600, 14, 4],
    ['K18 Leave-In Molecular Mask 50ml', 'Hair care', 'K18 Distribution', 'K18-50', 9900, 6100, 8, 3],
    ['Moroccanoil Treatment 100ml', 'Hair care', 'Moroccanoil', 'MOR-100', 6900, 3900, 11, 4],
    ['Heat Protect Spray 200ml', 'Styling', 'SalonPro Supply', 'HPS-200', 3200, 1500, 20, 6],
    ['Curl Defining Cream', 'Styling', 'SalonPro Supply', 'CDC-150', 2800, 1300, 9, 3],
    ['Silk Pillowcase', 'Accessories', 'Luxe Goods Co', 'SPC-01', 5900, 3000, 5, 2],
    ['Wide-Tooth Detangling Comb', 'Accessories', 'Luxe Goods Co', 'WTC-01', 1400, 500, 2, 3],
    ['Purple Toning Shampoo 300ml', 'Hair care', 'SalonPro Supply', 'PTS-300', 3400, 1700, 13, 4],
  ];
  const insProduct = db.prepare(
    `INSERT INTO products (name, category, supplier, sku, retail_cents, cost_cents, stock_qty, low_stock_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const p of products) insProduct.run(...p);

  const people = [
    ['Jeanen', 'Brooks', 'jeanen.brooks@example.com', '(555) 210-8841'],
    ['Kesha', 'Alexander', 'kesha.alex@example.com', '(555) 342-9917'],
    ['Ruki', 'Adeyemi', 'ruki.a@example.com', '(555) 771-2306'],
    ['Amara', 'Osei', 'amara.osei@example.com', '(555) 883-4412'],
    ['Tanya', 'Williams', 'tanya.w@example.com', '(555) 664-9083'],
    ['Denise', 'Carter', 'denise.carter@example.com', '(555) 490-7755'],
    ['Priya', 'Nair', 'priya.nair@example.com', '(555) 231-6640'],
    ['Simone', 'Baptiste', 'simone.b@example.com', '(555) 118-2094'],
    ['Leah', 'Mokoena', 'leah.m@example.com', '(555) 905-3321'],
    ['Chantelle', 'Dube', 'chantelle.d@example.com', '(555) 377-8810'],
    ['Naomi', 'Reid', 'naomi.reid@example.com', '(555) 542-1169'],
    ['Fatima', 'Hassan', 'fatima.h@example.com', '(555) 689-4425'],
    ['Grace', 'Owusu', 'grace.owusu@example.com', '(555) 810-7734'],
    ['Bianca', 'Moore', 'bianca.moore@example.com', '(555) 953-2287'],
  ];
  const insClient = db.prepare(
    'INSERT INTO clients (first_name, last_name, email, phone) VALUES (?, ?, ?, ?)'
  );
  const clientIds = people.map((p) => Number(insClient.run(...p).lastInsertRowid));

  const insAppt = db.prepare(
    `INSERT INTO appointments (client_id, staff_id, service_id, date, start_min, end_min, status, source, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insApptSvc = db.prepare(
    `INSERT INTO appointment_services (appointment_id, service_id, sort_order, svc_name, price_cents, price_type, duration_min)
     SELECT ?, id, ?, name, price_cents, price_type, duration_min FROM services WHERE id = ?`
  );

  // Busy-hours weighting mirrors a real salon: peak 9–11 AM, quieter late afternoon.
  const startChoices = [540, 540, 570, 600, 600, 630, 660, 720, 780, 840, 900, 960, 480];

  const today = new Date();
  const pastAppointments = [];
  for (let d = -30; d <= 13; d++) {
    const day = new Date(today);
    day.setDate(day.getDate() + d);
    if (day.getDay() === 0) continue; // closed Sundays
    const date = dateStr(day);
    const perDay = 2 + Math.floor(rand() * 4); // 2–5 appointments/day
    const usedByStaff = new Map(staffIds.map((id) => [id, []]));
    for (let i = 0; i < perDay; i++) {
      const svc = pick(serviceRows);
      // ~18% of bookings bundle a second service (e.g. Colour + Blow Dry),
      // so multi-service appointments show on the calendar out of the box.
      const services = [svc];
      if (rand() < 0.18) {
        const second = pick(serviceRows);
        if (second.id !== svc.id) services.push(second);
      }
      const totalDuration = services.reduce((sum, x) => sum + x.duration_min, 0);
      const staffId = pick(staffIds);
      const start = pick(startChoices) + (rand() < 0.3 ? 15 : 0);
      const end = start + totalDuration;
      if (end > 1200) continue;
      const taken = usedByStaff.get(staffId);
      if (taken.some(([s, e]) => start < e && end > s)) continue; // keep demo data conflict-free
      taken.push([start, end]);
      const status = d < 0 ? (rand() < 0.92 ? 'completed' : 'no_show') : d === 0 ? 'confirmed' : rand() < 0.7 ? 'booked' : 'confirmed';
      const source = rand() < 0.35 ? 'online' : 'staff';
      const clientId = pick(clientIds);
      const id = Number(insAppt.run(clientId, staffId, svc.id, date, start, end, status, source, '').lastInsertRowid);
      services.forEach((sv, idx) => insApptSvc.run(id, idx, sv.id));
      if (d < 0 && status === 'completed') {
        pastAppointments.push({ id, clientId, staffId, svc, services, date });
      }
    }
  }

  // Weeks three to six ahead. Somebody opening the demo a fortnight after it was
  // last reset — App Review, typically — should still find a full book rather
  // than an empty calendar. Its own random sequence, so everything seeded above
  // and below is exactly what it always was.
  {
    const later = mulberry32(20260929);
    const pickL = (arr) => arr[Math.floor(later() * arr.length)];
    for (let d = 14; d <= 42; d++) {
      const day = new Date(today);
      day.setDate(day.getDate() + d);
      if (day.getDay() === 0) continue; // closed Sundays
      const date = dateStr(day);
      const perDay = 2 + Math.floor(later() * 4);
      const usedByStaff = new Map(staffIds.map((id) => [id, []]));
      for (let i = 0; i < perDay; i++) {
        const svc = pickL(serviceRows);
        const staffId = pickL(staffIds);
        const start = pickL(startChoices) + (later() < 0.3 ? 15 : 0);
        const end = start + svc.duration_min;
        if (end > 1200) continue;
        const taken = usedByStaff.get(staffId);
        if (taken.some(([s, e]) => start < e && end > s)) continue;
        taken.push([start, end]);
        const id = Number(insAppt.run(pickL(clientIds), staffId, svc.id, date, start, end,
          later() < 0.7 ? 'booked' : 'confirmed', later() < 0.35 ? 'online' : 'staff', '').lastInsertRowid);
        insApptSvc.run(id, 0, svc.id);
      }
    }
  }

  // Bill most completed past appointments; leave a few outstanding so the
  // dashboard and invoice list show a realistic mix of paid / sent / draft.
  const insInvoice = db.prepare(
    `INSERT INTO invoices (number, client_id, appointment_id, issue_date, due_date, status, tax_rate, tax_inclusive)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
  );
  const insItem = db.prepare(
    'INSERT INTO invoice_items (invoice_id, description, qty, unit_cents) VALUES (?, ?, ?, ?)'
  );
  const insPayment = db.prepare(
    'INSERT INTO payments (invoice_id, amount_cents, method, paid_at) VALUES (?, ?, ?, ?)'
  );
  const taxRate = 10; // GST, inside the prices
  for (const appt of pastAppointments) {
    if (rand() < 0.15) continue; // some visits not billed yet
    const roll = rand();
    const status = roll < 0.78 ? 'paid' : roll < 0.92 ? 'sent' : 'draft';
    const due = new Date(appt.date);
    due.setDate(due.getDate() + 7);
    const invId = Number(
      insInvoice.run(nextInvoiceNumber(), appt.clientId, appt.id, appt.date, dateStr(due), status, taxRate).lastInsertRowid
    );
    for (const sv of (appt.services || [appt.svc])) insItem.run(invId, sv.name, 1, sv.price_cents);
    if (rand() < 0.35) insItem.run(invId, 'Aftercare product', 1, 2200);
    if (status === 'paid') {
      const total = db
        .prepare('SELECT CAST(ROUND(SUM(qty * unit_cents)) AS INTEGER) AS t FROM invoice_items WHERE invoice_id = ?')
        .get(invId).t;
      insPayment.run(invId, total, pick(['card', 'card', 'cash', 'transfer']), `${appt.date} 18:00:00`);
    }
  }

  // Sample reviews on a subset of completed visits — mostly glowing (realistic
  // for a repeat-client salon), a couple of average ones, one with an owner
  // reply, so the Reviews page demos with real texture on first look.
  const insReview = db.prepare(
    'INSERT INTO reviews (appointment_id, client_id, staff_id, rating, comment, response, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  const positiveComments = [
    'Absolutely loved it — best colour I’ve had in years!', 'So relaxing and my stylist really listened to what I wanted.',
    'Quick, professional, and the result speaks for itself.', 'Been coming here for months, never disappointed.',
    'Great atmosphere and my hair has never looked better.', '',
  ];
  const midComments = ['Good overall, ran a little behind schedule.', 'Nice result, a bit pricier than I expected.', ''];
  let reviewCount = 0;
  for (const appt of pastAppointments) {
    if (reviewCount >= 9) break;
    if (rand() < 0.55) continue; // not every visit gets reviewed
    const roll = rand();
    const rating = roll < 0.65 ? 5 : roll < 0.9 ? 4 : roll < 0.97 ? 3 : 2;
    const comment = rating >= 4 ? pick(positiveComments) : pick(midComments);
    const response = rating <= 3 && rand() < 0.6 ? 'Thanks for the feedback — we’d love the chance to make your next visit five stars. Call us anytime!' : '';
    insReview.run(appt.id, appt.clientId, appt.staffId, rating, comment, response, `${appt.date} 19:00:00`);
    reviewCount++;
  }

  // Everything above this line is a sample, and every row says so.
  //
  // Marked in one pass at the end rather than on each insert, because the seed
  // is the ONLY thing that runs between the tables being empty and this line:
  // whatever is in them now, it put there. Doing it here means a row added to
  // the seed later cannot be forgotten — the commonest way a flag like this
  // ends up lying about a handful of rows.
  for (const t of ['clients', 'appointments', 'services', 'staff', 'products']) {
    db.prepare(`UPDATE ${t} SET is_demo = 1`).run();
  }
}

/**
 * Is this still somebody else's fake salon?
 *
 * True only while sample clients exist. Used to decide whether to offer the
 * "remove the samples" banner, and to keep a skipped setup from leaving a real
 * business looking at fourteen invented people.
 */
export function hasDemoData() {
  try {
    return db.prepare('SELECT COUNT(*) AS n FROM clients WHERE is_demo = 1').get().n > 0;
  } catch {
    return false;
  }
}

/**
 * Remove the samples, and only the samples.
 *
 * Scoped to the flag at every step, never to "delete everything and hope the
 * owner had not started". An owner who added three real clients while looking
 * around keeps all three; the fourteen invented ones go, and so does everything
 * hanging off them — otherwise the dashboard keeps reporting revenue from
 * invoices belonging to people who no longer exist.
 *
 * Order matters: children before parents, because the schema is not relying on
 * cascades to be correct.
 */
export function clearDemoData() {
  db.exec(`
    DELETE FROM messages WHERE client_id IN (SELECT id FROM clients WHERE is_demo = 1)
       OR appointment_id IN (SELECT id FROM appointments WHERE is_demo = 1
            OR client_id IN (SELECT id FROM clients WHERE is_demo = 1));
    DELETE FROM reviews WHERE client_id IN (SELECT id FROM clients WHERE is_demo = 1)
       OR appointment_id IN (SELECT id FROM appointments WHERE is_demo = 1
            OR client_id IN (SELECT id FROM clients WHERE is_demo = 1));
    DELETE FROM payments WHERE invoice_id IN
      (SELECT id FROM invoices WHERE client_id IN (SELECT id FROM clients WHERE is_demo = 1));
    DELETE FROM invoice_items WHERE invoice_id IN
      (SELECT id FROM invoices WHERE client_id IN (SELECT id FROM clients WHERE is_demo = 1));
    DELETE FROM invoices WHERE client_id IN (SELECT id FROM clients WHERE is_demo = 1);
    -- Treatment records by name, for the same reason clearBusinessData does it:
    -- health information is never left to a cascade somebody else wrote.
    DELETE FROM treatment_photos WHERE appointment_id IN
      (SELECT id FROM appointments WHERE is_demo = 1
         OR client_id IN (SELECT id FROM clients WHERE is_demo = 1));
    DELETE FROM consents WHERE client_id IN (SELECT id FROM clients WHERE is_demo = 1);
    DELETE FROM patch_tests WHERE client_id IN (SELECT id FROM clients WHERE is_demo = 1);
    DELETE FROM client_safety WHERE client_id IN (SELECT id FROM clients WHERE is_demo = 1);
    -- An appointment belonging to a sample client goes too, whatever its own
    -- flag says. An owner who books a real-looking appointment against Jeanen
    -- Brooks while exploring would otherwise leave a row pointing at somebody
    -- who no longer exists — which the foreign key refuses, so the whole
    -- removal fails and nothing is cleaned up at all.
    DELETE FROM appointment_services WHERE appointment_id IN
      (SELECT id FROM appointments WHERE is_demo = 1
         OR client_id IN (SELECT id FROM clients WHERE is_demo = 1));
    DELETE FROM appointments WHERE is_demo = 1
      OR client_id IN (SELECT id FROM clients WHERE is_demo = 1);
    DELETE FROM clients WHERE is_demo = 1;
    DELETE FROM products WHERE is_demo = 1;
    DELETE FROM services WHERE is_demo = 1;
    DELETE FROM staff WHERE is_demo = 1;
  `);
}

/** Wipe all business data (staff, services, clients, appointments, billing). */
export function clearBusinessData() {
  db.exec(`
    DELETE FROM messages; DELETE FROM reviews; DELETE FROM payments; DELETE FROM invoice_items; DELETE FROM invoices;
    DELETE FROM time_blocks;
    -- Treatment records go FIRST and by name. The foreign keys would cascade
    -- them anyway, but health information is the one category where "it should
    -- have been deleted by something else" is not good enough: this function is
    -- what offboarding a business runs, and anything left behind is somebody's
    -- medical note sitting in a file nobody thinks contains one.
    DELETE FROM treatment_photos; DELETE FROM consents; DELETE FROM patch_tests;
    DELETE FROM client_safety; DELETE FROM service_requirements;
    DELETE FROM staff_calendar;
    DELETE FROM appointment_services; DELETE FROM appointments; DELETE FROM services; DELETE FROM products; DELETE FROM clients; DELETE FROM staff; DELETE FROM locations;
    DELETE FROM sqlite_sequence WHERE name IN ('messages','reviews','payments','invoice_items','invoices','time_blocks','appointment_services','appointments','services','products','clients','staff','locations','treatment_photos','consents','patch_tests','service_requirements');
  `);
  setSetting('invoice_seq', '1000');
}

/** Wipe all business data and reseed the demo dataset (used for sales demos). */
export function resetDemo() {
  clearBusinessData();
  seedDemo();
  setSetting('setup_complete', '1'); // the demo represents a configured business
}

// Every tenant's database is bootstrapped the first time it is opened: schema,
// migrations (with the pre-update backup), defaults, the owner. In single-tenant
// mode that is DATA_DIR/kairo.db on the first call to `db`, exactly as before.
setOpenHook(() => bootstrap());
