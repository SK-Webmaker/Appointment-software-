// The platform: the only part of Kairo that knows more than one salon exists.
//
// It sells Kairo, takes the payment, screens the signup, asks the shard for a
// salon, and keeps the short queue of things only a person can decide. It
// never holds a salon's client data and has no route that could return any.
//
// Same house rules as the product: node:http, node:sqlite, no dependencies.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { db, getSetting, record, openTask } from './db.js';
import * as signup from './signup.js';
import * as stripe from './stripe.js';
import * as shard from './shard.js';
import * as connect from './connect.js';
import * as siteEnquiry from './site-enquiry.js';
import { appStoreId } from '../src/app-store.js';
import { overview } from './overview.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
/** Served both with and without .html — the App Store listing names them bare. */
const POLICY_PAGES = new Set(['privacy', 'terms', 'refunds', 'support']);
const PORT = Number(process.env.PLATFORM_PORT || 4830);
const HOST = process.env.PLATFORM_HOST || '0.0.0.0';
const ORIGIN = () => String(process.env.PLATFORM_ORIGIN || `http://127.0.0.1:${PORT}`).replace(/\/+$/, '');

// ── small helpers ──────────────────────────────────────────────────────────
const json = (res, status, data) => {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store' });
  res.end(body);
};
function readRaw(req, max = 1_000_000) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > max) { req.resume(); reject(Object.assign(new Error('Payload too large'), { status: 413 })); return; } chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
async function readJson(req) {
  const raw = await readRaw(req);
  if (!raw) return {};
  let parsed;
  try { parsed = JSON.parse(raw); } catch { throw Object.assign(new Error('Invalid JSON body'), { status: 400 }); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Object.assign(new Error('Expected a JSON object'), { status: 400 });
  return parsed;
}
/** The visitor's address, read the way Kairo reads it: never the leftmost hop. */
function clientIp(req) {
  const cf = String(req.headers['cf-connecting-ip'] || '').trim();
  if (cf) return cf;
  const chain = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (chain.length) return chain[chain.length - 1];
  return req.socket.remoteAddress || 'unknown';
}

// ── rate limiting ──────────────────────────────────────────────────────────
// A signup form on the open internet is a form anybody can post to. Small,
// fixed windows, per address — the same shape as the product's limiter.
const POLICIES = {
  signup: { limit: 6, windowMs: 60 * 60 * 1000 },
  verify: { limit: 30, windowMs: 15 * 60 * 1000 },
  checkout: { limit: 10, windowMs: 15 * 60 * 1000 },
  status: { limit: 600, windowMs: 60 * 1000 },
  enquiry: { limit: 8, windowMs: 60 * 60 * 1000 },
  operator: { limit: 60, windowMs: 60 * 1000 },
  global: { limit: 900, windowMs: 60 * 1000 },
};
const windows = new Map();
const DISABLED = process.env.PLATFORM_RATELIMIT === 'off';
function hit(bucket, key) {
  if (DISABLED) return null;
  const p = POLICIES[bucket];
  if (!p) return null;
  const now = Date.now();
  if (windows.size > 20000) for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k);
  const id = `${bucket}:${key}`;
  let w = windows.get(id);
  if (!w || w.resetAt <= now) { w = { count: 0, resetAt: now + p.windowMs }; windows.set(id, w); }
  w.count += 1;
  return w.count > p.limit ? { retryAfterSec: Math.ceil((w.resetAt - now) / 1000) } : null;
}

// ── operator session ───────────────────────────────────────────────────────
// One password, one signed cookie. There is exactly one operator and adding
// user accounts here would be building a product nobody asked for.
const OPERATOR_COOKIE = 'kairo_operator';
const operatorPassword = () => String(process.env.PLATFORM_OPERATOR_PASSWORD || '').trim();
// Twelve hours by default; thirty days when the operator ticks "keep me
// signed in" on their own phone, where the console lives on the home screen.
const OPERATOR_HOURS = (remember) => (remember ? 30 * 24 : 12);
function mintOperator(remember = false) {
  const exp = Date.now() + OPERATOR_HOURS(remember) * 60 * 60 * 1000;
  const mac = crypto.createHmac('sha256', getSetting('platform_secret')).update(`operator.${exp}`).digest('base64url');
  return `${exp}.${mac}`;
}
function operatorOk(req) {
  const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (bearer && operatorPassword()) {
    const a = Buffer.from(bearer); const b = Buffer.from(operatorPassword());
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
  }
  const cookie = /kairo_operator=([^;]+)/.exec(req.headers.cookie || '')?.[1];
  if (!cookie) return false;
  const [exp, mac] = decodeURIComponent(cookie).split('.');
  if (!exp || !mac || Number(exp) < Date.now()) return false;
  const expected = crypto.createHmac('sha256', getSetting('platform_secret')).update(`operator.${exp}`).digest('base64url');
  const a = Buffer.from(mac); const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ── static ─────────────────────────────────────────────────────────────────
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
function serveStatic(res, rel) {
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(403); res.end('Forbidden'); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': path.extname(file) === '.html' ? 'no-cache' : 'public, max-age=300' });
    res.end(data);
  });
}

// The brand faces come from Google Fonts, so the stylesheet host and the font
// host are named explicitly. Without these two the pages still render — in the
// system font, silently, which is the failure that looks like a design choice.
// Nothing else is widened: scripts stay same-origin only.
const CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "script-src 'self'",
  "connect-src 'self'",
  "form-action 'self'",
].join('; ');

// ── routes ─────────────────────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const p = url.pathname;
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');

  const ip = clientIp(req);
  if (p.startsWith('/api/')) {
    const over = hit('global', ip);
    if (over) { res.setHeader('Retry-After', String(over.retryAfterSec)); return json(res, 429, { error: 'Too many requests — please wait a moment.' }); }
  }

  try {
    if (p === '/' || p === '/start') { if (url.searchParams.get('cancelled')) res.setHeader('X-Payment-Cancelled', '1'); return serveStatic(res, 'start.html'); }
    if (p === '/done') return serveStatic(res, 'start.html');
    if (p === '/operator') return serveStatic(res, 'operator.html');
    if (p === '/connect') return serveStatic(res, 'connect.html');
    if (p === '/keep') return serveStatic(res, 'keep.html');
    if (p === '/health') return json(res, 200, { ok: true });
    // The policies answer without the .html, because that is how they are
    // written down in places that cannot be edited later: the App Store
    // listing names https://kairobookings.com/privacy and /support, and a
    // 404 on either is a rejected submission. The .html paths keep working,
    // so links already sent out do not break.
    if (POLICY_PAGES.has(p.slice(1))) return serveStatic(res, `${p.slice(1)}.html`);
    if (!p.startsWith('/api/')) return serveStatic(res, p === '/' ? 'start.html' : p);
    return await api(req, res, url, ip);
  } catch (err) {
    const status = err.status || 500;
    if (status === 500) console.error('platform:', err);
    if (!res.writableEnded) json(res, status, { error: err.message || 'Server error', ...(err.data ? { data: err.data } : {}) });
  }
  return undefined;
});

async function api(req, res, url, ip) {
  const p = url.pathname;
  const limited = (bucket) => {
    const over = hit(bucket, ip);
    if (over) { res.setHeader('Retry-After', String(over.retryAfterSec)); json(res, 429, { error: `Too many attempts — try again in ${Math.ceil(over.retryAfterSec / 60)} minutes.` }); return true; }
    return false;
  };

  // A client's enquiry from a website we built: texted to the owner, emailed
  // as a backup. See site-enquiry.js. Only the site's own origins may post.
  const enq = p.match(/^\/api\/site-enquiry\/([a-z0-9-]{1,40})$/);
  if (enq) {
    const site = siteEnquiry.siteFor(enq[1]);
    const allow = siteEnquiry.allowedOrigin(site, String(req.headers.origin || ''));
    if (allow) {
      res.setHeader('Access-Control-Allow-Origin', allow);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Max-Age', '86400');
    }
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return undefined; }
    if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
    if (!site || !allow) return json(res, 404, { error: 'Unknown site' });
    if (limited('enquiry')) return undefined;
    const parsed = siteEnquiry.parseEnquiry(await readJson(req));
    if (parsed.spam) return json(res, 200, { ok: true });
    if (parsed.error) return json(res, 400, { error: parsed.error });
    const r = await siteEnquiry.deliver(site, parsed.enquiry);
    console.log(`site-enquiry: ${enq[1]} sms=${r.sms.ok ? 'ok' : r.sms.detail} email=${r.email.ok ? 'ok' : r.email.detail}`);
    if (!r.ok) return json(res, 502, { error: 'Couldn’t send just now. Please message on Instagram instead.' });
    return json(res, 200, { ok: true, sms: r.sms.ok, email: r.email.ok });
  }

  // ── the signup flow ──────────────────────────────────────────────────────
  if (p === '/api/price' && req.method === 'GET') {
    return json(res, 200, { price_cents: signup.PRICE_CENTS(), plans: signup.publicPlans(), currency: 'AUD', base_domain: signup.BASE_DOMAIN(), trial_days: signup.TRIAL_DAYS() });
  }

  // The founding offer's private link asks whether its code is good. A wrong
  // code learns nothing but "no".
  if (p === '/api/offer' && req.method === 'GET') {
    if (limited('status')) return undefined;
    return json(res, 200, signup.offerStatus(url.searchParams.get('code')));
  }

  if (p === '/api/slug' && req.method === 'GET') {
    const wanted = String(url.searchParams.get('slug') || '').trim().toLowerCase();
    const from = String(url.searchParams.get('from') || '');
    const slug = wanted || signup.slugify(from);
    if (!slug) return json(res, 200, { slug: '', ok: false, reason: 'Type your business name and we will suggest one.' });
    const r = await signup.slugAvailable(slug);
    return json(res, 200, { slug, ...r, url: signup.publicUrlFor(slug) });
  }

  if (p === '/api/signup' && req.method === 'POST') {
    if (limited('signup')) return undefined;
    const out = await signup.startSignup(await readJson(req), { ip });
    return json(res, 200, out);
  }

  if (p === '/api/verify' && req.method === 'POST') {
    if (limited('verify')) return undefined;
    const b = await readJson(req);
    return json(res, 200, signup.verifyCode(b.token, b.kind, b.code));
  }

  if (p === '/api/resend' && req.method === 'POST') {
    if (limited('verify')) return undefined;
    const b = await readJson(req);
    return json(res, 200, await signup.resendCode(b.token, b.kind || 'email'));
  }

  if (p === '/api/checkout' && req.method === 'POST') {
    if (limited('checkout')) return undefined;
    const b = await readJson(req);
    return json(res, 200, await signup.beginCheckout(b.token, ORIGIN(), b.plan));
  }

  // "Start my free trial": after the email code, instead of paying.
  if (p === '/api/trial/start' && req.method === 'POST') {
    if (limited('checkout')) return undefined;
    const b = await readJson(req);
    return json(res, 200, await signup.startTrial(b.token));
  }

  // Keeping a free trial: the page an owner reaches from inside their own
  // Kairo (or from a trial email), by the handle only they were given.
  if (p === '/api/keep/status' && req.method === 'GET') {
    if (limited('status')) return undefined;
    return json(res, 200, signup.keepStatus(url.searchParams.get('t')));
  }
  if (p === '/api/keep/checkout' && req.method === 'POST') {
    if (limited('checkout')) return undefined;
    const b = await readJson(req);
    return json(res, 200, await signup.keepCheckout(b.t, ORIGIN(), b.plan));
  }

  if (p === '/api/status' && req.method === 'GET') {
    if (limited('status')) return undefined;
    return json(res, 200, signup.statusFor(url.searchParams.get('token')));
  }

  // ── the business, back from its own Kairo ────────────────────────────────
  // Reached by a link only a signed-in owner can see. Everything here is
  // something the salon's own instance deliberately cannot do: it holds no
  // Cloudflare token and no Stripe key, and it should not.
  if (p === '/api/connect/status' && req.method === 'GET') {
    if (limited('status')) return undefined;
    const b = signup.byConnectToken(url.searchParams.get('t'));
    const owner = db.prepare('SELECT email FROM owners WHERE id = ?').get(b.owner_id);
    return json(res, 200, {
      business_name: b.name,
      slug: b.slug,
      url: signup.publicUrlFor(b.slug),
      owner_email: owner.email,
      state: b.state,
      // What a refund inside the window gives back: the whole price on the
      // one-payment plan, the first payment on the monthly one (the second
      // falls a month in, after the 14 days are up).
      price_cents: signup.refundableCents(b),
      plan: signup.planFor(b.plan).id,
      total_cents: b.price_cents,
      paid_at: b.paid_at,
      refund_days_left: signup.refundDaysLeft(b),
      // 0: no change-of-mind refunds, so the app shows no countdown.
      refund_window_days: signup.refundDays(),
      refunded: Boolean(b.refunded_at),
      base_domain: signup.BASE_DOMAIN(),
      suggested_domain: `${b.slug}.${signup.BASE_DOMAIN()}`,
      email: connect.emailStatus(b.id),
    });
  }

  if (p === '/api/connect/email' && req.method === 'POST') {
    if (limited('checkout')) return undefined;
    const body = await readJson(req);
    const b = signup.byConnectToken(body.t);
    // Their own email address is one of the five things a free trial is shown
    // but not given (src/trial.js).
    if (['trial', 'trial_ended'].includes(b.state)) return json(res, 402, { error: 'Your own email address comes with Kairo once you choose a plan.', locked: 'email' });
    const out = await connect.connectEmail(b.id, String(body.resend_key || '').trim(), { domain: String(body.domain || '').trim() });
    return json(res, 200, out);
  }

  if (p === '/api/connect/refund' && req.method === 'POST') {
    if (limited('checkout')) return undefined;
    const body = await readJson(req);
    const tb = signup.byConnectToken(body.t);
    if (['trial', 'trial_ended'].includes(tb.state) && !tb.paid_at) return json(res, 409, { error: 'A free trial has nothing to refund. To end it, close the account.' });
    return json(res, 200, await signup.selfRefund(body.t, String(body.reason || '').slice(0, 300)));
  }

  // The app's "delete my account". The salon has already shut itself by the
  // time this arrives; this is the half that owns the money and the files.
  if (p === '/api/connect/delete' && req.method === 'POST') {
    if (limited('checkout')) return undefined;
    const body = await readJson(req);
    return json(res, 200, await signup.selfDelete(body.token || body.t, String(body.reason || '').slice(0, 300)));
  }

  // ── Stripe ───────────────────────────────────────────────────────────────
  // The only thing that may cause a salon to be provisioned. Verified against
  // the raw bytes, because a re-serialised body has a different signature.
  if (p === '/api/stripe/webhook' && req.method === 'POST') {
    const raw = await readRaw(req);
    const check = stripe.verifyWebhook(raw, req.headers['stripe-signature']);
    if (!check.ok) { record(null, 'webhook:rejected', check.reason); return json(res, 400, { error: `Signature check failed: ${check.reason}` }); }
    let event;
    try { event = JSON.parse(raw); } catch { return json(res, 400, { error: 'Invalid JSON' }); }
    // Answer Stripe immediately; provisioning takes a moment and Stripe should
    // never be kept waiting (it retries on a timeout, which would be harmless
    // but noisy).
    json(res, 200, { received: true });
    if (event.type === 'checkout.session.completed') {
      const s = event.data?.object || {};
      if (s.payment_status === 'paid') {
        try {
          await signup.onPaid({
            sessionId: s.id, paymentIntent: s.payment_intent, amountTotal: s.amount_total,
            subscription: s.mode === 'subscription' ? s.subscription : '', customer: s.customer || '',
            businessId: s.metadata?.business_id || '',
          });
        }
        catch (err) { console.error('provisioning after payment:', err.message); }
      }
    } else if (event.type === 'charge.dispute.created') {
      const d = event.data?.object || {};
      let biz = db.prepare("SELECT id, slug FROM businesses WHERE stripe_payment_intent = ? AND stripe_payment_intent != ''").get(d.payment_intent || '');
      // A monthly plan's payments are not one payment intent: find the salon by
      // the customer the disputed charge belongs to.
      if (!biz && d.charge) {
        try {
          const cus = await stripe.chargeCustomer(typeof d.charge === 'string' ? d.charge : d.charge.id);
          if (cus) biz = db.prepare('SELECT id, slug FROM businesses WHERE stripe_customer = ?').get(cus);
        } catch { /* reported as unmatched below */ }
      }
      if (biz) {
        // A dispute suspends, never deletes: a chargeback and a mistake look
        // the same from here and only one of them should be irreversible.
        try { await shard.patchTenant(biz.slug, { read_only: true }); } catch { /* reported below anyway */ }
        record(biz.id, 'stripe:dispute', 'suspended pending review');
        openTask(biz.id, 'refund_request', 'Card payment disputed — the salon is suspended, its data kept.');
      }
    }
    return undefined;
  }

  // ── the operator's queue ─────────────────────────────────────────────────
  if (p === '/api/operator/login' && req.method === 'POST') {
    if (limited('operator')) return undefined;
    const b = await readJson(req);
    const given = String(b.password || '');
    const want = operatorPassword();
    if (!want) return json(res, 503, { error: 'No operator password is set on this platform.' });
    const x = Buffer.from(given); const y = Buffer.from(want);
    if (x.length !== y.length || !crypto.timingSafeEqual(x, y)) return json(res, 401, { error: 'Wrong password' });
    const remember = b.remember === true;
    res.setHeader('Set-Cookie', `${OPERATOR_COOKIE}=${encodeURIComponent(mintOperator(remember))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${OPERATOR_HOURS(remember) * 3600}${ORIGIN().startsWith('https') ? '; Secure' : ''}`);
    return json(res, 200, { ok: true });
  }

  if (p.startsWith('/api/operator/')) {
    if (limited('operator')) return undefined;
    if (!operatorOk(req)) return json(res, 401, { error: 'Not signed in' });

    if (p === '/api/operator/queue' && req.method === 'GET') {
      const tasks = db.prepare(
        `SELECT t.*, b.slug, b.name AS business_name, b.state, b.flags, b.price_cents, b.abn, b.abn_name, o.email, o.phone
           FROM tasks t LEFT JOIN businesses b ON b.id = t.business_id LEFT JOIN owners o ON o.id = b.owner_id
          WHERE t.state = 'open' ORDER BY t.id DESC LIMIT 200`
      ).all();
      // Records the operator removed as tests are kept, but not counted or listed.
      const recent = db.prepare(
        `SELECT b.id, b.slug, b.name, b.state, b.price_cents, b.created_at, b.ready_at, o.email
           FROM businesses b LEFT JOIN owners o ON o.id = b.owner_id
          WHERE b.state != 'removed' ORDER BY b.id DESC LIMIT 50`
      ).all();
      const totals = db.prepare("SELECT COUNT(*) AS all_n, SUM(state = 'ready') AS ready_n, SUM(state = 'flagged') AS flagged_n FROM businesses WHERE state != 'removed'").get();
      return json(res, 200, { tasks, recent, totals });
    }

    // Everything the dashboard shows, in one call: money, salons, the funnel,
    // twelve weeks of sales, what happened lately and whether it all works.
    if (p === '/api/operator/overview' && req.method === 'GET') {
      const tasks = db.prepare(
        `SELECT t.*, b.slug, b.name AS business_name, b.state, b.flags, b.price_cents, b.abn, b.abn_name, o.email, o.phone
           FROM tasks t LEFT JOIN businesses b ON b.id = t.business_id LEFT JOIN owners o ON o.id = b.owner_id
          WHERE t.state = 'open' ORDER BY t.id DESC LIMIT 200`
      ).all();
      return json(res, 200, { ...await overview(), tasks });
    }

    if (p === '/api/operator/logout' && req.method === 'POST') {
      res.setHeader('Set-Cookie', `${OPERATOR_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${ORIGIN().startsWith('https') ? '; Secure' : ''}`);
      return json(res, 200, { ok: true });
    }

    const m = /^\/api\/operator\/business\/(\d+)\/(approve|refund|retry|export|remove|send-copy|welcome|receipt)$/.exec(p);
    if (m && req.method === 'POST') {
      const id = Number(m[1]);
      if (m[2] === 'approve') {
        const b = db.prepare('SELECT * FROM businesses WHERE id = ?').get(id);
        if (!b) return json(res, 404, { error: 'No such business' });
        if (b.state !== 'flagged') return json(res, 409, { error: `That signup is ${b.state}, not flagged` });
        record(id, 'operator:approve');
        db.prepare("UPDATE businesses SET state = 'paid' WHERE id = ?").run(id);
        return json(res, 200, await signup.provision(id));
      }
      if (m[2] === 'retry') { record(id, 'operator:retry'); return json(res, 200, await signup.advance(id)); }
      if (m[2] === 'remove') { record(id, 'operator:remove'); return json(res, 200, await signup.removeTestRecord(id)); }
      if (m[2] === 'send-copy') { record(id, 'operator:send-copy'); return json(res, 200, await signup.sendPartingCopy(id)); }
      if (m[2] === 'welcome') { record(id, 'operator:welcome'); return json(res, 200, await signup.resendWelcome(id)); }
      if (m[2] === 'receipt') {
        const b = db.prepare('SELECT * FROM businesses WHERE id = ?').get(id);
        if (!b) return json(res, 404, { error: 'No such business' });
        if (!b.paid_at) return json(res, 409, { error: 'They have not paid, so there is no receipt to send' });
        record(id, 'operator:receipt');
        const r = await signup.sendReceipt(id, b.stripe_payment_intent, b.price_cents);
        return r.ok ? json(res, 200, r) : json(res, 502, { error: `The receipt could not be sent: ${r.detail || 'unknown'}` });
      }
      if (m[2] === 'refund') {
        const body = await readJson(req).catch(() => ({}));
        record(id, 'operator:refund', String(body.reason || ''));
        return json(res, 200, await signup.refundBusiness(id, { reason: String(body.reason || ''), by: 'operator' }));
      }
    }

    // Every salon the shard serves, for "Send a salon its numbers". Salons
    // from before the platform (moved across by hand) are on the shard but
    // not in this database, so the shard is asked rather than the table.
    if (p === '/api/operator/salons' && req.method === 'GET') {
      const { tenants = [] } = await shard.listTenants();
      const named = new Map(db.prepare("SELECT slug, name FROM businesses WHERE state != 'removed'").all().map((b) => [b.slug, b.name]));
      const salons = await Promise.all(tenants.map(async (slug) => {
        let name = named.get(slug) || '';
        if (!name) { try { name = (await shard.getTenant(slug))?.business_name || ''; } catch { /* the slug still works */ } }
        return { slug, name: name || slug };
      }));
      return json(res, 200, { salons: salons.sort((a, b) => a.name.localeCompare(b.name)) });
    }

    // Email one salon's owner their numbers. Worked out and sent by the shard,
    // to that salon's own owner only; nothing about the salon's clients comes
    // through here.
    const rp = /^\/api\/operator\/salon\/([a-z0-9-]{1,40})\/report$/.exec(p);
    if (rp && req.method === 'POST') {
      const body = await readJson(req).catch(() => ({}));
      const out = await shard.emailReport(rp[1], {
        preset: String(body.preset || ''), from: String(body.from || ''), to: String(body.to || ''), email: String(body.email || ''),
      });
      const biz = db.prepare('SELECT id FROM businesses WHERE slug = ?').get(rp[1]);
      record(biz?.id || null, 'operator:report', `${rp[1]} ${out.from}..${out.to} → ${out.sent_to}`);
      return json(res, 200, out);
    }

    const ce = /^\/api\/operator\/business\/(\d+)\/connect-email$/.exec(p);
    if (ce && req.method === 'POST') {
      const body = await readJson(req);
      const out = await connect.connectEmail(Number(ce[1]), String(body.resend_key || '').trim(), { domain: String(body.domain || '').trim() });
      return json(res, 200, out);
    }

    const t = /^\/api\/operator\/task\/(\d+)\/done$/.exec(p);
    if (t && req.method === 'POST') {
      const body = await readJson(req).catch(() => ({}));
      db.prepare("UPDATE tasks SET state = 'done', done_at = datetime('now'), done_note = ? WHERE id = ?").run(String(body.note || '').slice(0, 500), Number(t[1]));
      return json(res, 200, { ok: true });
    }

    const ev = /^\/api\/operator\/business\/(\d+)$/.exec(p);
    if (ev && req.method === 'GET') {
      const id = Number(ev[1]);
      const b = db.prepare('SELECT * FROM businesses WHERE id = ?').get(id);
      if (!b) return json(res, 404, { error: 'No such business' });
      const { pass_hash: _h, salt: _s, ...safe } = b;
      return json(res, 200, {
        business: safe,
        owner: db.prepare('SELECT name, email, phone, email_verified, phone_verified FROM owners WHERE id = ?').get(b.owner_id),
        events: db.prepare('SELECT at, kind, detail FROM events WHERE business_id = ? ORDER BY id DESC LIMIT 200').all(id),
        url: signup.publicUrlFor(b.slug),
      });
    }

    return json(res, 404, { error: 'Not found' });
  }

  return json(res, 404, { error: 'Not found' });
}

// An unpaid address is held for a week, then released. Once an hour is plenty.
setInterval(() => { try { signup.expireStale(); } catch (err) { console.error('expiry:', err.message); } }, 60 * 60 * 1000).unref?.();
// A refunded salon's files are deleted a week after the refund. Hourly is
// plenty; the interval is shortened only by tests.
const PURGE_EVERY_MS = Number(process.env.PLATFORM_PURGE_EVERY_MS) || 60 * 60 * 1000;
setInterval(() => { signup.purgeDue().catch((err) => console.error('purge:', err.message)); }, PURGE_EVERY_MS).unref?.();
// The free trials' clock: their emails, the pause on day 14 and the deletion
// on day 21. Hourly; shortened only by tests.
const TRIAL_EVERY_MS = Number(process.env.PLATFORM_TRIAL_EVERY_MS) || 60 * 60 * 1000;
setInterval(() => { signup.trialTick().catch((err) => console.error('trials:', err.message)); }, TRIAL_EVERY_MS).unref?.();

server.listen(PORT, HOST, () => {
  appStoreId(); // start finding the App Store listing now, so the first welcome email links to it
  const price = (signup.PRICE_CENTS() / 100).toFixed(2);
  console.log('');
  console.log('  ◆ Kairo platform');
  const m = signup.PLANS().monthly;
  console.log(`    Signup        ${ORIGIN()}/start   (A$${price} once, or ${m.payments} × A$${(m.cents / 100).toFixed(2)} monthly)`);
  console.log(`    Operator      ${ORIGIN()}/operator`);
  console.log(`    Shard         ${shard.SHARD_URL()}`);
  // Can this platform actually talk to that shard, or does it only know the
  // address? The two share a secret, and a rotation that reaches one service
  // and not the other leaves everything looking healthy: the signup page
  // loads, the card is charged, and provisioning is the first thing that
  // finds out. That is the worst possible moment and somebody else's money.
  //
  // So the link is exercised at boot rather than assumed. Asynchronous and
  // never fatal — a shard that is briefly down must not stop the platform
  // starting, and the line says which of the two failed, because "cannot
  // reach it" and "it refused my key" need different fixes.
  shard.health().then(
    (h) => console.log(`    Link          ok — the shard answers and accepts this key (${h?.tenants ?? '?'} salons)`),
    (e) => {
      const why = String(e && e.message || e);
      const refused = /401|unauthoris|signature/i.test(why);
      console.log(refused
        ? '    !  Link: the shard REFUSED this key — KAIRO_PLATFORM_KEY differs between the two services, so no salon can be provisioned'
        : `    !  Link: cannot reach the shard — ${why.slice(0, 120)}`);
    },
  );
  console.log(`    Salons on     *.${signup.BASE_DOMAIN()}`);
  const mode = stripe.stripeMode();
  if (mode === 'unset') console.log('    !  STRIPE_SECRET_KEY is not set — nobody can pay');
  else if (mode === 'test') console.log('    !  Stripe: TEST MODE — cards are never charged and salons are handed out free');
  else if (mode === 'unknown') console.log('    !  Stripe: key is neither a live nor a test key — check STRIPE_SECRET_KEY');
  else console.log('    Stripe        live — real cards, real money');
  if (!process.env.STRIPE_WEBHOOK_SECRET) console.log('    !  STRIPE_WEBHOOK_SECRET is not set — payments cannot be confirmed');
  if (!process.env.KAIRO_PLATFORM_KEY) console.log('    !  KAIRO_PLATFORM_KEY is not set — the shard will refuse every call');
  if (!process.env.CLOUDFLARE_API_TOKEN) console.log('    !  CLOUDFLARE_API_TOKEN is not set — salon email cannot be connected');
  if (!operatorPassword()) console.log('    !  PLATFORM_OPERATOR_PASSWORD is not set — the queue cannot be opened');
  // Step 2 of the signup emails a code, and a signup cannot advance without
  // it. Missing credentials here do not fail loudly on their own — the send is
  // skipped, the audit trail records it, and the customer sits in front of a
  // code box waiting for something that was never sent. So they are named at
  // boot, in the same breath as the money.
  if (!process.env.RESEND_API_KEY || !process.env.PLATFORM_FROM_EMAIL) {
    console.log('    !  RESEND_API_KEY / PLATFORM_FROM_EMAIL not set — email codes cannot send, so nobody can finish signing up');
  }
  console.log('');
});

export { server };
