// Rate limiting for every endpoint — fixed-window counters, in memory.
//
// Keys are per-IP for public traffic and per-user+IP for authenticated
// traffic. Limits are deliberately generous for legitimate use (a whole salon
// behind one router never comes close) and tight where abuse hurts: login,
// creating bookings, posting reviews.
//
// Graceful by design: over-limit requests get a clean 429 JSON body with a
// Retry-After header — never a dropped socket.
//
// Set KAIRO_RATELIMIT=off to disable (load testing only; never in production).

const DISABLED = process.env.KAIRO_RATELIMIT === 'off';

// bucket → { limit, windowMs }
const POLICIES = {
  login:          { limit: 20,  windowMs: 10 * 60 * 1000 }, // brute-force guard
  // Changing a password requires the current one, so a stolen session is not
  // enough on its own — but at the generic authed limit a hijacked session
  // could still guess the current password hundreds of times a minute. This
  // bucket makes that as slow as attacking the login itself.
  password:       { limit: 10,  windowMs: 15 * 60 * 1000 },
  public_book:    { limit: 12,  windowMs: 5 * 60 * 1000 },  // booking spam guard
  public_review:  { limit: 10,  windowMs: 10 * 60 * 1000 },
  // Joining a waitlist creates a client record, so it gets the same guard as
  // booking — tighter, in fact, since nobody legitimately joins twelve times.
  public_waitlist: { limit: 6, windowMs: 10 * 60 * 1000 },
  public_attempt: { limit: 20, windowMs: 10 * 60 * 1000 },
  // A special request is free text a stranger types straight into the owner's
  // dashboard, so it is the softest spam target on the whole booking page.
  // Tighter than the waitlist: nobody legitimately sends four in ten minutes.
  public_enquiry: { limit: 4, windowMs: 10 * 60 * 1000 },
  // The front door at login.kairobookings.com. Every salon's accounts sit
  // behind this one form, which makes it worth more to an attacker than any
  // single salon's login — so it is tighter than 'login', and it is backed by
  // a per-email lock in src/central-login.js that this cannot provide.
  central_login:  { limit: 12, windowMs: 10 * 60 * 1000 },
  // "Forgot password?" sends an email, so it is the tightest thing here. The
  // per-address cap in src/password-reset.js stops one inbox being flooded;
  // this stops one machine trying a thousand inboxes.
  public_forgot:  { limit: 5,  windowMs: 15 * 60 * 1000 },
  central_forgot: { limit: 5,  windowMs: 15 * 60 * 1000 },
  // Using a reset link. 256 bits cannot be guessed; this is belt and braces,
  // with room for somebody who picks a password that is too short twice.
  public_reset:   { limit: 20, windowMs: 15 * 60 * 1000 },
  // Redeeming a pass from the front door. The pass is 256 bits, so guessing is
  // hopeless; this is the same belt-and-braces the cancel link gets.
  public_handoff: { limit: 30, windowMs: 10 * 60 * 1000 },
  // The cancel link's token is a credential, so looking one up is guessable in
  // principle — kept tight for the same reason login is, even though a 128-bit
  // token makes brute force hopeless. Generous enough for a client who opens
  // their link, thinks about it, and comes back.
  public_cancel:  { limit: 30,  windowMs: 10 * 60 * 1000 },
  // Same reasoning as the cancel link, and it changes something: an unsubscribe
  // token is a credential that opts somebody out permanently. Brute force is
  // hopeless against 144 bits, but this costs nothing and keeps the two links
  // that carry a token treated alike.
  public_unsub:   { limit: 30,  windowMs: 10 * 60 * 1000 },
  public_deposit: { limit: 20,  windowMs: 10 * 60 * 1000 },
  public_read:    { limit: 240, windowMs: 60 * 1000 },      // info/availability/ics/review-form
  // A message to Kai can be several model calls; this keeps a runaway tab (or
  // a stolen session) from spending the platform's Claude budget. Twenty in
  // ten minutes is a message every thirty seconds — faster than anybody runs
  // a salon. The daily cap per salon is in api.js (kaiLimited).
  kai:            { limit: 20,  windowMs: 10 * 60 * 1000 },
  // "Give feedback" emails Kairo through the sender every salon shares, so a
  // stuck button (or a mischievous trial) must not use up their allowance. The
  // second is per salon per day, counted in src/api.js.
  feedback:       { limit: 5,   windowMs: 10 * 60 * 1000 },
  feedback_day:   { limit: 20,  windowMs: 24 * 60 * 60 * 1000 },
  authed:         { limit: 600, windowMs: 60 * 1000 },      // per user+IP, anti-runaway
  api_global:     { limit: 900, windowMs: 60 * 1000 },      // absolute per-IP ceiling
};

const windows = new Map(); // `${bucket}:${key}` → { count, resetAt }
let lastSweep = Date.now();

function sweep() {
  const now = Date.now();
  if (now - lastSweep < 60 * 1000 && windows.size < 50_000) return;
  lastSweep = now;
  for (const [k, w] of windows) {
    if (w.resetAt <= now) windows.delete(k);
  }
}

// The documented deployments (Render, or a VPS behind Caddy/nginx) all sit
// behind a proxy that sets x-forwarded-for, so it is trusted by default.
// If you expose the Node process directly to the internet with no proxy,
// set KAIRO_TRUST_PROXY=0 so clients can't spoof their IP past the limiter.
const TRUST_PROXY = process.env.KAIRO_TRUST_PROXY !== '0';

// Cloudflare sets CF-Connecting-IP on every request it forwards and discards
// any value the caller supplied, so it is the one client-IP header that cannot
// be forged from outside. Every business on the platform is behind Cloudflare
// by construction, so this is trusted by default; set 0 for a deployment that
// is not, or the header becomes spoofable in exactly the way this guards.
const TRUST_CF = process.env.KAIRO_BEHIND_CLOUDFLARE !== '0';

// How many proxies sit in front of this process. Render's own balancer is one.
const PROXY_HOPS = Math.max(1, Number(process.env.KAIRO_PROXY_HOPS) || 1);

/**
 * The client's IP, as trustworthily as the deployment allows.
 *
 * NEVER the first value of X-Forwarded-For. Every hop APPENDS to that header,
 * and the chain starts with whatever the caller wrote — Cloudflare adds to it
 * rather than replacing it. Keying the limiter on the leftmost entry made every
 * limit in this file optional: send a fresh value per request and the login
 * brute-force guard, the booking-spam guard and the global ceiling all reset.
 *
 * In preference order:
 *   1. CF-Connecting-IP — set by Cloudflare, unforgeable through Cloudflare.
 *   2. X-Forwarded-For counted from the RIGHT, past the proxies we trust, so
 *      the entries the caller controls are never the ones we read.
 *   3. The socket address.
 *
 * One residual gap this cannot close on its own: a service's raw
 * *.onrender.com address bypasses Cloudflare, and nothing on that path sets
 * CF-Connecting-IP. Closing it is what the origin lock in origin.js is for.
 */
export function clientIp(req) {
  if (!TRUST_PROXY) return req.socket.remoteAddress || 'unknown';

  if (TRUST_CF) {
    const cf = String(req.headers['cf-connecting-ip'] || '').trim();
    if (cf) return cf;
  }

  const chain = String(req.headers['x-forwarded-for'] || '')
    .split(',').map((s) => s.trim()).filter(Boolean);
  if (chain.length) return chain[Math.max(0, chain.length - PROXY_HOPS)];

  return req.socket.remoteAddress || 'unknown';
}

/** Which policy bucket a request falls into (public routes get their own). */
export function classifyRequest(method, pathname) {
  if (pathname === '/api/auth/login') return 'login';
  if (pathname === '/api/auth/password') return 'password';
  // Changing the sign-in email asks for the current password, so a stolen
  // session must not be able to guess it here at the generic authed rate.
  if (pathname === '/api/account/profile') return 'password';
  if (pathname === '/api/feedback') return 'feedback';
  if (pathname === '/api/auth/forgot') return 'public_forgot';
  if (pathname === '/api/auth/reset' || pathname === '/api/auth/reset/check') return 'public_reset';
  if (pathname === '/api/public/book' && method === 'POST') return 'public_book';
  if (pathname === '/api/public/review' && method === 'POST') return 'public_review';
  if (pathname === '/api/public/waitlist' && method === 'POST') return 'public_waitlist';
  if (pathname === '/api/public/enquiry' && method === 'POST') return 'public_enquiry';
  if (pathname === '/api/auth/handoff') return 'public_handoff';
  // Fires as somebody types, so it needs more headroom than a booking — but it
  // writes contact details, so it still needs a ceiling.
  if (pathname === '/api/public/booking-attempt') return 'public_attempt';
  if (pathname === '/api/public/cancel') return 'public_cancel'; // GET too — the lookup is the guessable part
  if (pathname === '/api/public/unsubscribe') return 'public_unsub'; // GET too, same reason
  if (pathname === '/api/public/confirm-deposit') return 'public_deposit';
  if (pathname.startsWith('/api/public/') || pathname.startsWith('/api/auth/verify-email')) return 'public_read';
  return 'authed';
}

/**
 * Count this request against `bucket` for `key`.
 * Returns null when allowed, or { retryAfterSec } when over the limit.
 */
export function hit(bucket, key) {
  if (DISABLED) return null;
  sweep();
  const policy = POLICIES[bucket];
  if (!policy) return null;
  const now = Date.now();
  const mapKey = `${bucket}:${key}`;
  let w = windows.get(mapKey);
  if (!w || w.resetAt <= now) {
    w = { count: 0, resetAt: now + policy.windowMs };
    windows.set(mapKey, w);
  }
  w.count += 1;
  if (w.count > policy.limit) {
    return { retryAfterSec: Math.max(1, Math.ceil((w.resetAt - now) / 1000)) };
  }
  return null;
}
