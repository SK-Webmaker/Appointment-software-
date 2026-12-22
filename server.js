// Kairo — booking, clients & billing for service businesses.
// Zero-dependency Node.js server: static assets + JSON API + SQLite (node:sqlite).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getSetting, storageWarning, publicUrl, publicUrlIsRaw } from './src/db.js';
import { MULTI, current, resolveHost, effectiveHost, withTenant, listTenantSlugs, isReadOnly, TENANTS_DIR, BASE_DOMAIN, getTenant, tenantFault, tenantFaults, slugForHost } from './src/tenant.js';
import { sendJson } from './src/util.js';
import { handleApi, maybeDailySummary, maybeWeeklyPlan, maybeMonthlyReport, expireBookingRequests } from './src/api.js';
import { startScheduler, chaseReviews } from './src/notify.js';
import { runScheduledBackup } from './src/backup.js';
import { runDailyPass } from './src/automations.js';
import { syncDue as syncCalendars } from './src/gcal.js';
import { checkOrigin } from './src/origin.js';
import { handlePlatform, platformEnabled, platformKeyFingerprint } from './src/platform.js';
import { turnstileEnabled } from './src/turnstile.js';
import { VERSION } from './src/version.js';
import { isLoginHost, loginHost } from './src/central-login.js';
import { handleLoginHost } from './src/login-host.js';
import { appStoreBanner } from './src/app-store.js';
import { agentEnabled as kaiAgentOn, MODEL as kaiModel } from './src/kai-agent.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT || 4820);
const HOST = process.env.HOST || '0.0.0.0';

const STARTED_AT = new Date().toISOString();

// Open (and bootstrap: schema, migrations, defaults) the one business of a
// single-tenant install now, so a broken database fails the boot rather than
// the first request.
//
// A shard needs no equivalent here: the scheduler's first tick already walks
// every salon, and /api/ready opens any it has not reached. An explicit loop in
// this spot was tried and deleted — it could not be made to fail a test,
// because the two mechanisms above had always got there first.
if (!MULTI) current();
// Delivers queued confirmations & reminders every minute, posts a backup off
// the machine when one is due, and makes the marketing automations' daily pass.
// All three ride the same minute tick rather than three timers; each one does
// nothing until it is actually due.
startScheduler({
  tick: async () => {
    await runScheduledBackup();
    // Guarded to once a day inside. That guard is about work, not safety —
    // what actually stops a client being messaged twice is the unique index on
    // automation_sends, which holds even if this ran every minute. Worth being
    // exact about, because someone tidying up later needs to know which of the
    // two is load-bearing.
    try {
      runDailyPass();
    } catch (err) {
      console.error('automations:', err.message);
    }
    // The one review follow-up. Its own guard rather than the daily pass's,
    // because it is keyed on each appointment's own review_chased_at — running
    // it more often than once a day costs a query and sends nobody anything
    // extra, and it should not stop working because the marketing pass errored.
    try {
      chaseReviews();
    } catch (err) {
      console.error('review chase:', err.message);
    }
    // Booking requests nobody answered in time (docs/15-approve-bookings.md):
    // the held time is released and the client is told, once.
    try {
      expireBookingRequests();
    } catch (err) {
      console.error('booking requests:', err.message);
    }
    // Team members' own calendars (src/gcal.js): any switched-on import not
    // read in the last 10 minutes is read now and its busy time replaced.
    try {
      await syncCalendars();
    } catch (err) {
      console.error('calendar sync:', err.message);
    }
    // "6 appointments today." Off unless the owner asked for it, guarded to
    // once a day by a stored date, and silent on an empty day.
    try {
      await maybeDailySummary();
    } catch (err) {
      console.error('daily summary push:', err.message);
    }
    // Kai's week on Monday morning, and last month's numbers on the 1st. Both
    // guarded by a stored marker, so a restart neither repeats nor skips them.
    try {
      await maybeWeeklyPlan();
    } catch (err) {
      console.error('weekly plan push:', err.message);
    }
    try {
      await maybeMonthlyReport();
    } catch (err) {
      console.error('monthly report:', err.message);
    }
  },
});

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.csv': 'text/csv; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.vtt': 'text/vtt; charset=utf-8',
};

// The how-to videos. Served in byte ranges, because Safari — and so every
// iPhone — will not play a video whose server cannot answer "bytes=0-1":
// it asks for a range first and gives up on a plain 200.
function serveVideo(req, res, filePath) {
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); res.end('Not found'); return; }
    const size = st.size;
    const head = {
      'Content-Type': MIME[path.extname(filePath).toLowerCase()],
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=86400',
    };
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || '').trim());
    if (!m || (m[1] === '' && m[2] === '')) {
      res.writeHead(200, { ...head, 'Content-Length': size });
      if (req.method === 'HEAD') { res.end(); return; }
      fs.createReadStream(filePath).pipe(res);
      return;
    }
    // "bytes=-500" is the last 500 bytes; "bytes=500-" is from 500 to the end.
    let start = m[1] === '' ? Math.max(0, size - Number(m[2])) : Number(m[1]);
    let end = m[1] === '' || m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
    if (start > end || start >= size) {
      res.writeHead(416, { ...head, 'Content-Range': `bytes */${size}` });
      res.end();
      return;
    }
    res.writeHead(206, { ...head, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(filePath, { start, end }).pipe(res);
  });
}

function serveStatic(res, urlPath, req = null) {
  let rel = urlPath === '/' ? '/index.html' : urlPath;
  if (rel === '/book') rel = '/book.html';
  if (rel === '/pay-done') rel = '/paydone.html'; // Stripe Checkout return page (POS sales)
  if (rel.startsWith('/review/')) rel = '/review.html'; // client reads the token from the URL itself
  if (rel.startsWith('/cancel/')) rel = '/cancel.html'; // same pattern for the cancel link
  if (rel.startsWith('/invite/')) rel = '/invite.html'; // consultation-first booking link
  if (rel === '/reset') rel = '/reset.html'; // "Forgot password?" email link; the token rides after '#'
  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  // Compare against the directory WITH its separator. A bare prefix test lets
  // "/app/public-anything" through, because it starts with "/app/public" —
  // so the guard would stop protecting the day a sibling directory is added
  // whose name happens to share the prefix. The URL parser strips dot segments
  // before this runs, which is what actually blocks traversal today; this is
  // the layer underneath, and it should hold on its own.
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  if (req && ['.mp4', '.webm'].includes(path.extname(filePath).toLowerCase())) { serveVideo(req, res, filePath); return; }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      // SPA fallback: hash-routed app, so any unknown path renders the shell.
      if (!path.extname(rel)) {
        fs.readFile(path.join(PUBLIC_DIR, 'index.html'), (err2, shell) => {
          if (err2) { res.writeHead(404); res.end('Not found'); return; }
          res.writeHead(200, { 'Content-Type': MIME['.html'] });
          res.end(withAppBanner(shell));
        });
        return;
      }
      res.writeHead(404); res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300',
    });
    res.end(rel === '/index.html' ? withAppBanner(data) : data);
  });
}

// The workspace shell, and only the workspace shell, carries the Smart App
// Banner once the listing is known: an owner in Safari on an iPhone is offered
// the app. Never the booking page — that is the salon's customers, and the app
// is not for them.
function withAppBanner(html) {
  const tag = appStoreBanner();
  return tag ? Buffer.from(String(html).replace('<!--app-store-->', tag)) : html;
}

// Content-Security-Policy: scripts and connections are locked to same-origin
// (no CDN, no external calls), which neutralises injected <script> even if some
// XSS slipped past output escaping. Inline styles are allowed because the UI
// uses style attributes throughout; images allow data: URIs for brand logos.
const CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self'",
  "connect-src 'self'",
  "form-action 'self'",
].join('; ');

/**
 * Turnstile is the one thing that needs an outside origin, so it gets the
 * narrowest exception this policy can express: one named host, on the booking
 * document alone, and only while the business has the feature switched on. Turn
 * it off and the header goes back to same-origin-only on the next request.
 */
const TURNSTILE_CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' https://challenges.cloudflare.com",
  "frame-src https://challenges.cloudflare.com",
  "connect-src 'self'",
  "form-action 'self'",
].join('; ');

const BOOKING_DOCS = new Set(['/book', '/book.html']);
const cspFor = (pathname) =>
  (BOOKING_DOCS.has(pathname) && turnstileEnabled() ? TURNSTILE_CSP : CSP);

/**
 * What a caller sees at an address that names no salon.
 *
 * Two different people land here. A client with a mistyped booking link needs
 * to be told to check it. An owner who typed the wrong name needs a way in that
 * does not depend on remembering the name at all — which is the front door,
 * where the email and password are enough. So the page offers both, and names
 * nothing about any salon that does exist.
 *
 * `X-Kairo-No-Salon` is for the iPhone app: a saved address that has stopped
 * naming anybody sends it back to its sign-in screen instead of showing this.
 */
function noSuchSalon(res, pathname) {
  res.setHeader('X-Kairo-No-Salon', '1');
  if (pathname.startsWith('/api/')) {
    sendJson(res, 404, { error: 'No salon at this address' });
    return;
  }
  const front = /^[a-z0-9.-]+$/.test(loginHost()) ? `https://${loginHost()}/` : '';
  res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<title>Kairo</title>'
    + '<body style="font:16px/1.55 system-ui,-apple-system,sans-serif;padding:3rem 1.5rem;color:#333;max-width:34rem;margin:0 auto">'
    + '<h1 style="font-weight:600;font-size:1.6rem;margin:0 0 .5rem">No salon at this address</h1>'
    + '<p style="margin:0 0 1.5rem">Check the link you were given.</p>'
    + (front
      ? '<p style="margin:0 0 .75rem">Have a Kairo account? You don\'t need the address — sign in with your email and password.</p>'
        + `<p style="margin:0"><a id="front-door" href="${front}" style="display:inline-block;background:#2f6fe0;color:#fff;`
        + 'text-decoration:none;font-weight:600;padding:.8rem 1.3rem;border-radius:10px">Sign in with your email</a></p>'
      : '')
    + '</body>');
}

/** A salon that exists but will not open. Its own fault, not the visitor's. */
function salonUnavailable(res, pathname) {
  res.setHeader('Retry-After', '60');
  if (pathname.startsWith('/api/')) {
    sendJson(res, 503, { error: 'This salon is temporarily unavailable' });
    return;
  }
  res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '60' });
  res.end('<!doctype html><meta charset="utf-8"><title>Kairo</title>'
    + '<body style="font:16px system-ui;padding:3rem;color:#333"><h1 style="font-weight:600">Temporarily unavailable</h1>'
    + '<p>This booking page is having trouble. Please try again in a minute.</p></body>');
}

/**
 * Is this shard fit to serve? The question a deploy has to answer.
 *
 * /api/version says only that Node is running — it reads a constant and never
 * touches a database, so it answered 200 while a salon on the same process was
 * unopenable. Render promotes a deploy on the strength of that answer and kills
 * the instance that was working, which is how a bad migration reaches every
 * customer at once.
 *
 * This reports what was actually tried: every salon opened, and its schema
 * migrated, at boot. `degraded` names any that would not open.
 *
 * It answers 200 while at least one salon is serving, and 503 only when none
 * is. Being stricter is tempting and wrong: Render restarts a service whose
 * health check fails, so 503-ing for one broken salon would take the healthy
 * ones down and then loop. Use `scripts/verify-deploy.mjs` for the strict
 * check — a deploy should refuse to be called finished while anything is
 * degraded, which is a decision for the person deploying, not for a supervisor
 * that can only respond by restarting.
 */
function sendReadiness(res) {
  // Ask about every salon that exists right now, rather than reporting on
  // whichever ones something happened to have opened already. Boot does not do
  // this and the scheduler's tick only gets there within the minute, so a
  // salon provisioned thirty seconds ago — or one nothing has visited since the
  // deploy — would otherwise be counted as fine because nobody had looked.
  // A deploy gate that depends on who got there first is not a gate.
  //
  // getTenant on an already-open salon is a map lookup, so the cost of this is
  // one open attempt per salon per deploy, not per health check.
  if (MULTI) for (const slug of listTenantSlugs()) getTenant(slug);
  const degraded = MULTI ? tenantFaults() : [];
  const salons = MULTI ? listTenantSlugs().length : 1;
  const serving = salons - degraded.length;
  res.setHeader('Cache-Control', 'no-store');
  sendJson(res, serving > 0 || salons === 0 ? 200 : 503, {
    ok: degraded.length === 0,
    version: VERSION,
    multi_tenant: MULTI,
    salons,
    serving,
    started_at: STARTED_AT,
    degraded: degraded.map((d) => ({ salon: d.slug, why: d.message, since: d.at })),
  });
}

/** Writes an owner or a customer would make, refused while a salon is in maintenance. */
function refuseReadOnly(res) {
  res.setHeader('Retry-After', '120');
  sendJson(res, 503, {
    error: 'Kairo is being updated — back in a few minutes. Nothing has been lost; please try again shortly.',
    read_only: true,
  });
}

const server = http.createServer(async (req, res) => {
  try {
    await route(req, res);
  } catch (err) {
    // Nothing above this catches, and an uncaught throw here does not fail one
    // request — it ends the process, and on a shard that is every salon at
    // once. One request must only ever be able to ruin itself.
    console.error(`request ${req.method} ${req.url}:`, err?.stack || err?.message || err);
    if (!res.headersSent) {
      try { sendJson(res, 500, { error: 'Something went wrong' }); return; } catch { /* socket gone */ }
    }
    try { res.end(); } catch { /* socket gone */ }
  }
});

async function route(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  // The platform's control API is addressed to the shard itself, not to any
  // salon, so it is answered before a Host is turned into a tenant. It is
  // 404 unless KAIRO_PLATFORM_KEY is set, which is every deployment today.
  if (url.pathname.startsWith('/api/platform/')) {
    res.setHeader('Cache-Control', 'no-store');
    if (await handlePlatform(req, res, url.pathname)) return;
  }

  // Which salon? The Host header decides, and nothing else. The health check
  // answers for any host because Render pings the raw hostname, and a shard
  // that looks down because its health check named no salon restarts forever.
  const host = effectiveHost(req.headers);
  // The front door: login.kairobookings.com, where an owner signs in without
  // knowing their own address. Decided BEFORE a host is turned into a salon,
  // so no salon can ever be served here — not even one somebody managed to
  // register under that name. See src/login-host.js.
  if (MULTI && isLoginHost(host)) { await handleLoginHost(req, res, url); return; }
  const tenant = resolveHost(host);
  if (!tenant) {
    if (url.pathname === '/api/version') { sendJson(res, 200, { version: VERSION }); return; }
    if (url.pathname === '/api/ready') { sendReadiness(res); return; }
    // A salon that exists but will not open is not the same as an address that
    // names nobody, and telling its customers to "check the link" would send
    // them looking for a mistake they did not make.
    if (MULTI && tenantFault(slugForHost(host))) { salonUnavailable(res, url.pathname); return; }
    noSuchSalon(res, url.pathname);
    return;
  }
  if (url.pathname === '/api/ready') { sendReadiness(res); return; }
  await withTenant(tenant, () => handle(req, res, url, tenant));
}

async function handle(req, res, url, tenant) {
  if (MULTI) res.setHeader('X-Kairo-Tenant', tenant.slug);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', cspFor(url.pathname));
  // Tell browsers to stick to HTTPS for two years (ignored on plain HTTP).
  res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
  // Device features: none, except the microphone for Kairo's own pages — Kai
  // listens when the owner presses the mic. Denying it outright (as this line
  // once did) made Chrome refuse speech even after the owner said yes, and the
  // mic button reported "blocked" for a reason nobody could find in Settings.
  // Still never to anything framed or third-party: (self) means this origin.
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=(), payment=()');

  // Did this come through Cloudflare? In enforce mode, anything that reached
  // the origin directly is refused here — before routing, before the session is
  // read, before a single query runs.
  const origin = checkOrigin(req, url.pathname);
  if (origin.block) {
    res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Forbidden' }));
    return;
  }

  if (url.pathname.startsWith('/api/')) {
    // Maintenance: reads keep working, writes wait. Signing in and out is
    // allowed so the owner can still see their diary and is told why. So is
    // feedback, which writes nothing here: an owner whose trial has just been
    // paused is exactly the one worth hearing from.
    if (isReadOnly() && req.method !== 'GET' && req.method !== 'HEAD'
        && !/^\/api\/(auth\/(login|logout)|feedback)$/.test(url.pathname)) {
      refuseReadOnly(res);
      return;
    }
    await handleApi(req, res, url.pathname, url.searchParams);
    return;
  }
  if (url.pathname === '/manifest.webmanifest') {
    serveManifest(res);
    return;
  }
  if (url.pathname === '/.well-known/apple-app-site-association') {
    serveAasa(res);
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405); res.end('Method not allowed'); return;
  }
  serveStatic(res, url.pathname, req);
}

// Universal links: a booking link tapped in Messages or Mail opens the app if
// it is installed, and the website if it is not. Apple fetches this over HTTPS
// from every salon's address, so it is served per salon — but the app id is
// the process's, because there is one app for every salon (see src/push.js).
//
// Deliberately narrow: /book and /r/ open the app, everything else does not.
// A universal link that swallowed the whole domain would mean a customer
// tapping a Kairo link could never reach the page in a browser again.
function serveAasa(res) {
  const appId = String(process.env.KAIRO_APPLE_APP_ID || '').trim();
  if (!appId) { res.writeHead(404, { 'Content-Type': 'application/json' }); res.end('{}'); return; }
  const body = JSON.stringify({
    applinks: {
      details: [{ appID: appId, paths: ['/book', '/book/*', '/r/*'] }],
    },
    webcredentials: { apps: [appId] },
  });
  // Apple requires application/json and no redirect. It caches for a day, so
  // this is not no-store, but it must not be cached for a week either.
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' });
  res.end(body);
}

// Web-app manifest so "Add to Home Screen" installs with the business's own
// name and brand colour (a static file couldn't know either). Served for the
// admin workspace; the icon and dark chrome match the app itself.
function serveManifest(res) {
  const name = getSetting('business_name', 'Kairo');
  const manifest = {
    name,
    short_name: name.length > 12 ? name.slice(0, 12).trim() : name,
    description: `${name} — booking, clients & payments`,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#070a10',
    theme_color: '#070a10',
    orientation: 'portrait-primary',
    icons: [
      { src: '/icons/kairo-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/kairo-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/kairo-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
  res.writeHead(200, {
    'Content-Type': 'application/manifest+json; charset=utf-8',
    'Cache-Control': 'no-cache',
  });
  res.end(JSON.stringify(manifest));
}

server.listen(PORT, HOST, () => {
  if (MULTI) {
    const slugs = listTenantSlugs();
    console.log('');
    console.log(`  ◆ Kairo v${VERSION} is running — multi-tenant`);
    console.log(`    ${slugs.length} salon${slugs.length === 1 ? '' : 's'} under ${TENANTS_DIR}`);
    console.log(`    Addresses: https://<slug>.${BASE_DOMAIN}   (Host header decides the salon)`);
    if (platformEnabled()) console.log(`    Control API: on, key ${platformKeyFingerprint()}…`);
    // Whether a salon that brought no Resend account of its own can send at
    // all. This is the difference between a new salon working from the minute
    // it is created and one that silently sends nothing until somebody pastes
    // an API key into a dashboard they have never seen — and until now the
    // only way to find out which was true in production was to wait for a
    // backup to fail. The banner says which, at every boot.
    //
    // The From address is printed because its FORMAT is the trap: notify.js
    // validates it with looksLikeEmail() and then puts the salon's own name in
    // front of it, so "Kairo <bookings@…>" fails that check and every shared
    // salon stops sending. A bare address here is correct; anything with a
    // display name in it is the bug, visible on sight.
    const sharedKey = String(process.env.KAIRO_SHARED_RESEND_KEY || '').trim();
    const sharedFrom = String(process.env.KAIRO_SHARED_FROM || '').trim();
    if (sharedKey && sharedFrom) console.log(`    Shared sender: on, from ${sharedFrom}`);
    else if (sharedKey || sharedFrom) console.log(`    !  Shared sender: HALF SET — ${sharedKey ? 'KAIRO_SHARED_FROM' : 'KAIRO_SHARED_RESEND_KEY'} is missing, so it is off`);
    else console.log('    Shared sender: off — a salon with no Resend account of its own cannot send');
    // Whether the owner's phone can be reached, because the answer now changes
    // what happens rather than just what is possible: a new booking goes to the
    // phone when push works and to the inbox when it does not. Off is a valid
    // state and says what it falls back to, so a quiet app reads as configured
    // rather than broken. Half-set is the one worth shouting about — three
    // variables have to agree and a missing one is invisible from the outside.
    const apnsBits = { KAIRO_APNS_KEY: 1, KAIRO_APNS_KEY_ID: 1, KAIRO_APNS_TEAM_ID: 1 };
    const apnsSet = Object.keys(apnsBits).filter((k) => String(process.env[k] || '').trim());
    if (apnsSet.length === 3) console.log('    Push: on — owners are told on their phone, not by email');
    else if (apnsSet.length) {
      const missing = Object.keys(apnsBits).filter((k) => !apnsSet.includes(k)).join(', ');
      console.log(`    !  Push: HALF SET — ${missing} missing, so it is off and owners fall back to email`);
    } else console.log('    Push: off — owners are told by email instead');
    // Which Kai owners are talking to. Both work; only one can fill in forms
    // and look things up, and nothing outside the server shows which it is.
    console.log(kaiAgentOn()
      ? `    Kai: the full assistant, on ${kaiModel()}`
      : '    Kai: the built-in helper only — set KAIRO_ANTHROPIC_API_KEY for the full assistant');
    if (String(process.env.KAIRO_READ_ONLY || '') === '1') console.log('    !  KAIRO_READ_ONLY=1 — every salon is refusing writes');
    console.log('');
    return;
  }
  const name = getSetting('business_name', 'your business');
  const risk = storageWarning();
  if (risk) {
    // Loud, and first. This is the one misconfiguration that loses a business
    // its whole history, and it stays silent until the day it isn't.
    console.log('');
    console.log('  ##################################################################');
    console.log('  #  DATA WILL BE LOST — this instance has no persistent disk      #');
    console.log('  ##################################################################');
    console.log(`    ${risk.message}`);
    console.log(`    Writing to: ${risk.dir}`);
  }
  // Second-loudest, and for the same reason: it stays silent until it isn't.
  // A booking link on the free hosting hostname works perfectly, so nobody
  // ever reports it — the business just quietly hands out the wrong address
  // for months, and by then it is printed on things.
  //
  // Two cases worth saying out loud, and one worth staying quiet about. An
  // address that has been *chosen* and is still the hosting one is always
  // wrong, wherever it runs. Nothing set at all is only alarming on a real
  // deployment — on somebody's laptop that is just how you start it — so that
  // half is gated on the marker variables the hosts set for us.
  const looksHosted = ['RENDER', 'RAILWAY_ENVIRONMENT', 'FLY_APP_NAME', 'DYNO', 'VERCEL', 'K_SERVICE']
    .some((k) => String(process.env[k] || '').trim() !== '');
  if (publicUrlIsRaw() && (publicUrl() || looksHosted)) {
    console.log('');
    console.log('  ------------------------------------------------------------------');
    console.log('  !  The booking link is not this business\'s own web address');
    console.log('  ------------------------------------------------------------------');
    console.log(`    Customers are being given: ${publicUrl() || '(nothing set — falls back to whatever host they arrive on)'}`);
    console.log('    Set KAIRO_PUBLIC_URL on the service to https://<business>.kairobookings.com');
    console.log('    and add the matching custom domain. See ONBOARDING.md.');
  }
  if (String(process.env.KAIRO_READ_ONLY || '') === '1') {
    console.log('');
    console.log('  !  KAIRO_READ_ONLY=1 — writes are refused (maintenance). Remove it to take bookings again.');
  }
  console.log('');
  console.log(`  ◆ Kairo v${VERSION} is running`);
  console.log(`    Workspace (${name}):  http://localhost:${PORT}`);
  console.log(`    Public booking page:  http://localhost:${PORT}/book`);
  console.log('');
  console.log('    Sign in: admin@kairo.local / admin123  (change in Settings)');
  console.log('');
});
