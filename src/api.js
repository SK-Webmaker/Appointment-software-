// REST API. All routes live under /api. Handlers may return a value (sent as
// JSON 200), send the response themselves, or throw httpError(status, msg).
import {
  db, getSetting, setSetting, getSettings, nextInvoiceNumber, resetDemo, clearBusinessData,
  clearDemoData, hasDemoData, SECRET_SETTINGS,
  dbFileBytes, publicUrl, publicUrlFromEnv, platformHandles, canSendEmail, emailSender,
} from './db.js';
import {
  readJson, readBody, sendJson, sendText, httpError, parseCookies, addDaysStr, nowParts, isDateStr, clampInt, toCsv,
  isValidTimeZone,
} from './util.js';
import {
  hashPassword, verifyPassword, createSession, verifySession,
  sessionCookie, clearSessionCookie, secureForRequest, COOKIE_NAME,
  recordToken, recordTokenValid,
} from './auth.js';
import { checkPassword, checkBreached, MIN_LENGTH as PASSWORD_MIN } from './password.js';
import {
  queueAppointmentMessages, cancelQueuedMessages, requeueAppointmentMessages, queueRescheduleMessage,
  queueReceiptMessage, queueDepositReceipt, queueReviewRequest, queueOwnerNotification,
  queueCancellationMessages, queueOwnerCancellation, cancelUrlFor, queueReminderNow,
  deliverMessage, processQueue, smsBalance, looksLikeEmail,
  requestOwnNumberCode, verifyOwnNumberCode, auNumber,
  queueRequestMessage, queueOwnerRequestNotification,
} from './notify.js';
import { invoiceTotals, formatAbn } from './invoice-math.js';
import {
  depositCentsFor, stripeConfigured, createDepositCheckout, verifyDepositSession,
  createPosCheckout, verifyPosSession, createStripeRefund, whenLabel,
} from './stripe.js';
import {
  payProvider, payMode, paymentInfo, amountDueCents, paymentsConfigured, paymentRequired,
  createCheckout as createPayCheckout, verifyPayment as verifyPayPayment,
} from './payments.js';
import * as invites from './invites.js';
import * as requests from './booking-requests.js';
import { redeemHandoff, loginHost, clearFailures } from './central-login.js';
import {
  requestReset, peekReset, consumeReset, forgetResets, maskEmail, FORGOT_REPLY,
  sendPasswordChangedEmail, sendEmailChangedNotice,
} from './password-reset.js';
import {
  refundCodeWait, mintRefundCode, forgetRefundCode, takeRefundCode, putBackRefundCode, emailRefundCode,
  REFUND_CODE_SAY, REFUND_CODE_GAP_MS, REFUND_CODE_TTL_MS,
} from './refund-code.js';
import { VERSION } from './version.js';
import { verifyTurnstile, turnstileSiteKey, turnstileEnabled } from './turnstile.js';
import {
  originStatus, resetOriginCounter, newOriginSecret, requestCameViaEdge, ORIGIN_HEADER, MODES,
} from './origin.js';
import { snapshot, emailBackup, backupStatus, FREQUENCIES } from './backup.js';
// Shared with the calendar and the booking page (served from public/js), so all
// three answer "is this date open, and between what times" identically.
import { hoursForDate, parseDayRules, openDatesFrom, weekdayOf } from '../public/js/hours.js';
import { buildRoster, bookableWindow, rosteredShift, NO_ROSTER } from '../public/js/roster.js';
import { checkBody, s } from './validate.js';
import * as gcal from './gcal.js';
import { hit as rateHit, clientIp, classifyRequest } from './ratelimit.js';
import { current as currentTenant, isReadOnly, isMuted, MULTI } from './tenant.js';
import { renderEmail } from './email-html.js';
import { sendEmail } from './notify.js';
import { parseXlsx } from './xlsx.js';
import { opportunities } from './opportunities.js';
import { checklist } from './checklist.js';
import {
  pushConfigured, registerDevice, forgetDevice, devicesFor, pushToOwner,
  describeDevices, forgetDeviceById, explainRefusal,
} from './push.js';
import {
  bookingRuleFor, ruleSettings, noShowsFor, DEPOSIT_WINDOW_DAYS, BLOCK_WINDOW_DAYS,
} from './booking-rules.js';
import {
  referralSettings, rewardCents, referralTokenFor, referralLinkFor, referrerFor,
  referralSummary, heardFromSummary, HEARD_OPTIONS,
} from './referrals.js';
import { growthPlan, setManualTick } from './growth-plan.js';
import { businessStats, reportEmail } from './stats.js';
import { weekPlan, buildPromo, weekNote, PROMO_GOALS, kaiWeekOn } from './marketing.js';
import { trialLock, lockedSettingIn, trialInfo, isTrial } from './trial.js';
import { contentIdeas, contentCalendar, businessFacts } from './growth-content.js';
import { ask as kaiAsk, suggestions as kaiSuggestions } from './kai.js';
import * as kaiAgent from './kai-agent.js';
import { catalogueText as kaiCatalogueText, matchPattern as kaiMatchPattern, needsConfirm as kaiNeedsConfirm, isSecretSetting } from './kai-catalogue.js';
import { Readable } from 'node:stream';
import {
  planFor as kaiPlanFor, readActions as kaiReadActions, decide as kaiDecide,
  applyPlan as kaiApply, undoChange as kaiUndo, isUndo as kaiIsUndo, lastChange as kaiLastChange,
  readCompound as kaiCompound,
} from './kai-actions.js';
import { readNav as kaiNav, closedOn as kaiClosedOn } from './kai-nav.js';
import { readBooking as kaiReadBooking } from './kai-booking.js';
import { speak as kaiSpeak, forSpeech as kaiForSpeech } from './kai-voice.js';
import { readGrowth as kaiGrowth } from './kai-growth.js';
import {
  safetySettings, patchService, requirementsFor, publicRequirements, patchStatusFor,
  safetyGateFor, recordConsent, expiringPatchTests, safetyRecord, dataUriBytes, addMonthsStr,
  PHOTO_MAX_BYTES, PHOTO_MAX_EDGE, PHOTO_MAX_PER_APPOINTMENT,
} from './safety.js';
import {
  listAutomations, getAutomation, saveAutomation, candidatesFor, runAutomation,
} from './automations.js';
import {
  recipientsFor, draftFor, messageCost, sendCampaign, CAMPAIGN_KINDS, AUDIENCES, lastSent,
  recentlyMessagedSet, setMarketingOptOut, clientByUnsubToken,
  attributionFor, perkFor, attributionSummary, bookingsFromMessage, fillTokens, bookingLinkFor, mintToken,
} from './campaigns.js';
import {
  offerFreedSlot, listWaitlist, addToWaitlist, removeFromWaitlist, waitlistStats,
  waitlistEnabled, autofillEnabled,
} from './waitlist.js';
import { appStoreUrl, appStoreVersion } from './app-store.js';
import { sendFeedback, supportEmail, FEEDBACK_MAX } from './feedback.js';
import crypto from 'node:crypto';

const APPT_STATUSES = new Set(['booked', 'confirmed', 'completed', 'cancelled', 'no_show']);
const INVOICE_STATUSES = new Set(['draft', 'sent', 'paid', 'void']);
const PAY_METHODS = new Set(['card', 'square', 'cash', 'transfer', 'other']);

/**
 * "Now" where the business actually is — the only clock the owner's day should
 * ever be measured against.
 *
 * The server's own clock is not that clock. On a hosted box it is UTC, so at
 * 10am in Melbourne the machine believes it is 11pm *yesterday*. Anything that
 * reaches for the raw server date lands on the wrong day for the entire morning:
 * the dashboard opens on yesterday's run, and a payment taken at 9am is filed
 * under yesterday's takings. The booking page has always used this zone; the
 * owner's side must too, or the two disagree about what day it is.
 */
const bizNow = () => nowParts(getSetting('business_tz', ''));
// The settings the app is sent, plus one worked out rather than stored:
// kai_week_on, whether this salon is in the rollout of Your week
// (src/marketing.js), so the menu knows whether to show it.
const appSettings = () => ({ ...getSettings(), kai_week_on: kaiWeekOn() ? '1' : '0' });
const bizToday = () => bizNow().date;

/** 'YYYY-MM-DD HH:MM:SS' in the business's zone, for stamping records. */
function bizStamp() {
  const { date, min } = bizNow();
  const p = (n) => String(n).padStart(2, '0');
  // Seconds are the same in every zone, so the server's are fine here.
  return `${date} ${p(Math.floor(min / 60))}:${p(min % 60)}:${p(new Date().getSeconds())}`;
}

// ---------------------------------------------------------------------------
// Routing table
// ---------------------------------------------------------------------------

const routes = [];
// A path parameter is a row id — digits — unless it is named `date`, in which
// case it is a calendar date. Keeping the pattern strict per name means a
// malformed URL never reaches a handler: it simply doesn't match a route.
// A named parameter is digits unless it says otherwise — ids are the common
// case. Anything else has to be declared here, or the route silently never
// matches and every request to it comes back "Not found".
const PARAM_PATTERN = {
  date: '(\\d{4}-\\d{2}-\\d{2})',
  kind: '([a-z][a-z0-9_]{0,40})',
  // A growth-plan step id: a slug, not a row id. Named `step` rather than `id`
  // precisely so it cannot widen `:id`, which is digits-only everywhere else
  // and is what stops /api/clients/../../ ever reaching a handler.
  step: '([a-z][a-z0-9-]{0,40})',
  // A calendar feed's secret (src/gcal.js): 32 hex characters, nothing else.
  token: '([a-f0-9]{32})',
};
function route(method, pattern, handler, { auth = true } = {}) {
  const names = [];
  const regex = new RegExp(
    '^' + pattern.replace(/:[a-zA-Z_]+/g, (m) => {
      const name = m.slice(1);
      names.push(name);
      return PARAM_PATTERN[name] || '(\\d+)';
    }) + '$'
  );
  routes.push({ method, regex, names, handler, auth });
}

function tooMany(res, over) {
  res.setHeader('Retry-After', String(over.retryAfterSec));
  sendJson(res, 429, {
    error: `Too many requests — please wait ${over.retryAfterSec > 90 ? Math.ceil(over.retryAfterSec / 60) + ' minutes' : over.retryAfterSec + ' seconds'} and try again`,
    retry_after: over.retryAfterSec,
  });
}

export async function handleApi(req, res, pathname, query) {
  // Rate limiting, before anything else touches the request:
  // an absolute per-IP ceiling across the whole API, plus a per-bucket policy
  // (login / booking / review / public reads each have their own limits).
  const ip = clientIp(req);
  const globalOver = rateHit('api_global', ip);
  if (globalOver) return tooMany(res, globalOver);
  const bucket = classifyRequest(req.method, pathname);
  if (bucket !== 'authed') {
    // Per salon as well as per address: a scrape of one booking page must not
    // spend another salon's allowance. The global ceiling above stays global.
    const slug = currentTenant().slug;
    const over = rateHit(bucket, slug ? `${slug}:${ip}` : ip);
    if (over) return tooMany(res, over);
  }

  for (const r of routes) {
    if (r.method !== req.method) continue;
    const m = r.regex.exec(pathname);
    if (!m) continue;
    const params = {};
    // Ids arrive as numbers because every handler treats them as one. A date
    // must stay the string it is — Number('2026-11-17') is NaN, which would
    // reach the handler as a date that fails every check.
    r.names.forEach((n, i) => { params[n] = PARAM_PATTERN[n] ? m[i + 1] : Number(m[i + 1]); });

    let user = null;
    if (r.auth) {
      const token = parseCookies(req)[COOKIE_NAME];
      const sess = verifySession(token, getSetting('session_secret'));
      if (sess) {
        const row = db.prepare('SELECT id, name, email, role, email_verified, token_version FROM users WHERE id = ?').get(sess.userId);
        // The token's version must still match the user's — a password change
        // (or "sign out everywhere") bumps it and instantly retires old cookies.
        if (row && row.token_version === sess.version) user = row;
      }
      if (!user) return sendJson(res, 401, { error: 'Not signed in' });
      // user-based limit on authenticated traffic (in addition to the IP ceiling)
      const userOver = rateHit('authed', `u${user.id}:${ip}`);
      if (userOver) return tooMany(res, userOver);
    }

    try {
      const result = await r.handler({ req, res, params, query, user });
      if (!res.writableEnded) sendJson(res, 200, result ?? { ok: true });
    } catch (err) {
      const status = err.status || 500;
      if (status === 500) console.error(err);
      if (!res.writableEnded) sendJson(res, status, { error: err.message || 'Server error', ...(err.data || {}) });
    }
    return true;
  }
  sendJson(res, 404, { error: 'Not found' });
  return true;
}

const str = (v, max = 500) => (v == null ? '' : String(v).slice(0, max).trim());

// A real uploaded image is always a base64 data URI (browsers produce these
// via readAsDataURL). Requiring `;base64,` + a base64-only tail rejects
// markup-carrying values like `data:image/png,"><img onerror=…>`.
const isImageDataUri = (s) =>
  typeof s === 'string' && /^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=\s]+$/i.test(s);

// Parse the stored gallery JSON, keeping only valid image data: URIs (max 4).
function safeGallery(raw) {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.filter(isImageDataUri).slice(0, 4);
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

route('POST', '/api/auth/login', async ({ req, res }) => {
  // (brute-force limiting for this route lives in the central rate limiter's 'login' bucket)
  const { email, password } = checkBody(await readJson(req), {
    email: s.str(200, { required: true }),
    password: s.str(200, { required: true }),
  });
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(str(email).toLowerCase());
  // Always run a hash comparison — even when the email is unknown — so response
  // timing can't be used to discover which emails have accounts.
  const ok = user
    ? verifyPassword(String(password || ''), user.salt, user.pass_hash)
    : verifyPassword(String(password || ''), 'decoy-salt', '00');
  if (!user || !ok) {
    throw httpError(401, 'Invalid email or password');
  }
  const token = createSession(user.id, getSetting('session_secret'), user.token_version || 0);
  res.setHeader('Set-Cookie', sessionCookie(token, secureForRequest(req)));
  return { user: { id: user.id, name: user.name, email: user.email, role: user.role, email_verified: user.email_verified } };
}, { auth: false });

// ── Arriving from login.kairobookings.com ──────────────────────────────────
//
// The front door checked the password against this salon's own records and
// sent the browser here with a single-use pass. This trades it for exactly the
// session this salon's own login page would have given — same cookie, same
// token_version, same thirty days — and then gets the pass out of the address
// bar by redirecting straight on.
//
// A pass that is unknown, used, or expired sends them back to the front door
// with a plain message, never a JSON error on a blank page: this is a
// top-level navigation, and whatever it answers is what the owner sees.
const SEEN_COOKIE = 'kairo_seen';
route('GET', '/api/auth/handoff', async ({ req, res, query }) => {
  const secure = secureForRequest(req);
  const back = (why) => {
    res.writeHead(302, {
      Location: `${secure ? 'https' : 'http'}://${loginHost()}/?${why}=1`,
      'Cache-Control': 'no-store',
    });
    res.end();
  };
  const got = redeemHandoff(str(query.get('t'), 100));
  if (!got) return back('expired');
  const { user } = got;

  const secret = getSetting('session_secret');
  const token = createSession(user.id, secret, user.token_version || 0);

  // Has this browser signed in as this person before? The mark is a keyed
  // hash of the user id, so it is the same in every browser they have used and
  // meaningless to anybody else. A browser without it is new, and a new
  // browser is the one moment worth telling the owner about.
  const seenMark = recordToken('seen', user.id, secret);
  const knownBrowser = parseCookies(req)[SEEN_COOKIE] === seenMark;
  const cookies = [sessionCookie(token, secure)];
  if (!knownBrowser) {
    cookies.push(`${SEEN_COOKIE}=${seenMark}; Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}; Max-Age=${400 * 86400}`);
    pushNewSignIn(user.id, got).catch(() => {});
  }
  res.writeHead(302, {
    Location: '/',
    'Set-Cookie': cookies,
    'Cache-Control': 'no-store',
    // The pass is spent, but it is still in this URL. No page it leads to has
    // any business being told what it was.
    'Referrer-Policy': 'no-referrer',
  });
  res.end();
  return undefined;
}, { auth: false });

/**
 * "New sign-in to Kairo from a web browser."
 *
 * The "basic verification" this front door offers without needing the owner's
 * email: every time an account is opened from a browser that has never signed
 * into it before, the owner's phone is told. If it was them, they swipe it
 * away. If it was not, Account → Sign out everywhere ends it.
 *
 * Deliberately not optional and not behind a setting. The other phone
 * notifications are about the business; this one is about the account.
 */
async function pushNewSignIn(userId, got) {
  if (!pushConfigured()) return { sent: 0, skipped: 'not configured' };
  const ua = String(got.userAgent || '');
  const where = /iPhone|iPad/.test(ua) ? 'an iPhone or iPad'
    : /Android/.test(ua) ? 'an Android phone'
      : /Macintosh/.test(ua) ? 'a Mac'
        : /Windows/.test(ua) ? 'a Windows computer' : 'a web browser';
  return pushToOwner({
    title: 'New sign-in',
    body: `Your Kairo account was just opened from ${where}. Not you? Open Account and choose Sign out everywhere.`,
    threadId: 'security',
    collapseId: `signin-${Date.now()}`,
    data: { kind: 'sign_in' },
  }, { userId });
}

route('POST', '/api/auth/logout', async ({ req, res }) => {
  res.setHeader('Set-Cookie', clearSessionCookie(secureForRequest(req)));
  return { ok: true };
}, { auth: false });

/**
 * Sign out of every device at once.
 *
 * Bumping token_version retires every session ever issued to this user,
 * including the one asking. That is what makes it worth having separately from
 * the ordinary sign-out: a phone left in a taxi, a shared iPad at the counter,
 * a stylist who has left. Nothing else can reach those sessions.
 */
route('POST', '/api/auth/logout-everywhere', async ({ req, res, user }) => {
  db.prepare('UPDATE users SET token_version = token_version + 1 WHERE id = ?').run(user.id);
  db.prepare('DELETE FROM devices WHERE user_id = ?').run(user.id);
  res.setHeader('Set-Cookie', clearSessionCookie(secureForRequest(req)));
  return { ok: true };
});

route('GET', '/api/auth/me', async ({ user }) => {
  const { token_version, ...safeUser } = user; // don't expose the session epoch
  // Whether this workspace is still showing somebody else's fake salon, so the
  // clients list can say so rather than leaving an owner to work out which of
  // these people are real.
  return {
    user: safeUser, settings: appSettings(), version: VERSION, has_demo_data: hasDemoData(),
    // Whether Settings may offer "Reset to demo data" at all. Same test the
    // route applies; the button follows it so nobody is shown a control that
    // will only say no.
    demo_reset_allowed: !safeUser.email_verified && (!MULTI || currentTenant().slug === 'demo'),
  };
});

route('GET', '/api/version', async () => ({ version: VERSION }), { auth: false });

// ---------------------------------------------------------------------------
// Account — the owner's own profile, what they're paying, and what they're
// using. Separate from Settings, which configures the business: this page
// answers "who am I, what am I on, and what am I getting for it".
// ---------------------------------------------------------------------------

/**
 * The free trial, for the banner on every screen: days left, when it pauses
 * and is deleted, where to choose a plan, and what is locked until then.
 * { trial: false } for every salon that has paid.
 */
route('GET', '/api/trial', async () => trialInfo());

route('GET', '/api/account', async ({ user }) => {
  const row = db.prepare('SELECT id, name, email, role, created_at, email_verified FROM users WHERE id = ?').get(user.id);
  const one = (sql, ...args) => db.prepare(sql).get(...args)?.n ?? 0;
  const monthStart = `${new Date().toISOString().slice(0, 7)}-01`;
  const since30 = addDaysStr(bizToday(), -30);

  return {
    user: {
      ...row,
      email_verified: Boolean(row.email_verified),
      // Flagged so the Account page can nag about it in the one place the
      // owner goes to look at their account.
      default_password: getSetting('default_password_active') === '1',
      // Signed in with a password the operator generated and emailed them.
      handover_password: getSetting('handover_password_active') === '1',
      // Whether a verification email can actually leave — by the salon's own
      // sender or the platform's shared one. Every salon on the shard can.
      can_email: canSendEmail(),
    },
    business: {
      name: getSetting('business_name', ''),
      email: getSetting('business_email', ''),
      phone: getSetting('business_phone', ''),
      address: getSetting('business_address', ''),
    },
    plan: {
      name: getSetting('plan_name', 'Kairo'),
      status: getSetting('plan_status', 'active'),
      price_cents: Number(getSetting('plan_price_cents', '0')) || 0,
      interval: getSetting('plan_interval', 'month'),
      started_at: getSetting('plan_started_at', ''),
      renews_at: getSetting('plan_renews_at', ''),
      contact: getSetting('billing_contact', ''),
      note: getSetting('billing_note', ''),
      currency: getSetting('currency', '$'),
    },
    // What they're actually getting out of it. Also the honest basis for any
    // future metered pricing — no counter is invented that isn't already real.
    usage: {
      clients: one('SELECT COUNT(*) AS n FROM clients'),
      team: one('SELECT COUNT(*) AS n FROM staff WHERE active = 1'),
      services: one('SELECT COUNT(*) AS n FROM services WHERE active = 1'),
      products: one('SELECT COUNT(*) AS n FROM products WHERE active = 1'),
      appointments_30d: one("SELECT COUNT(*) AS n FROM appointments WHERE date >= ? AND status != 'cancelled'", since30),
      online_bookings_30d: one("SELECT COUNT(*) AS n FROM appointments WHERE date >= ? AND source = 'online' AND status != 'cancelled'", since30),
      // Booked from today on: what the refund warning counts, because those
      // clients stop getting reminders the moment the salon is switched off.
      upcoming: one("SELECT COUNT(*) AS n FROM appointments WHERE date >= ? AND status IN ('booked','confirmed')", bizToday()),
      messages_this_month: one('SELECT COUNT(*) AS n FROM messages WHERE substr(created_at, 1, 10) >= ?', monthStart),
      invoices_this_month: one('SELECT COUNT(*) AS n FROM invoices WHERE issue_date >= ?', monthStart),
      collected_cents_this_month: db.prepare(
        'SELECT COALESCE(SUM(amount_cents), 0) AS n FROM payments WHERE substr(paid_at, 1, 10) >= ?'
      ).get(monthStart).n,
    },
    instance: {
      version: VERSION,
      booking_url: publicUrl() ? `${publicUrl()}/book` : '/book',
      online_booking: getSetting('booking_enabled', '1') === '1',
      email_ready: canSendEmail(),
      sms_ready: getSetting('sms_notifications_enabled', '1') === '1',
      db_bytes: dbFileBytes(),
    },
  };
});

route('PUT', '/api/account/profile', async ({ req, user }) => {
  const b = checkBody(await readJson(req), {
    name: s.str(100, { required: true }),
    email: s.str(200, { required: true }),
    current_password: s.str(200),
  });
  const name = str(b.name, 100).trim();
  const email = str(b.email, 200).trim().toLowerCase();
  if (!name) throw httpError(400, 'Your name is required');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw httpError(400, 'Enter a valid email address');
  const clash = db.prepare('SELECT id FROM users WHERE lower(email) = ? AND id != ?').get(email, user.id);
  if (clash) throw httpError(409, 'Another account already uses that email');

  const row = db.prepare('SELECT name, email, email_verified, salt, pass_hash FROM users WHERE id = ?').get(user.id);
  const changed = row.email.toLowerCase() !== email;
  // The sign-in email is where a password reset goes, so changing it is as
  // good as changing the password — and it asks for the same proof. Without
  // this, anyone holding an unlocked phone for a minute could point the
  // account at their own inbox and reset their way in at leisure.
  if (changed && !verifyPassword(String(b.current_password || ''), row.salt, row.pass_hash)) {
    throw httpError(400, b.current_password ? 'Current password is incorrect' : 'Enter your current password to change your email');
  }
  // A new address hasn't been proven yet, so verification starts over and the
  // old token is burned — otherwise changing the email would inherit a tick
  // that was earned by a different inbox.
  if (changed) {
    db.prepare("UPDATE users SET name = ?, email = ?, email_verified = 0, verify_token = '', verify_sent_at = '' WHERE id = ?")
      .run(name, email, user.id);
    // A reset link already sitting in the OLD inbox must not outlive the move.
    forgetResets(user.id);
    // And the old address hears about it — it is the one that needs to, if
    // this was not the owner. Not awaited: the owner is waiting on the save.
    if (canSendEmail()) {
      sendEmailChangedNotice(row.email, { name, email })
        .then((r) => { if (!r.ok) console.error('email change notice not sent —', String(r.detail || '').slice(0, 160)); })
        .catch(() => {});
    }
  } else {
    db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name, user.id);
  }
  const after = db.prepare('SELECT id, name, email, role, created_at, email_verified FROM users WHERE id = ?').get(user.id);
  return { ...after, email_verified: Boolean(after.email_verified), email_changed: changed };
});

route('PUT', '/api/auth/password', async ({ req, res, user }) => {
  const { current, next } = checkBody(await readJson(req), {
    current: s.str(200, { required: true }),
    next: s.str(200, { required: true }),
  });
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  if (!verifyPassword(String(current || ''), row.salt, row.pass_hash)) {
    throw httpError(400, 'Current password is incorrect');
  }
  // Rules first (instant, offline), then the breach check (network, fails open).
  const problem = checkPassword(next, [row.email, row.name, getSetting('business_name', '')]);
  if (problem) throw httpError(400, problem);
  const breached = await checkBreached(String(next));
  if (breached) throw httpError(400, breached);
  const { salt, hash } = hashPassword(String(next));
  // Bump token_version → every existing session (including any a thief holds)
  // is retired. Then hand THIS browser a fresh cookie so the owner stays in.
  const newVersion = (row.token_version || 0) + 1;
  db.prepare('UPDATE users SET pass_hash = ?, salt = ?, token_version = ? WHERE id = ?').run(hash, salt, newVersion, user.id);
  forgetResets(user.id);
  if (getSetting('default_password_active') === '1') setSetting('default_password_active', '0');
  // Whatever they were handed at setup is now gone, whichever kind it was.
  if (getSetting('handover_password_active') === '1') setSetting('handover_password_active', '0');
  res.setHeader('Set-Cookie', sessionCookie(createSession(user.id, getSetting('session_secret'), newVersion), secureForRequest(req)));
  return { ok: true };
});

// ---------------------------------------------------------------------------
// Owner email verification. A random single-use token is emailed to the
// account address; visiting the link marks the account verified. Tokens
// expire after 48 hours and are replaced on every re-send.
// ---------------------------------------------------------------------------

route('POST', '/api/auth/send-verification', async ({ req, user }) => {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  if (row.email_verified) return { ok: true, already_verified: true };
  const token = crypto.randomBytes(24).toString('hex');
  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
  db.prepare('UPDATE users SET verify_token = ?, verify_sent_at = ? WHERE id = ?').run(token, now, user.id);

  // Build the link from the live request host — always correct, even before
  // public_url has been configured.
  const proto = req.headers['x-forwarded-proto'] || 'http';
  const origin = publicUrl() || `${proto}://${req.headers.host}`;
  const url = `${origin}/api/auth/verify-email?token=${token}`;

  const html = renderEmail({
    heading: 'Verify your email address',
    greeting: `Hi ${row.name},`,
    paragraphs: [
      `Confirm that ${row.email} is yours to finish securing your ${getSetting('business_name', 'Kairo')} account.`,
      'This link works once and expires in 48 hours.',
    ],
    cta: { label: 'Verify my email', url },
    footNote: "If you didn't request this, you can safely ignore it.",
  });
  const result = await sendEmail(row.email, 'Verify your email — Kairo', `Verify your email by opening this link (valid 48h):\n${url}`, html);
  if (!result.ok) {
    throw httpError(result.skipped ? 400 : 502,
      result.skipped ? 'Set up email first (Settings → Messages → Notifications) so the verification email can be sent' : `Could not send: ${result.detail}`);
  }
  return { ok: true, sent_to: row.email };
});

route('GET', '/api/auth/verify-email', async ({ res, query }) => {
  const token = str(query.get('token'), 64);
  const page = (title, msg, good) => sendText(res, good ? 200 : 400, `<!doctype html>
<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>
<body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#0b1220;font-family:system-ui,sans-serif;color:#e8edf6">
<div style="text-align:center;max-width:420px;padding:24px">
  <div style="width:56px;height:56px;margin:0 auto 14px;border-radius:50%;display:grid;place-items:center;background:${good ? 'rgba(52,211,153,.14);color:#34d399' : 'rgba(251,191,36,.14);color:#fbbf24'}">${good
    ? '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>'
    : '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 8v5M12 16.5v.5"/><circle cx="12" cy="12" r="9.5"/></svg>'}</div>
  <h1 style="font-size:21px;margin:0 0 8px">${title}</h1>
  <p style="color:#9aa7bd;line-height:1.6;margin:0 0 22px">${msg}</p>
  <a href="/" style="color:#38bdf8;font-weight:600;text-decoration:none">Go to your workspace →</a>
</div></body></html>`, 'text/html; charset=utf-8');

  if (!token) return page('Link not valid', 'This verification link is missing its code. Request a fresh one from Account in your workspace.', false);
  const row = db.prepare('SELECT * FROM users WHERE verify_token = ?').get(token);
  if (!row) return page('Link not valid', 'This verification link was already used or has been replaced. Request a fresh one from Account in your workspace.', false);
  const sentAt = new Date(`${row.verify_sent_at.replace(' ', 'T')}:00Z`).getTime();
  if (!sentAt || Date.now() - sentAt > 48 * 60 * 60 * 1000) {
    return page('Link expired', 'Verification links are valid for 48 hours. Request a fresh one from Account in your workspace.', false);
  }
  db.prepare("UPDATE users SET email_verified = 1, verify_token = '' WHERE id = ?").run(row.id);
  return page('Email verified', `${row.email} is now confirmed. If you ever forget your password, you can reset it yourself from the sign-in page.`, true);
}, { auth: false });

// ---------------------------------------------------------------------------
// Forgot password. The design, and why a link only ever goes to a confirmed
// address, is at the top of src/password-reset.js.
// ---------------------------------------------------------------------------

/** This salon's own address, for links in an email. The request's, if nothing is pinned. */
function originFor(req) {
  const proto = secureForRequest(req) ? 'https' : 'http';
  return publicUrl() || `${proto}://${req.headers.host}`;
}

route('POST', '/api/auth/forgot', async ({ req }) => {
  const b = checkBody(await readJson(req), { email: s.str(200) });
  const email = str(b.email, 200).trim().toLowerCase();
  if (!email) throw httpError(400, 'Enter the email you sign in with.');
  // Not awaited. Looking the account up is instant but sending an email is
  // not, and a reply that came back slower whenever the account existed would
  // answer the question this page refuses to answer.
  requestReset(email, { origin: originFor(req), ip: clientIp(req) })
    .catch((err) => console.error('password reset failed —', String(err?.message || err).slice(0, 160)));
  return { ok: true, message: FORGOT_REPLY };
}, { auth: false });

/** Is this link still good? Lets the page say so before anybody types a password. Does not use it up. */
route('POST', '/api/auth/reset/check', async ({ req }) => {
  const b = checkBody(await readJson(req), { token: s.str(100) });
  const user = peekReset(b.token);
  if (!user) throw httpError(410, 'This reset link has expired or has already been used. Ask for a new one from the sign-in page.');
  return { ok: true, email: maskEmail(user.email), business: getSetting('business_name', '') };
}, { auth: false });

route('POST', '/api/auth/reset', async ({ req, res }) => {
  const b = checkBody(await readJson(req), { token: s.str(100), password: s.str(200) });
  const expired = 'This reset link has expired or has already been used. Ask for a new one from the sign-in page.';
  const who = peekReset(b.token);
  if (!who) throw httpError(410, expired);
  // The password is judged BEFORE the link is used up, so a password that is
  // too short or already breached costs the owner a retry, not a new email.
  const next = String(b.password || '');
  const problem = checkPassword(next, [who.email, who.name, getSetting('business_name', '')]);
  if (problem) throw httpError(400, problem);
  const breached = await checkBreached(next);
  if (breached) throw httpError(400, breached);

  const user = consumeReset(b.token);
  if (!user) throw httpError(410, expired);
  const { salt, hash } = hashPassword(next);
  // Every session this account had is retired, exactly as changing the
  // password from Account does. Whoever might have been in, is not any more.
  const newVersion = (user.token_version || 0) + 1;
  db.prepare('UPDATE users SET pass_hash = ?, salt = ?, token_version = ? WHERE id = ?').run(hash, salt, newVersion, user.id);
  if (getSetting('default_password_active') === '1') setSetting('default_password_active', '0');
  if (getSetting('handover_password_active') === '1') setSetting('handover_password_active', '0');
  // They have proved the inbox and chosen a password — the front door's lock
  // on this email, if they tripped it trying to remember, no longer applies.
  clearFailures(String(user.email).toLowerCase());

  // And they are signed in, here, on the browser that proved it.
  res.setHeader('Set-Cookie', sessionCookie(createSession(user.id, getSetting('session_secret'), newVersion), secureForRequest(req)));

  // Told twice, because if this was not them they need to hear it wherever
  // they will see it first. Neither holds up the reply.
  sendPasswordChangedEmail(user)
    .then((r) => { if (!r.ok) console.error('password changed notice not sent —', String(r.detail || '').slice(0, 160)); })
    .catch(() => {});
  if (pushConfigured()) {
    pushToOwner({
      title: 'Password changed',
      body: 'Your Kairo password was just reset from an email link, and every other device was signed out. Not you? Contact Kairo support now.',
      threadId: 'security',
      collapseId: `pwreset-${Date.now()}`,
      data: { kind: 'password_reset' },
    }, { userId: user.id }).catch(() => {});
  }
  console.log(`password reset: completed for ${maskEmail(user.email)}`);
  return { ok: true };
}, { auth: false });

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

// Exported so the platform's control API applies settings through exactly the
// same allow-list and validation as the owner's own Settings screen. One gate,
// not two that can drift apart.
export const EDITABLE_SETTINGS = new Set([
  'business_name', 'business_email', 'business_phone', 'business_address',
  'currency', 'tax_rate', 'prices_include_tax', 'open_min', 'close_min', 'slot_interval',
  'business_tz', 'booking_lead_min', 'cal_start_min', 'cal_end_min', 'rebook_weeks_default',
  'booking_horizon_days', 'cancel_window_hours', 'client_cancel_enabled',
  'plan_name', 'plan_status', 'plan_price_cents', 'plan_interval', 'trial_ends_at', 'trial_deletes_at',
  'plan_started_at', 'plan_renews_at', 'billing_contact', 'billing_note',
  'booking_enabled', 'invoice_prefix', 'invoice_due_days', 'invoice_footer', 'business_abn',
  'open_days', 'day_rules', 'brand_scheme',
  'confirm_enabled', 'confirm_note', 'reminders_enabled', 'reminder_hours', 'notif_from_email',
  'owner_notify_enabled',
  'receipts_enabled', 'review_requests_enabled', 'review_delay_hours', 'google_review_url',
  'chan_confirmation', 'chan_reminder', 'chan_receipt', 'chan_review_request',
  'notif_reply_to', 'clicksend_starter_from', 'clicksend_starter_dismissed',
  'marketing_cooldown_days', 'sms_cost_cents', 'gap_offer_cap',
  'noshow_deposit_after', 'noshow_block_after', 'deposit_over_cents',
  'confirm_requests_enabled',
  'referral_reward_type', 'referral_reward_value',
  'referral_friend_type', 'referral_friend_value',
  'ask_heard_from', 'review_chase_enabled',
  'waitlist_enabled', 'waitlist_autofill', 'waitlist_channel', 'waitlist_max_offers',
  'sms_notifications_enabled', 'public_url',
  'backup_email_enabled', 'backup_frequency', 'backup_email_to',
  // origin_lock_mode and cf_origin_secret are deliberately absent: they can
  // lock the owner out of this very screen, so they move only through the
  // guarded /api/edge routes below.
  'turnstile_enabled', 'turnstile_site_key', 'turnstile_secret_key',
  'resend_api_key',
  'sms_provider',
  'clicksend_username', 'clicksend_api_key', 'clicksend_from',
  'telnyx_api_key', 'telnyx_from', 'telnyx_profile_id',
  'twilio_sid', 'twilio_token', 'twilio_from',
  'stripe_secret_key', 'currency_code', 'deposit_type', 'deposit_value',
  'pay_provider', 'pay_mode', 'square_access_token', 'square_location_id',
  'page_show_about', 'page_show_contact', 'page_show_location', 'page_show_hours',
  'page_show_reviews', 'page_show_map', 'page_about_text', 'page_terms', 'page_terms_required',
  'pos_card_method', 'pos_payment_link',
  'checklist_link_shared', 'checklist_app_installed', 'acma_registered',
  'brand_accent', 'brand_theme', 'brand_font', 'brand_logo', 'brand_cover',
  'brand_gallery', 'brand_tagline',
  'patch_service_id', 'patch_lead_hours', 'patch_valid_months',
  // Consultation-first booking — see docs/09-consultation-first.md
  'consult_mode', 'consult_channel', 'consult_handle', 'consult_note',
  'invite_expiry_hours', 'invite_pay', 'invite_confirm',
  // They pick a time, you approve — see docs/15-approve-bookings.md
  'approve_bookings', 'request_expiry_hours',
  // What the owner's phone is allowed to interrupt them for.
  'push_new_booking', 'push_cancellation', 'push_payment_check',
  'push_daily_summary', 'push_summary_hour', 'push_enquiry',
  'push_payment_received', 'push_review',
  'enquiries_enabled', 'enquiries_note',
  // The salon's own no to Kai, over every user's yes (see kaiOn).
  'kai_enabled',
  // Kai's week (src/marketing.js): the most it may suggest taking off, the
  // Monday notification, and last month's numbers by email on the 1st.
  'kai_discount_cap', 'kai_weekly_push', 'monthly_report_enabled',
]);

// data: URIs are large; give image fields room, everything else a tight cap
const IMAGE_SETTINGS = new Set(['brand_logo', 'brand_cover']);
const TERMS_MAX = 12_000;
const settingCap = (k) => (k === 'brand_gallery' ? 3_500_000 : IMAGE_SETTINGS.has(k) ? 900_000 : k === 'page_terms' ? TERMS_MAX : 2000);

// Apply a settings object with the same validation everywhere (PUT + wizard):
// secrets are write-only, images must be genuine data URIs, others are capped.
export function applySettings(body) {
  for (const [k, v] of Object.entries(body)) {
    if (!EDITABLE_SETTINGS.has(k)) continue;
    // The site address is pinned by the environment on the platform. The field
    // is shown disabled, and a disabled input submits as empty — so without
    // this, saving the form would quietly wipe the stored fallback and only
    // reveal it the day the variable is removed.
    if (k === 'public_url' && publicUrlFromEnv()) continue;
    // A From address Resend will reject is worth refusing at the point it is
    // typed. Saved silently, it looks fine in Settings and only surfaces when a
    // real customer's confirmation fails — with a raw 422 that names no field.
    if (k === 'notif_from_email') {
      const val = str(v, 320).trim();
      if (val !== '' && !looksLikeEmail(val)) {
        throw httpError(400, `"${val}" is not a valid email address. Use the full address on the domain you verified in Resend, e.g. hello@yourbusiness.kairobookings.com`);
      }
      setSetting(k, val);
      continue;
    }
    // Kept as the owner typed it, but tidied: an ABN pasted as "12345678901"
    // prints on a receipt the way the ATO writes it.
    if (k === 'business_abn') {
      setSetting(k, formatAbn(str(v, 30)));
      continue;
    }
    // A frequency this build does not know is refused rather than stored. Left
    // unchecked it does not fail — it silently becomes weekly, because
    // backupDue falls back when the key is missing. That is how Kai came to
    // promise an owner monthly backups while the salon kept doing weekly ones.
    if (k === 'backup_frequency') {
      const val = str(v, 40).trim().toLowerCase();
      if (!Object.hasOwn(FREQUENCIES, val)) {
        throw httpError(400, `"${val}" is not a backup frequency. Use one of: ${Object.keys(FREQUENCIES).join(', ')}`);
      }
      setSetting(k, val);
      // Two controls, one meaning. The Settings screen has a tick-box AND a
      // "Never" option, so without this an owner who chooses Never reopens the
      // page to find "Email me a backup automatically" still ticked — two
      // controls flatly contradicting each other about whether backups happen.
      // Choosing Never switches it off; switching it back on while the stored
      // frequency is Never has to pick something, and weekly is the default the
      // rest of Kairo already assumes.
      if (val === 'off') setSetting('backup_email_enabled', '0');
      continue;
    }
    // Switching backups on while the frequency says Never would tick the box
    // and still send nothing. The owner asked for backups; give them the
    // default schedule rather than a switch that does nothing.
    if (k === 'backup_email_enabled') {
      const on = str(v, 10) === '1' || v === true;
      setSetting(k, on ? '1' : '0');
      if (on && getSetting('backup_frequency', 'weekly') === 'off' && !Object.hasOwn(body, 'backup_frequency')) {
        setSetting('backup_frequency', 'weekly');
      }
      continue;
    }
    // Secrets are write-only: an empty value means "leave what's stored".
    // A real new value replaces it; the sentinel '__clear__' wipes it.
    if (SECRET_SETTINGS.has(k)) {
      const val = str(v, 4000);
      if (val === '') continue;
      setSetting(k, val === '__clear__' ? '' : val);
      continue;
    }
    // Logo/cover are rendered on the public page — accept only real base64
    // image data URIs (or empty to clear); reject anything that could carry markup.
    if (IMAGE_SETTINGS.has(k)) {
      const val = str(v, settingCap(k));
      if (val !== '' && !isImageDataUri(val)) continue;
      setSetting(k, val);
      continue;
    }
    // Per-day availability rules: re-serialise from the validated shape so only
    // well-formed rules are ever stored, and snap each repeating day's start
    // date onto its own weekday (an anchor on the wrong day would put the
    // whole alternating pattern out of phase).
    if (k === 'day_rules') {
      if (typeof v === 'string' && v.length > settingCap(k)) continue;
      const rules = parseDayRules(v);
      for (const [dow, rule] of Object.entries(rules)) {
        if (rule.anchor) rule.anchor = snapToWeekday(rule.anchor, Number(dow));
      }
      setSetting(k, JSON.stringify(rules));
      continue;
    }
    // A time zone the server can't resolve is worse than none at all: it is
    // stored, looks configured, and silently falls back to the server's own
    // clock — which on a hosted box is UTC. A salon then gets told its 9am
    // client is still "next up" at lunchtime, and its booking page offers
    // times that have already passed. Refuse the typo instead.
    if (k === 'business_tz') {
      const tz = str(v, 100).trim();
      if (tz && !isValidTimeZone(tz)) {
        throw httpError(400, `"${tz}" isn't a time zone Kairo recognises. Use a name like Australia/Melbourne.`);
      }
      setSetting(k, tz);
      continue;
    }
    setSetting(k, str(v, settingCap(k)));
  }
}

/** Move a date forward to the next occurrence of `dow` (0=Sun), if it isn't one. */
function snapToWeekday(dateStr, dow) {
  const shift = ((dow - weekdayOf(dateStr)) % 7 + 7) % 7;
  if (!shift) return dateStr;
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + shift);
  return d.toISOString().slice(0, 10);
}

// Shared field schemas (validate.js): type checks, length limits, and
// rejection of unexpected fields on every write endpoint.
const CLIENT_SCHEMA = {
  first_name: s.str(100, { required: true }), last_name: s.str(100),
  email: s.str(200), phone: s.str(50), notes: s.str(2000),
  birthday: s.str(5),
};
const SERVICE_SCHEMA = {
  name: s.str(200, { required: true }), category: s.str(100),
  duration_min: s.num({ min: 1, max: 1440 }), price: s.num({ min: 0, max: 1_000_000 }),
  price_cents: s.num({ min: 0, max: 100_000_000 }),
  price_type: s.oneOf(['fixed', 'from', 'free']), description: s.str(1000), active: s.bool(),
  // A data: URI to set the service's photo, or '' to remove it. Omitted means
  // leave it as it is.
  photo: s.str(3_000_000),
};
const INVOICE_ITEM_SCHEMA = {
  id: s.num(), invoice_id: s.num(),
  description: s.str(300), qty: s.num({ min: 0, max: 10000 }), unit_cents: s.num({ min: 0, max: 100_000_000 }),
};
const INVOICE_SCHEMA = {
  client_id: s.num(), appointment_id: s.num(),
  issue_date: s.str(10), due_date: s.str(10),
  status: s.oneOf(['draft', 'sent', 'paid', 'void']),
  tax_rate: s.num({ min: 0, max: 100 }), discount_cents: s.num({ min: 0, max: 100_000_000 }),
  notes: s.str(2000), items: s.arr(s.obj(INVOICE_ITEM_SCHEMA), 100),
};
const APPT_SCHEMA = {
  client_id: s.num(),
  new_client: s.obj({ first_name: s.str(100), last_name: s.str(100), email: s.str(200), phone: s.str(50) }),
  service_id: s.num(), service_ids: s.arr(s.num(), 20), staff_id: s.num({ required: true }),
  date: s.str(10, { required: true }), start_min: s.num({ min: 0, max: 1439, required: true }),
  end_min: s.num({ min: 0, max: 1440 }),
  status: s.oneOf(['booked', 'confirmed', 'completed', 'cancelled', 'no_show']),
  notes: s.str(2000), force: s.bool(),
  // Whether the client hears about this save, and by what. Read when a booking
  // is made, when its time moves, and when a save cancels it. Absent means yes,
  // so an older caller can't accidentally go silent; an absent channel means
  // whatever Settings → Messages → Notifications says.
  notify_client: s.bool(),
  notify_channel: s.oneOf(['email', 'sms', 'both']),
  // A message from the owner, added to this booking's confirmation only.
  client_message: s.str(600),
};

/** The owner's per-appointment channel pick, or '' for the standing setting. */
const chosenChannel = (b) => (['email', 'sms', 'both'].includes(b.notify_channel) ? b.notify_channel : '');

route('GET', '/api/settings', async () => appSettings());

route('PUT', '/api/settings', async ({ req }) => {
  const body = await readJson(req);
  for (const k of Object.keys(body)) {
    if (!EDITABLE_SETTINGS.has(k)) throw httpError(400, `Unexpected field: ${k}`);
  }
  // The plan is the platform's to say, through its signed control API (which
  // applies settings directly, not through this route). An owner who could set
  // it here could end their own trial by typing "active".
  for (const k of ['plan_status', 'trial_ends_at', 'trial_deletes_at']) {
    if (k in body) throw httpError(400, `Unexpected field: ${k}`);
  }
  const locked = lockedSettingIn(body);
  if (locked) trialLock(locked);
  applySettings(body);
  return appSettings();
});

route('POST', '/api/settings/reset-demo', async ({ user }) => {
  // A verified business is a real, live business — never let the demo reset
  // wipe their clients/appointments/invoices (the button is hidden in the UI
  // too, this guards a crafted request).
  if (user?.email_verified) throw httpError(403, 'Demo reset is disabled once your email is verified — this protects your live data.');
  // On the shard, every salon but the demo one is a real business. Whether its
  // owner has confirmed their email says nothing about whether it has real
  // clients in it — Hair By Sha did, long before anybody verified anything —
  // so an unconfirmed address must not be the only thing between a mis-tap and
  // an empty diary.
  if (MULTI && currentTenant().slug !== 'demo') throw httpError(403, 'Demo reset is only available on the demo workspace — this protects your live data.');
  resetDemo();
  return { ok: true };
});

// ---------------------------------------------------------------------------
// Guided setup wizard (owner-facing, first login)
// ---------------------------------------------------------------------------

/**
 * "Skip for now".
 *
 * Skipping the wizard used to mean keeping the demo salon — a real owner
 * pressed one button and was left running a business called Luxe Hair Studio
 * with fourteen invented clients, a year of revenue that never happened, and
 * phone numbers that would be texted the moment they switched an automation on.
 *
 * Skipping now means starting empty, which is what the word means. Only the
 * SAMPLES go: an owner who added a real client while looking around keeps it.
 */
route('POST', '/api/setup/skip', async ({ req }) => {
  const b = checkBody(await readJson(req).catch(() => ({})), { keep_samples: s.bool() });
  // Clearing is the default, because a real business starting on somebody
  // else's fake salon is the worse mistake by a distance. Keeping is a
  // deliberate answer to a question the welcome screen asks out loud.
  if (!b.keep_samples) clearDemoData();
  setSetting('setup_complete', '1');
  return { ok: true, demo_cleared: !b.keep_samples };
});

/**
 * Remove the samples, later.
 *
 * The banner on the clients list points here. Separate from setup so an owner
 * who skipped, explored for a week and then got serious has the same one press
 * available — and so the destructive thing is a route of its own rather than a
 * side effect of something that sounds harmless.
 */
route('POST', '/api/demo/clear', async () => {
  clearDemoData();
  return { ok: true, has_demo_data: hasDemoData() };
});

route('POST', '/api/setup/apply', async ({ req }) => {
  const b = await readJson(req);
  checkBody(b, {
    fresh: s.bool(),
    settings: { type: 'raw' },                      // validated against EDITABLE_SETTINGS below
    team: s.arr(s.obj({ name: s.str(100), title: s.str(100) }), 30),
    services: s.arr(s.obj({
      name: s.str(200), category: s.str(100), duration_min: s.num({ min: 1, max: 1440 }),
      price: s.num({ min: 0, max: 1_000_000 }), price_type: s.oneOf(['fixed', 'from', 'free']),
    }), 200),
  });
  if (b.settings) {
    for (const k of Object.keys(b.settings)) {
      if (!EDITABLE_SETTINGS.has(k)) throw httpError(400, `Unexpected field: settings.${k}`);
    }
  }
  if (b.fresh) clearBusinessData();

  // Ensure a location exists (staff attach to it; booking page uses it).
  let locId = db.prepare('SELECT id FROM locations WHERE active = 1 ORDER BY id LIMIT 1').get()?.id;
  if (!locId) {
    locId = Number(db.prepare('INSERT INTO locations (name, address, phone) VALUES (?, ?, ?)').run(
      str(b.settings?.business_name, 150) || 'Main location',
      str(b.settings?.business_address, 300),
      str(b.settings?.business_phone, 50)
    ).lastInsertRowid);
  }

  const palette = ['#3987e5', '#199e70', '#9085e9', '#e5a039', '#d55181', '#2dd4bf'];
  (Array.isArray(b.team) ? b.team : []).slice(0, 30).forEach((m, i) => {
    if (!str(m.name)) return;
    db.prepare('INSERT INTO staff (name, title, color, location_id) VALUES (?, ?, ?, ?)')
      .run(str(m.name, 100), str(m.title, 100), palette[i % palette.length], locId);
  });

  let servicesAdded = 0;
  for (const svc of (Array.isArray(b.services) ? b.services : []).slice(0, 200)) {
    try {
      db.prepare('INSERT INTO services (name, category, duration_min, price_cents, price_type, description) VALUES (?, ?, ?, ?, ?, ?)')
        .run(...serviceBody(svc));
      servicesAdded++;
    } catch { /* skip malformed rows */ }
  }

  if (b.settings) applySettings(b.settings);
  // The welcome screen asks outright what to do with the samples, and `fresh`
  // carries the answer. Clearing is the default and the recommendation; keeping
  // them is allowed, because an owner having a look around first is a real way
  // people use this — and they stay labelled and un-messageable meanwhile.
  if (b.fresh !== false) clearDemoData();
  setSetting('setup_complete', '1');
  return { ok: true, services_added: servicesAdded, booking_path: '/book' };
});

// ---------------------------------------------------------------------------
// Locations
// ---------------------------------------------------------------------------

route('GET', '/api/locations', async ({ query }) => {
  const all = query.get('all') === '1';
  return db.prepare(`SELECT * FROM locations ${all ? '' : 'WHERE active = 1'} ORDER BY id`).all();
});

route('POST', '/api/locations', async ({ req }) => {
  const b = checkBody(await readJson(req), { name: s.str(150), address: s.str(300), phone: s.str(50), active: s.bool() });
  if (!str(b.name)) throw httpError(400, 'Location name is required');
  const info = db.prepare('INSERT INTO locations (name, address, phone) VALUES (?, ?, ?)')
    .run(str(b.name, 150), str(b.address, 300), str(b.phone, 50));
  return db.prepare('SELECT * FROM locations WHERE id = ?').get(info.lastInsertRowid);
});

route('PUT', '/api/locations/:id', async ({ req, params }) => {
  const existing = db.prepare('SELECT * FROM locations WHERE id = ?').get(params.id);
  if (!existing) throw httpError(404, 'Location not found');
  const b = checkBody(await readJson(req), { name: s.str(150), address: s.str(300), phone: s.str(50), active: s.bool() });
  db.prepare('UPDATE locations SET name = ?, address = ?, phone = ?, active = ? WHERE id = ?').run(
    str(b.name, 150) || existing.name, str(b.address, 300), str(b.phone, 50),
    b.active === undefined ? existing.active : (b.active ? 1 : 0), params.id
  );
  return db.prepare('SELECT * FROM locations WHERE id = ?').get(params.id);
});

route('DELETE', '/api/locations/:id', async ({ params }) => {
  const total = db.prepare('SELECT COUNT(*) AS n FROM locations').get().n;
  if (total <= 1) throw httpError(400, 'You need at least one location');
  const used = db.prepare('SELECT COUNT(*) AS n FROM staff WHERE location_id = ?').get(params.id).n;
  if (used > 0) {
    db.prepare('UPDATE locations SET active = 0 WHERE id = ?').run(params.id);
    return { ok: true, deactivated: true };
  }
  db.prepare('DELETE FROM locations WHERE id = ?').run(params.id);
  return { ok: true };
});

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------

const STAFF_SELECT = `
  SELECT s.*, l.name AS location_name FROM staff s
  LEFT JOIN locations l ON l.id = s.location_id`;

route('GET', '/api/staff', async ({ query }) => {
  const all = query.get('all') === '1';
  return db.prepare(`${STAFF_SELECT} ${all ? '' : 'WHERE s.active = 1'} ORDER BY s.id`).all();
});

route('POST', '/api/staff', async ({ req }) => {
  const b = checkBody(await readJson(req), { name: s.str(100), title: s.str(100), color: s.str(20), active: s.bool(), location_id: s.num() });
  if (!str(b.name)) throw httpError(400, 'Name is required');
  const info = db.prepare('INSERT INTO staff (name, title, color, location_id) VALUES (?, ?, ?, ?)')
    .run(str(b.name, 100), str(b.title, 100), str(b.color, 20) || '#3987e5', Number(b.location_id) || null);
  return db.prepare(`${STAFF_SELECT} WHERE s.id = ?`).get(info.lastInsertRowid);
});

route('PUT', '/api/staff/:id', async ({ req, params }) => {
  const b = checkBody(await readJson(req), { name: s.str(100), title: s.str(100), color: s.str(20), active: s.bool(), location_id: s.num() });
  const existing = db.prepare('SELECT * FROM staff WHERE id = ?').get(params.id);
  if (!existing) throw httpError(404, 'Staff member not found');
  db.prepare('UPDATE staff SET name = ?, title = ?, color = ?, active = ?, location_id = ? WHERE id = ?').run(
    str(b.name, 100) || existing.name,
    str(b.title, 100),
    str(b.color, 20) || existing.color,
    b.active === undefined ? existing.active : (b.active ? 1 : 0),
    b.location_id === undefined ? existing.location_id : (Number(b.location_id) || null),
    params.id
  );
  return db.prepare(`${STAFF_SELECT} WHERE s.id = ?`).get(params.id);
});

// A member's own calendar, linked both ways (src/gcal.js). Owner-only: the
// feed link shows their bookings and the import address reads their private
// calendar, so neither is anything another login should see or change.
function calendarMember(user, id) {
  ownerOnly(user);
  if (!db.prepare('SELECT id FROM staff WHERE id = ?').get(id)) throw httpError(404, 'Team member not found');
}

route('GET', '/api/staff/:id/calendar', async ({ req, params, user }) => {
  calendarMember(user, params.id);
  return gcal.calendarStatus(params.id, originFor(req));
});

route('PUT', '/api/staff/:id/calendar', async ({ req, params, user }) => {
  calendarMember(user, params.id);
  const b = checkBody(await readJson(req), { feed_on: s.bool(), new_link: s.bool(), import_on: s.bool(), import_url: s.str(2000) });
  try {
    gcal.saveCalendar(params.id, b);
  } catch (err) {
    if (err.status) throw httpError(err.status, err.message);
    throw err;
  }
  // Read it straight away, so the owner sees at once whether the address works.
  const row = gcal.calendarRow(params.id);
  if (row?.import_on && row.import_url && !row.checked_at) await gcal.syncMember(params.id);
  return gcal.calendarStatus(params.id, originFor(req));
});

route('POST', '/api/staff/:id/calendar/sync', async ({ req, params, user }) => {
  calendarMember(user, params.id);
  await gcal.syncMember(params.id);
  return gcal.calendarStatus(params.id, originFor(req));
});

// ---------------------------------------------------------------------------
// The roster — who is working, when
// ---------------------------------------------------------------------------

const SHIFT_SCHEMA = {
  weekday: s.num({ min: 0, max: 6 }),
  date: s.str(10),
  start_min: s.num({ min: 0, max: 1440 }),
  end_min: s.num({ min: 0, max: 1440 }),
  working: s.bool(),
  note: s.str(200),
};

/** Every shift row for a member, weekly pattern and one-offs together. */
route('GET', '/api/staff/:id/shifts', async ({ params }) => {
  if (!db.prepare('SELECT id FROM staff WHERE id = ?').get(params.id)) throw httpError(404, 'Team member not found');
  const rows = db.prepare(
    `SELECT id, weekday, date, start_min, end_min, working, note FROM staff_shifts
     WHERE staff_id = ? ORDER BY date, weekday`
  ).all(params.id);
  return {
    weekly: rows.filter((r) => !r.date),
    overrides: rows.filter((r) => r.date),
    // Nothing set means they simply follow the salon's opening hours, which is
    // a different state from "rostered off every day" and reads differently.
    follows_opening_hours: rows.filter((r) => !r.date).length === 0,
  };
});

/**
 * Replace a member's weekly pattern in one write.
 *
 * Sent whole rather than day by day: a roster is read as a week, and a
 * half-applied one — Tuesday saved, Wednesday not — would quietly take a
 * stylist off the booking page for a day nobody meant to change.
 */
route('PUT', '/api/staff/:id/shifts', async ({ req, params }) => {
  if (!db.prepare('SELECT id FROM staff WHERE id = ?').get(params.id)) throw httpError(404, 'Team member not found');
  const b = checkBody(await readJson(req), { days: s.arr(s.obj(SHIFT_SCHEMA), 7) });
  const days = Array.isArray(b.days) ? b.days : [];

  const clean = [];
  for (const d of days) {
    const dow = Number(d.weekday);
    if (!Number.isInteger(dow) || dow < 0 || dow > 6) continue;
    if (d.working === false) continue;                    // a blank day is simply not stored
    const start = clampInt(d.start_min, 0, 1440, NaN);
    const end = clampInt(d.end_min, 0, 1440, NaN);
    if (Number.isNaN(start) || Number.isNaN(end) || end <= start) {
      throw httpError(400, 'A shift has to finish after it starts');
    }
    clean.push({ weekday: dow, start, end });
  }

  const tx = db.prepare('SELECT 1');   // keep the two writes together
  db.exec('BEGIN');
  try {
    db.prepare("DELETE FROM staff_shifts WHERE staff_id = ? AND date = ''").run(params.id);
    const ins = db.prepare(
      "INSERT INTO staff_shifts (staff_id, weekday, date, start_min, end_min, working) VALUES (?, ?, '', ?, ?, 1)"
    );
    for (const c of clean) ins.run(params.id, c.weekday, c.start, c.end);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  void tx;
  return { ok: true, days: clean.length };
});

/**
 * A single date for one member: a different shift, or a day off.
 *
 * `working: false` records the day off explicitly — which is not the same as
 * deleting the row, because deleting would fall back to the weekly pattern and
 * put them straight back on the booking page.
 */
route('PUT', '/api/staff/:id/shifts/:date', async ({ req, params }) => {
  if (!db.prepare('SELECT id FROM staff WHERE id = ?').get(params.id)) throw httpError(404, 'Team member not found');
  if (!isDateStr(params.date)) throw httpError(400, 'Date must be YYYY-MM-DD');
  const b = checkBody(await readJson(req), SHIFT_SCHEMA);

  const working = b.working !== false;
  let start = 0, end = 0;
  if (working) {
    start = clampInt(b.start_min, 0, 1440, NaN);
    end = clampInt(b.end_min, 0, 1440, NaN);
    if (Number.isNaN(start) || Number.isNaN(end) || end <= start) {
      throw httpError(400, 'A shift has to finish after it starts');
    }
  }
  db.prepare(
    `INSERT INTO staff_shifts (staff_id, weekday, date, start_min, end_min, working, note)
     VALUES (?, NULL, ?, ?, ?, ?, ?)
     ON CONFLICT(staff_id, date) WHERE date != '' DO UPDATE SET
       start_min = excluded.start_min, end_min = excluded.end_min,
       working = excluded.working, note = excluded.note`
  ).run(params.id, params.date, start, end, working ? 1 : 0, str(b.note, 200));

  // Anyone already booked into a time the member no longer works is the
  // owner's to sort out, so say so rather than silently stranding them.
  const stranded = strandedBookings(params.id, params.date);
  return { ok: true, working, stranded };
});

/** Back to the weekly pattern for that date. */
route('DELETE', '/api/staff/:id/shifts/:date', async ({ params }) => {
  if (!isDateStr(params.date)) throw httpError(400, 'Date must be YYYY-MM-DD');
  db.prepare('DELETE FROM staff_shifts WHERE staff_id = ? AND date = ?').run(params.id, params.date);
  return { ok: true, stranded: strandedBookings(params.id, params.date) };
});

/** Live bookings that now fall outside what this member is rostered for. */
function strandedBookings(staffId, date) {
  const window = staffWindow(staffId, date);
  const appts = db.prepare(
    `${APPT_SELECT} WHERE a.staff_id = ? AND a.date = ? AND a.status NOT IN ('cancelled', 'no_show')
     ORDER BY a.start_min`
  ).all(staffId, date);
  return appts
    .filter((a) => !window || a.start_min < window.open || a.end_min > window.close)
    .map((a) => ({ id: a.id, client_name: a.client_name, start_min: a.start_min, end_min: a.end_min }));
}

/**
 * Every member's raw shift rows in one call, for the calendar's shading.
 *
 * The grid route below answers "who works when" for a specific week; this
 * answers "what is everyone's pattern", which is what a calendar needs to shade
 * any date the owner scrolls to without asking again.
 */
route('GET', '/api/roster/patterns', async () => {
  const rows = db.prepare(
    'SELECT staff_id, weekday, date, start_min, end_min, working FROM staff_shifts'
  ).all();
  const rosters = {};
  for (const r of rows) (rosters[r.staff_id] ||= []).push(r);
  return { rosters };
});

/**
 * The roster as a grid: every active member across a span of dates.
 *
 * One call for the whole week, because the Team screen draws it as a week and
 * one request per member per day would be seven times the work for the same
 * answer.
 */
route('GET', '/api/roster', async ({ query }) => {
  const from = isDateStr(query.get('from')) ? query.get('from') : bizToday();
  const to = isDateStr(query.get('to')) ? query.get('to') : addDaysStr(from, 6);
  if (to < from) throw httpError(400, 'That date range runs backwards');
  const dates = [];
  for (let d = from; d <= to && dates.length < 31; d = addDaysStr(d, 1)) dates.push(d);

  const staff = db.prepare(`${STAFF_SELECT} WHERE s.active = 1 ORDER BY s.id`).all();
  const salon = Object.fromEntries(dates.map((d) => [d, hoursFor(d)]));

  return {
    from, to, dates,
    salon_hours: salon,
    members: staff.map((m) => {
      const roster = rosterFor(m.id);
      const days = dates.map((d) => {
        const shift = rosteredShift(d, roster);
        const window = bookableWindow(d, roster, salon[d]);
        return {
          date: d,
          working: Boolean(window),
          open_min: window?.open ?? null,
          close_min: window?.close ?? null,
          // Where the answer came from, so the grid can say "follows the salon"
          // rather than pretending the owner set these hours by hand.
          source: shift === NO_ROSTER ? 'salon' : (roster.overrides?.[d] ? 'date' : 'weekly'),
          salon_closed: !salon[d],
        };
      });
      return {
        id: m.id, name: m.name, title: m.title, color: m.color,
        follows_opening_hours: !roster.hasWeekly,
        days,
        minutes: days.reduce((n, x) => n + (x.working ? x.close_min - x.open_min : 0), 0),
      };
    }),
  };
});

route('DELETE', '/api/staff/:id', async ({ params }) => {
  const used = db.prepare('SELECT COUNT(*) AS n FROM appointments WHERE staff_id = ?').get(params.id).n;
  if (used > 0) {
    db.prepare('UPDATE staff SET active = 0 WHERE id = ?').run(params.id);
    return { ok: true, deactivated: true };
  }
  db.prepare('DELETE FROM staff WHERE id = ?').run(params.id);
  return { ok: true };
});

// ---------------------------------------------------------------------------
// Clients
// ---------------------------------------------------------------------------

// A visit is an appointment that took place, as far as the diary knows: one
// checked out as completed, or one still marked booked/confirmed whose day has
// passed (most owners never tap "complete"). No-shows and cancellations are not
// visits; future bookings are counted separately.
const ATTENDED = (today) => `(a.status = 'completed' OR (a.status IN ('booked','confirmed') AND a.date < '${today}'))`;
function clientListSql() {
  const today = bizToday();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new Error('bad business date');
  return `
  SELECT c.*,
    (SELECT COUNT(*) FROM appointments a WHERE a.client_id = c.id AND a.status != 'cancelled') AS appointment_count,
    (SELECT COUNT(*) FROM appointments a WHERE a.client_id = c.id AND ${ATTENDED(today)}) AS visit_count,
    (SELECT COUNT(*) FROM appointments a WHERE a.client_id = c.id AND a.status IN ('booked','confirmed') AND a.date >= '${today}') AS upcoming_count,
    (SELECT COUNT(*) FROM appointments a WHERE a.client_id = c.id AND a.status = 'no_show') AS no_show_count,
    (SELECT MAX(a.date) FROM appointments a WHERE a.client_id = c.id AND ${ATTENDED(today)}) AS last_visit,
    COALESCE((SELECT SUM(p.amount_cents) FROM payments p JOIN invoices i ON i.id = p.invoice_id WHERE i.client_id = c.id), 0) AS total_paid_cents
  FROM clients c`;
}

route('GET', '/api/clients', async ({ query }) => {
  const q = str(query.get('q'), 100);
  if (q) {
    const like = `%${q}%`;
    return db.prepare(
      `${clientListSql()} WHERE c.first_name || ' ' || c.last_name LIKE ? OR c.email LIKE ? OR c.phone LIKE ?
       ORDER BY c.first_name, c.last_name`
    ).all(like, like, like);
  }
  return db.prepare(`${clientListSql()} ORDER BY c.first_name, c.last_name`).all();
});

route('GET', '/api/clients/export', async ({ res }) => {
  const rows = db.prepare('SELECT first_name, last_name, email, phone, notes FROM clients ORDER BY first_name').all();
  const csv = toCsv(
    [
      { key: 'first_name', label: 'First Name' }, { key: 'last_name', label: 'Last Name' },
      { key: 'email', label: 'Email' }, { key: 'phone', label: 'Phone' }, { key: 'notes', label: 'Notes' },
    ],
    rows
  );
  sendText(res, 200, csv, 'text/csv; charset=utf-8', { 'Content-Disposition': 'attachment; filename="clients.csv"' });
});

// Likely duplicates, grouped: two clients belong together when they share an
// email, a phone number, or an identical full name. Union-find stitches those
// signals into one group so "same email" + "same phone" collapse together.
// (Registered before /api/clients/:id so ":id" doesn't capture "duplicates".)
route('GET', '/api/clients/duplicates', async () => {
  const clients = db.prepare(`${clientListSql()}`).all();
  const parent = new Map(clients.map((c) => [c.id, c.id]));
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); };
  const norm = (v) => String(v || '').trim().toLowerCase();
  const digits = (v) => String(v || '').replace(/\D/g, '');
  const linkBy = (keyOf) => {
    const seen = new Map();
    for (const c of clients) {
      const k = keyOf(c); if (!k) continue;
      if (seen.has(k)) union(seen.get(k), c.id); else seen.set(k, c.id);
    }
  };
  linkBy((c) => norm(c.email));
  linkBy((c) => { const d = digits(c.phone); return d.length >= 6 ? d : ''; });
  linkBy((c) => { const n = `${norm(c.first_name)} ${norm(c.last_name)}`.trim(); return n.length >= 3 ? `n:${n}` : ''; });
  const groups = new Map();
  for (const c of clients) { const r = find(c.id); (groups.get(r) || groups.set(r, []).get(r)).push(c); }
  // keep only real groups; suggest the richest record (most visits, then spend) as the keeper first
  const dupes = [...groups.values()]
    .filter((g) => g.length >= 2)
    .map((g) => g.sort((a, b) => (b.appointment_count - a.appointment_count) || (b.total_paid_cents - a.total_paid_cents) || (a.id - b.id)))
    .sort((a, b) => b.length - a.length);
  return { groups: dupes };
});

route('GET', '/api/clients/:id', async ({ params }) => {
  const client = db.prepare(`${clientListSql()} WHERE c.id = ?`).get(params.id);
  if (!client) throw httpError(404, 'Client not found');
  client.appointments = db.prepare(
    `SELECT a.*, s.name AS staff_name, sv.name AS service_name, sv.price_cents
     FROM appointments a
     LEFT JOIN staff s ON s.id = a.staff_id
     LEFT JOIN services sv ON sv.id = a.service_id
     WHERE a.client_id = ? ORDER BY a.date DESC, a.start_min DESC LIMIT 50`
  ).all(params.id);
  client.invoices = db.prepare(
    `SELECT i.*,
       COALESCE((SELECT CAST(ROUND(SUM(qty * unit_cents)) AS INTEGER) FROM invoice_items WHERE invoice_id = i.id), 0) AS subtotal_cents,
       COALESCE((SELECT SUM(amount_cents) FROM payments WHERE invoice_id = i.id), 0) AS paid_cents
     FROM invoices i WHERE i.client_id = ? ORDER BY i.issue_date DESC LIMIT 50`
  ).all(params.id).map(invoiceTotals);
  // What the salon's own rules say about this person right now, and why. The
  // same function the booking route enforces with, so the record can never
  // reassure an owner that somebody is fine while the booking page turns them
  // away — the two would drift apart within a release if they were separate.
  client.booking_rule_state = bookingRuleFor(client.id);
  return client;
});

/**
 * One client's full record of visits: every appointment, what was done at it,
 * who did it, what it cost and how it was paid, newest first.
 *
 * "What was done" is read from the checkout when there is one, because that is
 * what the client was actually charged for (a "from" price settled, a service
 * swapped on the day, a product added). Without a checkout it is the services
 * as booked, at the price they were booked at, never today's menu price.
 */
route('GET', '/api/clients/:id/history', async ({ params }) => {
  const id = Number(params.id);
  if (!db.prepare('SELECT id FROM clients WHERE id = ?').get(id)) throw httpError(404, 'Client not found');
  const { date: today, min: nowMin } = bizNow();
  const appts = db.prepare(
    `SELECT a.id, a.date, a.start_min, a.end_min, a.status, a.notes, a.source, a.cancelled_at, a.cancelled_by,
            a.cancel_reason, a.deposit_cents, a.deposit_status, a.patch_for_id, a.service_id,
            s.name AS staff_name, sv.name AS now_name, sv.price_cents AS now_price, sv.price_type AS now_pt, sv.duration_min AS now_dur
       FROM appointments a
       LEFT JOIN staff s ON s.id = a.staff_id
       LEFT JOIN services sv ON sv.id = a.service_id
      WHERE a.client_id = ?
      ORDER BY a.date DESC, a.start_min DESC, a.id DESC`
  ).all(id);
  const svcQ = db.prepare(
    `SELECT aps.svc_name, aps.price_cents, aps.price_type, aps.duration_min,
            sv.name AS now_name, sv.price_cents AS now_price, sv.price_type AS now_pt, sv.duration_min AS now_dur
       FROM appointment_services aps LEFT JOIN services sv ON sv.id = aps.service_id
      WHERE aps.appointment_id = ? ORDER BY aps.sort_order, aps.id`
  );
  const invCols = `i.id, i.number, i.status, i.issue_date, i.tax_rate, i.discount_cents, i.tax_inclusive, i.appointment_id,
       COALESCE((SELECT CAST(ROUND(SUM(qty * unit_cents)) AS INTEGER) FROM invoice_items WHERE invoice_id = i.id), 0) AS subtotal_cents,
       COALESCE((SELECT SUM(amount_cents) FROM payments WHERE invoice_id = i.id), 0) AS paid_cents`;
  const invByAppt = db.prepare(`SELECT ${invCols} FROM invoices i WHERE i.appointment_id = ? AND i.status != 'void' ORDER BY i.id`);
  const itemsQ = db.prepare('SELECT description, qty, unit_cents, product_id FROM invoice_items WHERE invoice_id = ? ORDER BY id');
  const payQ = db.prepare('SELECT amount_cents, method, paid_at FROM payments WHERE invoice_id = ? ORDER BY paid_at, id');
  const revQ = db.prepare('SELECT rating, comment FROM reviews WHERE appointment_id = ?');

  const money = (inv) => {
    const items = itemsQ.all(inv.id);
    const pays = payQ.all(inv.id);
    const t = invoiceTotals(inv);
    return {
      id: inv.id, number: inv.number, status: inv.status, total_cents: t.total_cents, paid_cents: inv.paid_cents,
      methods: [...new Set(pays.map((p) => p.method))],
      lines: items.map((it) => ({ name: it.description, qty: it.qty, cents: Math.round(it.qty * it.unit_cents), product: it.product_id != null })),
    };
  };
  const stateOf = (a) => {
    if (a.status === 'completed' || a.status === 'no_show' || a.status === 'cancelled') return a.status;
    return (a.date < today || (a.date === today && a.end_min <= nowMin)) ? 'unmarked' : 'upcoming';
  };

  const visits = []; const upcoming = [];
  for (const a of appts) {
    const rows = svcQ.all(a.id);
    const booked = (rows.length ? rows.map((r) => ({
      name: r.svc_name || r.now_name || 'A service that has since been deleted',
      cents: r.price_cents ?? r.now_price ?? null,
      from: (r.price_type || r.now_pt) === 'from',
      minutes: r.duration_min ?? r.now_dur ?? null,
    })) : [{ name: a.now_name || 'Appointment', cents: a.now_price ?? null, from: a.now_pt === 'from', minutes: a.now_dur ?? null }]);
    const invoices = invByAppt.all(a.id).map(money);
    const review = revQ.get(a.id) || null;
    const v = {
      kind: 'visit', id: a.id, date: a.date, start_min: a.start_min, end_min: a.end_min, state: stateOf(a),
      staff: a.staff_name || '', booked, invoices, notes: a.notes || '', online: a.source === 'online',
      patch_test: a.patch_for_id != null,
      deposit_cents: a.deposit_status === 'paid' ? a.deposit_cents : 0,
      cancelled: a.status === 'cancelled' ? { by: a.cancelled_by || '', at: a.cancelled_at || '', reason: a.cancel_reason || '' } : null,
      review: review ? { rating: review.rating, comment: review.comment } : null,
      paid_cents: invoices.reduce((s, i) => s + i.paid_cents, 0),
    };
    (v.state === 'upcoming' ? upcoming : visits).push(v);
  }
  upcoming.reverse(); // soonest first

  // Counter sales with no appointment behind them (a product bought on its own).
  const sales = db.prepare(`SELECT ${invCols} FROM invoices i WHERE i.client_id = ? AND i.appointment_id IS NULL AND i.status != 'void' ORDER BY i.issue_date DESC, i.id DESC`).all(id)
    .map((inv) => ({ kind: 'sale', id: inv.id, date: inv.issue_date, invoices: [money(inv)], paid_cents: inv.paid_cents }));
  const log = [...visits, ...sales].sort((x, y) => (y.date.localeCompare(x.date)) || ((y.start_min ?? 0) - (x.start_min ?? 0)));

  // The summary, from the same rows the log shows, so the two always agree.
  const attended = visits.filter((v) => v.state === 'completed' || v.state === 'unmarked');
  const datesAsc = [...new Set(attended.map((v) => v.date))].sort();
  const dayMs = 86400000; const toDay = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / dayMs;
  let everyDays = null;
  if (datesAsc.length >= 2) everyDays = Math.round((toDay(datesAsc.at(-1)) - toDay(datesAsc[0])) / (datesAsc.length - 1));
  const tally = (arr) => { const m = new Map(); for (const k of arr) if (k) m.set(k, (m.get(k) || 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1]); };
  const doneNames = attended.flatMap((v) => (v.invoices.length ? v.invoices.flatMap((i) => i.lines.filter((l) => !l.product).map((l) => l.name)) : v.booked.map((b) => b.name)));
  const spent = db.prepare('SELECT COALESCE(SUM(p.amount_cents), 0) AS s FROM payments p JOIN invoices i ON i.id = p.invoice_id WHERE i.client_id = ?').get(id).s;
  const summary = {
    visits: attended.length,
    unmarked: attended.filter((v) => v.state === 'unmarked').length,
    no_shows: visits.filter((v) => v.state === 'no_show').length,
    cancellations: visits.filter((v) => v.state === 'cancelled').length,
    cancelled_by_client: visits.filter((v) => v.state === 'cancelled' && v.cancelled?.by === 'client').length,
    first_visit: datesAsc[0] || null,
    last_visit: datesAsc.at(-1) || null,
    spent_cents: spent,
    average_cents: attended.length ? Math.round(attended.reduce((s, v) => s + v.paid_cents, 0) / attended.length) : 0,
    every_days: everyDays,
    usual_staff: tally(attended.map((v) => v.staff))[0]?.[0] || '',
    top_services: tally(doneNames).slice(0, 3).map(([name, n]) => ({ name, n })),
    upcoming: upcoming.length,
  };
  return { summary, upcoming, log };
});

/**
 * The owner's override on one client: trusted, blocked, or back to the rules.
 *
 * Its own route rather than a field on the client form for the same reason
 * marketing opt-out is: it is a judgement about a person rather than a detail
 * about them, and it should be as easy to take back as it was to apply.
 */
route('PUT', '/api/clients/:id/booking-rule', async ({ params, req }) => {
  const b = checkBody(await readJson(req), { rule: s.oneOf(['', 'trusted', 'blocked']) });
  if (!db.prepare('SELECT id FROM clients WHERE id = ?').get(params.id)) {
    throw httpError(404, 'No such client');
  }
  db.prepare('UPDATE clients SET booking_rule = ? WHERE id = ?').run(b.rule || '', params.id);
  return { ok: true, rule: b.rule || '', state: bookingRuleFor(Number(params.id)) };
});

/**
 * Everybody the salon's rules are currently doing something about.
 *
 * An automatic rule nobody can see is an automatic rule nobody trusts. This is
 * the answer to "who is Kairo asking for a deposit, and why" — asked once, not
 * client by client.
 */
route('GET', '/api/booking-rules', async () => {
  const cfg = ruleSettings();
  const rows = db.prepare(
    `SELECT c.id, c.first_name, c.last_name, c.phone, c.booking_rule,
            SUM(CASE WHEN a.date >= date('now', ?) THEN 1 ELSE 0 END) AS n90,
            SUM(CASE WHEN a.date >= date('now', ?) THEN 1 ELSE 0 END) AS n180,
            MAX(a.date) AS last_no_show
       FROM clients c JOIN appointments a ON a.client_id = c.id AND a.status = 'no_show'
      GROUP BY c.id ORDER BY n180 DESC, n90 DESC`
  ).all(`-${DEPOSIT_WINDOW_DAYS} days`, `-${BLOCK_WINDOW_DAYS} days`);

  const flagged = rows
    .map((r) => ({ ...r, state: bookingRuleFor(r.id) }))
    .filter((r) => r.state.blocked || r.state.deposit_required || r.booking_rule);

  // Somebody the owner has marked trusted or blocked with no no-shows at all
  // will not be in the rows above, and still belongs on this list.
  const byHand = db.prepare(
    "SELECT id, first_name, last_name, phone, booking_rule FROM clients WHERE booking_rule != ''"
  ).all().filter((c) => !flagged.some((f) => f.id === c.id))
    .map((c) => ({ ...c, n90: 0, n180: 0, last_no_show: '', state: bookingRuleFor(c.id) }));

  return {
    settings: cfg,
    windows: { deposit_days: DEPOSIT_WINDOW_DAYS, block_days: BLOCK_WINDOW_DAYS },
    clients: [...flagged, ...byHand],
  };
});

function clientBody(b) {
  checkBody(b, CLIENT_SCHEMA);
  const first = str(b.first_name, 100);
  if (!first) throw httpError(400, 'First name is required');
  // Month and day, never the year — a salon has no business knowing how old
  // anyone is, and a date of birth is the one field on a client record that
  // turns a leaked backup into identity theft.
  //
  // Anything unparseable is REFUSED rather than quietly dropped. Australia
  // writes dates day-first, so "14-07" is the mistake an owner here is most
  // likely to make, and silently storing nothing would leave them believing
  // they had set a birthday that then never fires.
  const bday = str(b.birthday, 5);
  if (bday) {
    const m = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(bday);
    // 31 September is not a date. Without this the record saves happily and the
    // greeting simply never fires, which is the silent failure again in a
    // smaller costume. February allows 29 — leap-year birthdays are real, and
    // the automation already knows what to do with one in a common year.
    const lastDay = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (!m || Number(m[2]) > lastDay[Number(m[1]) - 1]) {
      throw httpError(400, 'Birthday should be month then day, like 07-14 for 14 July');
    }
  }
  return [first, str(b.last_name, 100), str(b.email, 200).toLowerCase(), str(b.phone, 50), str(b.notes, 2000), bday];
}

route('POST', '/api/clients', async ({ req }) => {
  const info = db.prepare(
    'INSERT INTO clients (first_name, last_name, email, phone, notes, birthday) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(...clientBody(await readJson(req)));
  return db.prepare('SELECT * FROM clients WHERE id = ?').get(info.lastInsertRowid);
});

route('PUT', '/api/clients/:id', async ({ req, params }) => {
  if (!db.prepare('SELECT id FROM clients WHERE id = ?').get(params.id)) throw httpError(404, 'Client not found');
  db.prepare(
    'UPDATE clients SET first_name = ?, last_name = ?, email = ?, phone = ?, notes = ?, birthday = ? WHERE id = ?'
  ).run(...clientBody(await readJson(req)), params.id);
  return db.prepare('SELECT * FROM clients WHERE id = ?').get(params.id);
});

route('DELETE', '/api/clients/:id', async ({ params }) => {
  db.prepare('DELETE FROM clients WHERE id = ?').run(params.id);
  return { ok: true };
});

// Merge duplicate clients into one: every appointment, invoice, message and
// review from the duplicates is reassigned to the keeper, any details the
// keeper is missing (email/phone/last name) are filled in from them, their
// notes are appended, and the duplicate rows are deleted — all in one
// transaction so nothing is half-merged. Deletes only the merged-away records.
route('POST', '/api/clients/:id/merge', async ({ req, params }) => {
  const keepId = Number(params.id);
  const keeper = db.prepare('SELECT * FROM clients WHERE id = ?').get(keepId);
  if (!keeper) throw httpError(404, 'Client not found');
  const b = checkBody(await readJson(req), { from_ids: s.arr(s.num({ min: 1 }), 100, { required: true }) });
  const fromIds = [...new Set(b.from_ids.map(Number))].filter((n) => Number.isInteger(n) && n > 0 && n !== keepId);
  if (!fromIds.length) throw httpError(400, 'Choose at least one other client to merge in');
  const ph = fromIds.map(() => '?').join(',');
  const dupes = db.prepare(`SELECT * FROM clients WHERE id IN (${ph})`).all(...fromIds);
  if (dupes.length !== fromIds.length) throw httpError(400, 'One of the clients to merge no longer exists');

  db.exec('BEGIN');
  try {
    for (const table of ['appointments', 'invoices', 'messages', 'reviews']) {
      db.prepare(`UPDATE ${table} SET client_id = ? WHERE client_id IN (${ph})`).run(keepId, ...fromIds);
    }
    let { email, phone, last_name: lastName, notes } = keeper;
    for (const d of dupes) {
      if (!email && d.email) email = d.email;
      if (!phone && d.phone) phone = d.phone;
      if (!lastName && d.last_name) lastName = d.last_name;
      if (d.notes && !String(notes).includes(d.notes)) notes = notes ? `${notes}\n${d.notes}` : d.notes;
    }
    db.prepare('UPDATE clients SET email = ?, phone = ?, last_name = ?, notes = ? WHERE id = ?')
      .run(email, phone, lastName, str(notes, 2000), keepId);
    db.prepare(`DELETE FROM clients WHERE id IN (${ph})`).run(...fromIds);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return { ok: true, merged: fromIds.length, client: db.prepare(`${clientListSql()} WHERE c.id = ?`).get(keepId) };
});

// Phone helpers, shared by the import matcher. `digitsOf` is used for matching
// (two numbers are the "same" when their digits match); `tidyPhone` cleans a
// number for storage — a leading "+" then digits only, which is lossless for
// dialling and gives every imported number a consistent, SMS-ready shape.
const digitsOf = (v) => String(v || '').replace(/\D/g, '');
const tidyPhone = (v) => {
  const raw = String(v || '').trim();
  if (!raw) return '';
  const d = digitsOf(raw);
  return d ? (raw.startsWith('+') ? '+' : '') + d : '';
};
// A phone we consider "real" (enough digits to dial / send an SMS to).
const hasPhone = (v) => digitsOf(v).length >= 7;

const normEmail = (v) => String(v || '').trim().toLowerCase();
// Hardened name key for matching: strip accents, then reduce to just the
// letters/digits (no spaces or punctuation) so every spelling of the same name
// collapses together — "Chantelle Dubé" -> "chantelledube", and
// "O'Neill" == "ONeill" == "O Neill". This is what makes matching two Fresha
// exports (which share names but not always emails) reliable.
const nameKey = (f, l) => `${f || ''} ${l || ''}`
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '');

// The shared match-and-enrich engine behind both the CSV import and the
// spreadsheet contact sync. Each incoming row is matched to an existing client
// by email → phone → name, then that client's details are updated from the row.
//   enrich          fill in details the client is MISSING (phone/email/last/notes)
//   updateContacts  treat the sheet as the source of truth: also OVERWRITE an
//                   existing phone/email when the sheet has a different value
//   addNew          insert people who don't match anyone (off = only touch
//                   existing clients and report the rest as "unmatched")
//   dryRun          compute the outcome without writing anything
function matchAndEnrich(rows, { enrich = true, updateContacts = false, addNew = true, dryRun = false } = {}) {
  const people = db.prepare('SELECT * FROM clients').all().map((c) => ({
    id: c.id, first_name: c.first_name, last_name: c.last_name,
    email: c.email, phone: c.phone, notes: c.notes,
    _origEmail: c.email, _origPhone: c.phone, _origLast: c.last_name, _origNotes: c.notes, _new: false,
  }));
  const emailIdx = new Map();  // normEmail -> person
  const phoneIdx = new Map();  // phone digits -> person
  const nameIdx = new Map();   // nameKey -> [person, ...]
  const indexPerson = (p) => {
    const e = normEmail(p.email); if (e && !emailIdx.has(e)) emailIdx.set(e, p);
    const d = digitsOf(p.phone); if (d.length >= 7 && !phoneIdx.has(d)) phoneIdx.set(d, p);
    const n = nameKey(p.first_name, p.last_name);
    if (n.length >= 3) { const arr = nameIdx.get(n) || nameIdx.set(n, []).get(n); if (!arr.includes(p)) arr.push(p); }
  };
  people.forEach(indexPerson);

  let invalid = 0, matchedNoChange = 0, ambiguous = 0;
  const unmatched = [];
  for (const raw of rows) {
    let fields;
    try { fields = clientBody(raw); } catch { invalid++; continue; }
    let [first, last, email, phone, notes] = fields;
    email = normEmail(email);
    phone = tidyPhone(phone);

    // email → phone → name. A name shared by several existing clients is only
    // used when exactly one of them is missing a phone (the obvious target);
    // otherwise it's left as ambiguous rather than guessing.
    let match = null;
    if (email && emailIdx.has(email)) match = emailIdx.get(email);
    if (!match && hasPhone(phone) && phoneIdx.has(digitsOf(phone))) match = phoneIdx.get(digitsOf(phone));
    if (!match) {
      const named = nameKey(first, last).length >= 3 ? nameIdx.get(nameKey(first, last)) : null;
      if (named && named.length === 1) match = named[0];
      else if (named && named.length > 1) {
        const needy = named.filter((p) => !hasPhone(p.phone));
        if (needy.length === 1) match = needy[0]; else ambiguous++;
      }
    }

    if (match && (enrich || updateContacts)) {
      let changed = false;
      // Email: fill when missing; refresh when the sheet is authoritative.
      if (email && (!normEmail(match.email) || (updateContacts && normEmail(match.email) !== email))) {
        match.email = email; emailIdx.set(email, match); changed = true;
      }
      // Phone: fill when missing; refresh a different number when authoritative.
      if (hasPhone(phone) && (!hasPhone(match.phone) || (updateContacts && digitsOf(match.phone) !== digitsOf(phone)))) {
        match.phone = phone; phoneIdx.set(digitsOf(phone), match); changed = true;
      }
      if (!String(match.last_name || '').trim() && last) { match.last_name = last; changed = true; }
      if (notes && !String(match.notes || '').includes(notes)) { match.notes = match.notes ? `${match.notes}\n${notes}` : notes; changed = true; }
      if (!changed) matchedNoChange++;
    } else if (match) {
      matchedNoChange++; // updates disabled: matched rows are left untouched
    } else if (addNew) {
      const p = { id: null, first_name: first, last_name: last, email, phone, notes, _new: true };
      people.push(p); indexPerson(p);
    } else {
      unmatched.push(`${first} ${last}`.trim() || email || phone);
    }
  }

  // Diff the working set against the originals for accurate counts.
  const changed = people.filter((p) => !p._new && (
    p.email !== p._origEmail || p.phone !== p._origPhone || p.last_name !== p._origLast || p.notes !== p._origNotes));
  const created = people.filter((p) => p._new);
  const phonesAdded = changed.filter((p) => !hasPhone(p._origPhone) && hasPhone(p.phone)).length;
  const phonesUpdated = changed.filter((p) => hasPhone(p._origPhone) && digitsOf(p._origPhone) !== digitsOf(p.phone)).length;
  const emailsAdded = changed.filter((p) => !normEmail(p._origEmail) && normEmail(p.email)).length;
  const emailsUpdated = changed.filter((p) => normEmail(p._origEmail) && normEmail(p._origEmail) !== normEmail(p.email)).length;

  if (!dryRun && (changed.length || created.length)) {
    db.exec('BEGIN');
    try {
      const upd = db.prepare('UPDATE clients SET last_name = ?, email = ?, phone = ?, notes = ? WHERE id = ?');
      for (const p of changed) upd.run(str(p.last_name, 100), str(p.email, 200), str(p.phone, 50), str(p.notes, 2000), p.id);
      const ins = db.prepare('INSERT INTO clients (first_name, last_name, email, phone, notes) VALUES (?, ?, ?, ?, ?)');
      for (const p of created) ins.run(str(p.first_name, 100), str(p.last_name, 100), str(p.email, 200), str(p.phone, 50), str(p.notes, 2000));
      db.exec('COMMIT');
    } catch (err) { db.exec('ROLLBACK'); throw err; }
  }

  return {
    dryRun, enrich, updateContacts, addNew,
    created: created.length, updated: changed.length, matchedNoChange, invalid, ambiguous,
    phonesAdded, phonesUpdated, emailsAdded, emailsUpdated,
    unmatched: unmatched.length, unmatchedSample: unmatched.slice(0, 12),
    existingBefore: people.length - created.length,
    totalAfter: people.length,
    // Legacy keys kept so anything reading the old shape still works.
    imported: created.length, skipped: matchedNoChange,
  };
}

// Smart client import / re-import (CSV rows already parsed by the browser).
route('POST', '/api/clients/import', async ({ req }) => {
  const { rows, dryRun = false, enrich = true, updateContacts = false, addNew = true } = await readJson(req);
  if (!Array.isArray(rows)) throw httpError(400, 'Expected { rows: [...] }');
  if (rows.length > 5000) throw httpError(400, 'Import is limited to 5000 rows at a time');
  return matchAndEnrich(rows, { enrich, updateContacts, addNew, dryRun });
});

// Parse an uploaded spreadsheet (.xlsx) into { headers, records } so the import
// / contact-sync wizard can map its columns. Reading the real Excel file avoids
// the phone-number corruption a CSV round-trip through Excel causes (a dropped
// leading 0, or "0412…" becoming 4.12E+11).
route('POST', '/api/clients/parse-sheet', async ({ req }) => {
  const { dataBase64 } = await readJson(req);
  if (!dataBase64 || typeof dataBase64 !== 'string') throw httpError(400, 'Expected { dataBase64 }');
  let buf;
  try { buf = Buffer.from(dataBase64, 'base64'); } catch { throw httpError(400, 'Could not read the uploaded file'); }
  if (!buf.length) throw httpError(400, 'The uploaded file is empty');
  if (buf.length > 8 * 1024 * 1024) throw httpError(413, 'Spreadsheet is too large (max 8 MB)');
  const { headers, records } = parseXlsx(buf);
  if (!headers.length) throw httpError(400, 'No rows found in the spreadsheet — check it has a header row and data');
  return { headers, records: records.slice(0, 5000) };
});

// ---------------------------------------------------------------------------
// Services
// ---------------------------------------------------------------------------

route('GET', '/api/services', async ({ query }) => {
  const all = query.get('all') === '1';
  return db.prepare(`SELECT * FROM services ${all ? '' : 'WHERE active = 1'} ORDER BY category, name`).all();
});

const PRICE_TYPE_LABEL = { fixed: 'Fixed', from: 'From', free: 'Free' };

route('GET', '/api/services/export', async ({ res }) => {
  const rows = db.prepare('SELECT name, category, duration_min, price_cents, price_type, description FROM services ORDER BY category, name').all()
    .map((r) => ({ ...r, price: (r.price_cents / 100).toFixed(2), price_type_label: PRICE_TYPE_LABEL[r.price_type] || 'Fixed' }));
  const csv = toCsv(
    [
      { key: 'name', label: 'Service' }, { key: 'category', label: 'Category' },
      { key: 'duration_min', label: 'Duration (min)' }, { key: 'price', label: 'Price' },
      { key: 'price_type_label', label: 'Price Type' }, { key: 'description', label: 'Description' },
    ],
    rows
  );
  sendText(res, 200, csv, 'text/csv; charset=utf-8', { 'Content-Disposition': 'attachment; filename="services.csv"' });
});

const PRICE_TYPES = new Set(['fixed', 'from', 'free']);

function serviceBody(b) {
  checkBody(b, SERVICE_SCHEMA);
  const name = str(b.name, 200);
  if (!name) throw httpError(400, 'Service name is required');
  const duration = clampInt(b.duration_min, 5, 24 * 60, NaN);
  if (Number.isNaN(duration)) throw httpError(400, 'Duration must be a number of minutes');
  const priceType = PRICE_TYPES.has(b.price_type) ? b.price_type : 'fixed';
  let cents = b.price_cents;
  if (cents == null && b.price != null) cents = Math.round(parseFloat(String(b.price).replace(/[^0-9.\-]/g, '')) * 100);
  cents = Number.isFinite(Number(cents)) ? Math.max(0, Math.round(Number(cents))) : NaN;
  if (priceType === 'free') cents = 0; // "Free" services never carry a price
  else if (Number.isNaN(cents)) throw httpError(400, 'Price must be a number');
  return [name, str(b.category, 100) || 'General', duration, cents, priceType, str(b.description, 1000)];
}

/**
 * Set or clear a service's photo. `photo` is a data: URI from the editor (the
 * browser has already shrunk it), '' to remove it, or undefined to leave it.
 * Only real JPEG, PNG or WebP bytes are kept: the picture is served to anyone
 * who opens the booking page, so it is checked as an image, not trusted as one.
 */
const SERVICE_PHOTO_TYPES = { 'image/jpeg': [0xff, 0xd8, 0xff], 'image/png': [0x89, 0x50, 0x4e, 0x47], 'image/webp': [0x52, 0x49, 0x46, 0x46] };
const SERVICE_PHOTO_MAX_BYTES = 1_500_000;
function setServicePhoto(serviceId, photo) {
  if (photo === undefined || photo === null) return;
  if (photo === '') {
    db.prepare('DELETE FROM service_photos WHERE service_id = ?').run(serviceId);
    db.prepare("UPDATE services SET photo_v = '' WHERE id = ?").run(serviceId);
    return;
  }
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(photo));
  if (!m) throw httpError(400, 'That photo needs to be a JPEG, PNG or WebP image');
  const bytes = Buffer.from(m[2], 'base64');
  const magic = SERVICE_PHOTO_TYPES[m[1]];
  if (!bytes.length || !magic.every((b, i) => bytes[i] === b)) throw httpError(400, "That file doesn't look like a photo");
  if (bytes.length > SERVICE_PHOTO_MAX_BYTES) throw httpError(400, 'That photo is too large. Try a smaller one.');
  db.prepare(
    `INSERT INTO service_photos (service_id, mime, data, updated_at) VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(service_id) DO UPDATE SET mime = excluded.mime, data = excluded.data, updated_at = excluded.updated_at`
  ).run(serviceId, m[1], bytes);
  db.prepare('UPDATE services SET photo_v = ? WHERE id = ?').run(crypto.randomBytes(5).toString('hex'), serviceId);
}

route('POST', '/api/services', async ({ req }) => {
  const b = await readJson(req);
  const info = db.prepare(
    'INSERT INTO services (name, category, duration_min, price_cents, price_type, description) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(...serviceBody(b));
  setServicePhoto(Number(info.lastInsertRowid), b.photo);
  return db.prepare('SELECT * FROM services WHERE id = ?').get(info.lastInsertRowid);
});

route('PUT', '/api/services/:id', async ({ req, params }) => {
  const existing = db.prepare('SELECT * FROM services WHERE id = ?').get(params.id);
  if (!existing) throw httpError(404, 'Service not found');
  const b = await readJson(req);
  db.prepare(
    'UPDATE services SET name = ?, category = ?, duration_min = ?, price_cents = ?, price_type = ?, description = ?, active = ? WHERE id = ?'
  ).run(...serviceBody(b), b.active === undefined ? existing.active : (b.active ? 1 : 0), params.id);
  setServicePhoto(Number(params.id), b.photo);
  return db.prepare('SELECT * FROM services WHERE id = ?').get(params.id);
});

route('DELETE', '/api/services/:id', async ({ params }) => {
  const used = db.prepare('SELECT COUNT(*) AS n FROM appointments WHERE service_id = ?').get(params.id).n;
  if (used > 0) {
    db.prepare('UPDATE services SET active = 0 WHERE id = ?').run(params.id);
    return { ok: true, deactivated: true };
  }
  db.prepare('DELETE FROM services WHERE id = ?').run(params.id);
  return { ok: true };
});

route('POST', '/api/services/import', async ({ req }) => {
  const { rows } = await readJson(req);
  if (!Array.isArray(rows)) throw httpError(400, 'Expected { rows: [...] }');
  if (rows.length > 2000) throw httpError(400, 'Import is limited to 2000 rows at a time');
  const dupe = db.prepare('SELECT id FROM services WHERE name = ? AND category = ?');
  const ins = db.prepare('INSERT INTO services (name, category, duration_min, price_cents, price_type, description) VALUES (?, ?, ?, ?, ?, ?)');
  let imported = 0, skipped = 0, invalid = 0;
  for (const raw of rows) {
    let fields;
    try { fields = serviceBody(normalizePriceTypeImport(raw)); } catch { invalid++; continue; }
    if (dupe.get(fields[0], fields[1])) { skipped++; continue; }
    ins.run(...fields);
    imported++;
  }
  return { imported, skipped, invalid };
});

// Accepts a "Price Type" column as free text (Fixed/From/Free, any case, or
// a bare "from $85" / "free" in the price cell) so imports from other tools
// don't need an exact match.
function normalizePriceTypeImport(raw) {
  const row = { ...raw };
  const typeCell = str(row.price_type, 30).toLowerCase();
  if (typeCell.startsWith('from')) row.price_type = 'from';
  else if (typeCell.startsWith('free') || typeCell === '0' || typeCell === 'no') row.price_type = 'free';
  else if (typeCell.startsWith('fix')) row.price_type = 'fixed';
  else {
    const priceCell = str(row.price ?? row.price_cents, 40).toLowerCase();
    if (priceCell.startsWith('from')) { row.price_type = 'from'; row.price = priceCell.replace(/from/i, ''); }
    else if (/^(free|0(\.00?)?)$/.test(priceCell.trim())) row.price_type = 'free';
  }
  return row;
}

// ---------------------------------------------------------------------------
// Treatment records & safety gates
//
// Health information, which the Australian Privacy Principles treat as a
// higher-sensitivity category than anything else in this file. Every route
// below is behind the owner's login without exception — there is no public read
// of any of it, and the public booking route never reports what is on file for
// anybody. See src/safety.js for why the tables sit apart from clients.
// ---------------------------------------------------------------------------

route('GET', '/api/services/:id/requirements', async ({ params }) => {
  const svc = db.prepare('SELECT id, name FROM services WHERE id = ?').get(params.id);
  if (!svc) throw httpError(404, 'Service not found');
  return {
    service: svc,
    requirements: db.prepare('SELECT * FROM service_requirements WHERE service_id = ? ORDER BY kind').all(params.id),
  };
});

/**
 * Set (or clear) what a service needs.
 *
 * Whole-object rather than one row at a time: an owner is deciding "this
 * service needs a patch test and this wording signed", and half-applying that
 * would leave a service gated by something the owner thought they had removed.
 */
route('PUT', '/api/services/:id/requirements', async ({ req, params }) => {
  const svc = db.prepare('SELECT id, name FROM services WHERE id = ?').get(params.id);
  if (!svc) throw httpError(404, 'Service not found');
  const b = checkBody(await readJson(req), {
    patch_test: s.bool(),
    valid_months: s.num({ min: 1, max: 60 }),
    consent: s.bool(),
    consent_text: s.str(4000),
  });

  const del = db.prepare('DELETE FROM service_requirements WHERE service_id = ? AND kind = ?');
  const ins = db.prepare(
    `INSERT INTO service_requirements (service_id, kind, valid_months, consent_text)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(service_id, kind) DO UPDATE SET valid_months = excluded.valid_months,
                                                consent_text = excluded.consent_text`
  );

  if (b.patch_test) ins.run(params.id, 'patch_test', clampInt(b.valid_months, 1, 60, safetySettings().patch_valid_months), '');
  else del.run(params.id, 'patch_test');

  // Consent with nothing to agree to is a tick-box with no words behind it,
  // which is worse than no consent at all — it looks like a record and is not
  // one. Refused rather than silently stored empty.
  const text = str(b.consent_text, 4000);
  if (b.consent && !text) throw httpError(400, 'Write the wording clients are agreeing to');
  if (b.consent) ins.run(params.id, 'consent', 0, text);
  else del.run(params.id, 'consent');

  return {
    service: svc,
    requirements: db.prepare('SELECT * FROM service_requirements WHERE service_id = ? ORDER BY kind').all(params.id),
  };
});

/** Every service that gates something, for the settings screen and the tests. */
route('GET', '/api/safety/overview', async () => {
  const rows = db.prepare(
    `SELECT r.*, s.name AS service_name, s.active FROM service_requirements r
       JOIN services s ON s.id = r.service_id ORDER BY s.name, r.kind`
  ).all();
  const cfg = safetySettings();
  const svc = patchService();
  return {
    requirements: rows,
    settings: cfg,
    patch_service: svc,
    // The gate cannot offer a booking without a service to book. Said here so
    // the settings screen can warn BEFORE a client hits the wall rather than
    // after.
    patch_service_missing: rows.some((r) => r.kind === 'patch_test' && r.active) && !svc,
    // Everything that lapses before an appointment already in the book.
    expiring: expiringPatchTests({ today: bizToday(), withinDays: 60 }).map((e) => ({
      ...e,
      client_name: db.prepare(
        "SELECT first_name || CASE WHEN last_name != '' THEN ' ' || last_name ELSE '' END AS n FROM clients WHERE id = ?"
      ).get(e.client_id)?.n || '',
    })),
    photo_max_bytes: PHOTO_MAX_BYTES,
    photo_max_edge: PHOTO_MAX_EDGE,
    photo_max_per_appointment: PHOTO_MAX_PER_APPOINTMENT,
    db_bytes: dbFileBytes(),
  };
});

route('GET', '/api/clients/:id/safety', async ({ params }) => {
  const client = db.prepare('SELECT id FROM clients WHERE id = ?').get(params.id);
  if (!client) throw httpError(404, 'Client not found');
  return safetyRecord(params.id);
});

route('PUT', '/api/clients/:id/safety', async ({ req, params, user }) => {
  const client = db.prepare('SELECT id FROM clients WHERE id = ?').get(params.id);
  if (!client) throw httpError(404, 'Client not found');
  const b = checkBody(await readJson(req), {
    pregnant: s.bool(),
    allergies: s.str(2000), medications: s.str(2000),
    conditions: s.str(2000), notes: s.str(4000),
  });
  db.prepare(
    `INSERT INTO client_safety (client_id, pregnant, allergies, medications, conditions, notes, updated_at, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(client_id) DO UPDATE SET pregnant = excluded.pregnant, allergies = excluded.allergies,
       medications = excluded.medications, conditions = excluded.conditions, notes = excluded.notes,
       updated_at = excluded.updated_at, updated_by = excluded.updated_by`
  ).run(params.id, b.pregnant ? 1 : 0, str(b.allergies, 2000), str(b.medications, 2000),
    str(b.conditions, 2000), str(b.notes, 4000), bizStamp(), str(user?.name, 100));
  return safetyRecord(params.id);
});

route('POST', '/api/clients/:id/patch-tests', async ({ req, params, user }) => {
  const client = db.prepare('SELECT id FROM clients WHERE id = ?').get(params.id);
  if (!client) throw httpError(404, 'Client not found');
  const b = checkBody(await readJson(req), {
    service_id: s.num(), tested_on: s.str(10, { required: true }),
    result: s.oneOf(['pass', 'fail']), product: s.str(200), note: s.str(1000),
  });
  if (!isDateStr(b.tested_on)) throw httpError(400, 'Give the date the test was done, as YYYY-MM-DD');
  // A test dated in the future is a typo, and a typo here reads as cover for a
  // test that never happened. Refused rather than stored.
  if (b.tested_on > bizToday()) throw httpError(400, 'A patch test cannot be dated in the future');
  const serviceId = Number(b.service_id) || null;
  if (serviceId && !db.prepare('SELECT id FROM services WHERE id = ?').get(serviceId)) {
    throw httpError(400, 'That service no longer exists');
  }
  db.prepare(
    `INSERT INTO patch_tests (client_id, service_id, tested_on, result, product, note, recorded_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(params.id, serviceId, b.tested_on, b.result === 'fail' ? 'fail' : 'pass',
    str(b.product, 200), str(b.note, 1000), str(user?.name, 100));
  return safetyRecord(params.id);
});

/**
 * Deleting a patch test.
 *
 * Allowed, because the alternative is a salon stuck with a row somebody typed
 * the wrong date into and no way to correct it. But a FAILED test is the one
 * record that exists for a moment nobody wants to be in, so removing one is
 * deliberately harder: it has to be named explicitly.
 */
route('DELETE', '/api/patch-tests/:id', async ({ params, query }) => {
  const row = db.prepare('SELECT * FROM patch_tests WHERE id = ?').get(params.id);
  if (!row) throw httpError(404, 'Patch test not found');
  if (row.result === 'fail' && query.get('confirm') !== 'remove-reaction') {
    throw httpError(409, 'This is a record of a reaction. Removing it needs to be confirmed.');
  }
  db.prepare('DELETE FROM patch_tests WHERE id = ?').run(params.id);
  return safetyRecord(row.client_id);
});

/** Consent taken in the salon — over the phone, or on a walk-in. */
route('POST', '/api/clients/:id/consents', async ({ req, params, user }) => {
  const client = db.prepare('SELECT id FROM clients WHERE id = ?').get(params.id);
  if (!client) throw httpError(404, 'Client not found');
  const b = checkBody(await readJson(req), {
    service_id: s.num({ required: true }), typed_name: s.str(200, { required: true }),
    appointment_id: s.num(),
  });
  const svc = db.prepare('SELECT id, name FROM services WHERE id = ?').get(b.service_id);
  if (!svc) throw httpError(404, 'Service not found');
  const req_ = db.prepare(
    "SELECT consent_text FROM service_requirements WHERE service_id = ? AND kind = 'consent'"
  ).get(svc.id);
  const text = str(req_?.consent_text, 4000);
  // The wording is copied from the requirement as it stands right now, never
  // typed in here. A consent whose words came from the same box as the name
  // records nothing.
  if (!text) throw httpError(400, `${svc.name} has no consent wording set`);
  recordConsent({
    clientId: params.id,
    appointmentId: Number(b.appointment_id) || null,
    serviceId: svc.id, serviceName: svc.name, body: text,
    typedName: str(b.typed_name, 200),
    takenBy: str(user?.name, 100) || 'staff',
  });
  return safetyRecord(params.id);
});

/**
 * A before/after photo.
 *
 * Capped hard, and the cap is checked on the DECODED bytes rather than on the
 * data URI — base64 is a third larger than what it encodes, so a limit applied
 * to the string would let a third more through than it claims to.
 */
route('POST', '/api/appointments/:id/photos', async ({ req, params }) => {
  const appt = db.prepare('SELECT id, client_id FROM appointments WHERE id = ?').get(params.id);
  if (!appt) throw httpError(404, 'Appointment not found');
  if (!appt.client_id) throw httpError(400, 'This appointment has no client on it');
  const b = checkBody(await readJson(req), {
    image: s.str(1_200_000, { required: true }), kind: s.oneOf(['before', 'after']), note: s.str(500),
  });
  if (!isImageDataUri(b.image)) throw httpError(400, 'That does not look like an image');
  const bytes = dataUriBytes(b.image);
  if (bytes > PHOTO_MAX_BYTES) {
    throw httpError(413, `Photos are capped at ${Math.round(PHOTO_MAX_BYTES / 1024)} KB each `
      + `so they cannot fill the disk. This one is ${Math.round(bytes / 1024)} KB.`);
  }
  const already = db.prepare('SELECT COUNT(*) AS n FROM treatment_photos WHERE appointment_id = ?').get(params.id).n;
  if (already >= PHOTO_MAX_PER_APPOINTMENT) {
    throw httpError(409, `That is ${PHOTO_MAX_PER_APPOINTMENT} photos on this appointment — the most it holds.`);
  }
  db.prepare(
    'INSERT INTO treatment_photos (client_id, appointment_id, kind, image, note, bytes) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(appt.client_id, appt.id, b.kind === 'before' ? 'before' : 'after', b.image, str(b.note, 500), bytes);
  return { ok: true, photos: photosForAppointment(appt.id) };
});

route('GET', '/api/appointments/:id/photos', async ({ params }) => photosForAppointment(params.id));

/** The image itself, separately from the list — so a record with twenty photos
 *  is not twenty megabytes of JSON before anything appears on screen. */
route('GET', '/api/photos/:id', async ({ params }) => {
  const row = db.prepare('SELECT * FROM treatment_photos WHERE id = ?').get(params.id);
  if (!row) throw httpError(404, 'Photo not found');
  return row;
});

route('DELETE', '/api/photos/:id', async ({ params }) => {
  const row = db.prepare('SELECT id FROM treatment_photos WHERE id = ?').get(params.id);
  if (!row) throw httpError(404, 'Photo not found');
  db.prepare('DELETE FROM treatment_photos WHERE id = ?').run(params.id);
  return { ok: true };
});

/**
 * The whole of one client's record, as a single printable page.
 *
 * The reason this exists is a claim. When an insurer or a solicitor asks what
 * the salon holds, the answer has to be one document handed over in a minute —
 * not an owner reading dates off a screen into an email at eleven at night. So
 * it is plain HTML with the photos embedded: no scripts, no fonts to fetch,
 * nothing that stops working when it is saved to a disk, printed to PDF, or
 * opened in five years by somebody who has never heard of Kairo.
 *
 * Signed the same way the ICS file is, and openable in a new tab, because a
 * fetch() cannot hand a person a document to print.
 */
route('GET', '/api/clients/:id/record', async ({ res, params }) => {
  const client = db.prepare('SELECT * FROM clients WHERE id = ?').get(params.id);
  if (!client) throw httpError(404, 'Client not found');
  const rec = safetyRecord(params.id);
  const photos = db.prepare(
    'SELECT * FROM treatment_photos WHERE client_id = ? ORDER BY created_at, id'
  ).all(params.id);
  const appts = db.prepare(
    `SELECT a.date, a.start_min, a.status, a.notes,
            COALESCE(st.name, '') AS staff_name,
            (SELECT GROUP_CONCAT(sv.name, ' + ') FROM appointment_services aps
               JOIN services sv ON sv.id = aps.service_id
              WHERE aps.appointment_id = a.id) AS services
       FROM appointments a LEFT JOIN staff st ON st.id = a.staff_id
      WHERE a.client_id = ? ORDER BY a.date DESC, a.start_min DESC`
  ).all(params.id);

  const biz = getSetting('business_name', 'This business');
  const name = `${client.first_name}${client.last_name ? ` ${client.last_name}` : ''}`;
  const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const row = (k, v) => (v ? `<tr><th>${escHtml(k)}</th><td>${escHtml(v)}</td></tr>` : '');
  const sect = (t, inner) => `<h2>${escHtml(t)}</h2>${inner || '<p class="none">Nothing recorded.</p>'}`;

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escHtml(name)} — treatment record</title>
<style>
  body { font:14px/1.6 ui-sans-serif,-apple-system,"Segoe UI",Roboto,sans-serif; color:#111; background:#fff;
         margin:0 auto; padding:32px 28px; max-width:52rem; }
  h1 { font-size:22px; margin:0 0 2px; }
  h2 { font-size:15px; text-transform:uppercase; letter-spacing:.06em; color:#555;
       margin:28px 0 8px; border-bottom:1px solid #ddd; padding-bottom:5px; }
  .sub { color:#666; margin:0 0 18px; }
  table { border-collapse:collapse; width:100%; margin:0 0 8px; }
  th, td { text-align:left; vertical-align:top; padding:5px 10px 5px 0; border-bottom:1px solid #eee; }
  th { width:11rem; font-weight:600; color:#444; }
  .none { color:#888; margin:4px 0 0; }
  .fail { color:#a11; font-weight:700; }
  .consent { border:1px solid #ddd; border-radius:6px; padding:12px 14px; margin:0 0 10px; }
  .consent .words { white-space:pre-wrap; background:#fafafa; padding:10px; border-radius:4px; margin:8px 0 0; }
  .photos { display:flex; flex-wrap:wrap; gap:12px; }
  .photos figure { margin:0; width:220px; }
  .photos img { width:100%; border:1px solid #ddd; border-radius:6px; }
  .photos figcaption { font-size:12px; color:#666; margin-top:4px; }
  .note { border:1px solid #d8d8d8; background:#fbfbfb; border-radius:6px; padding:12px 14px; margin:22px 0 0;
          font-size:12.5px; color:#444; }
  @media print { body { padding:0; max-width:none; } .note { break-inside:avoid; } }
</style></head><body>
<h1>${escHtml(name)}</h1>
<p class="sub">Treatment record held by ${escHtml(biz)} · printed ${escHtml(bizStamp())}</p>

${sect('Client', `<table>
  ${row('Name', name)}${row('Phone', client.phone)}${row('Email', client.email)}
  ${row('Client since', client.created_at)}${row('General notes', client.notes)}
</table>`)}

${sect('Safety record', (() => {
    const f = rec.flags;
    const body = `${row('Pregnant / breastfeeding', f.pregnant ? 'Yes' : '')}`
      + `${row('Known allergies', f.allergies)}${row('Medications', f.medications)}`
      + `${row('Conditions', f.conditions)}${row('Notes', f.notes)}`
      + `${row('Last updated', f.updated_at ? `${f.updated_at}${f.updated_by ? ` by ${f.updated_by}` : ''}` : '')}`;
    return body ? `<table>${body}</table>` : '';
  })())}

${sect('Patch tests', rec.patch_tests.length ? `<table>
  <tr><th>Date</th><td><b>Result</b> · service · product · recorded by</td></tr>
  ${rec.patch_tests.map((t) => `<tr><th>${escHtml(t.tested_on)}</th><td>`
    + `<span class="${t.result === 'fail' ? 'fail' : ''}">${t.result === 'fail' ? 'REACTION' : 'Pass'}</span>`
    + `${t.service_name ? ` · ${escHtml(t.service_name)}` : ' · all services'}`
    + `${t.product ? ` · ${escHtml(t.product)}` : ''}`
    + `${t.recorded_by ? ` · ${escHtml(t.recorded_by)}` : ''}`
    + `${t.note ? `<br>${escHtml(t.note)}` : ''}</td></tr>`).join('')}
</table>` : '')}

${sect('Consents', rec.consents.map((c) => `<div class="consent">
  <b>${escHtml(c.service_name || 'Service')}</b> — agreed by ${escHtml(c.typed_name)} on ${escHtml(c.agreed_at)}
  ${c.taken_by ? ` (recorded: ${escHtml(c.taken_by)})` : ''}
  <div class="words">${escHtml(c.body)}</div>
</div>`).join(''))}

${sect('Appointment history', appts.length ? `<table>
  ${appts.map((a) => `<tr><th>${escHtml(a.date)} ${escHtml(hhmm(a.start_min))}</th><td>`
    + `${escHtml(a.services || '—')}${a.staff_name ? ` · ${escHtml(a.staff_name)}` : ''} · ${escHtml(a.status)}`
    + `${a.notes ? `<br>${escHtml(a.notes)}` : ''}</td></tr>`).join('')}
</table>` : '')}

${sect('Photos', photos.length ? `<div class="photos">${photos.map((p) => `<figure>
  <img src="${escHtml(p.image)}" alt="">
  <figcaption>${escHtml(p.kind)} · ${escHtml(String(p.created_at).slice(0, 10))}${p.note ? ` · ${escHtml(p.note)}` : ''}</figcaption>
</figure>`).join('')}</div>` : '')}

<p class="note"><b>About this document.</b> It is a copy of what ${escHtml(biz)} has recorded
in its booking system, printed on the date shown above. Consents were agreed by a name typed
into a form and are recorded with the exact wording shown and the time it was agreed — that is
a record of consent, not a witnessed signature. This system stores these records; it does not
assess whether any treatment was safe for this person.</p>
</body></html>`;
  sendText(res, 200, html, 'text/html; charset=utf-8');
});

function photosForAppointment(apptId) {
  return {
    photos: db.prepare(
      'SELECT id, kind, note, bytes, created_at FROM treatment_photos WHERE appointment_id = ? ORDER BY id'
    ).all(apptId),
    max_bytes: PHOTO_MAX_BYTES, max_edge: PHOTO_MAX_EDGE, max_per_appointment: PHOTO_MAX_PER_APPOINTMENT,
  };
}

// ---------------------------------------------------------------------------
// Appointments
// ---------------------------------------------------------------------------

const APPT_SELECT = `
  SELECT a.*,
    c.first_name || CASE WHEN c.last_name != '' THEN ' ' || c.last_name ELSE '' END AS client_name,
    c.phone AS client_phone, c.email AS client_email,
    -- The client's standing notes (allergies, colour formulas, preferences) so
    -- the calendar can surface them before the appointment starts. Owner-only.
    c.notes AS client_notes,
    s.name AS staff_name, s.color AS staff_color,
    sv.name AS service_name, sv.price_cents AS service_price_cents,
    (SELECT group_concat(nm, ' + ') FROM (
       SELECT sv2.name AS nm FROM appointment_services aps
       JOIN services sv2 ON sv2.id = aps.service_id
       WHERE aps.appointment_id = a.id ORDER BY aps.sort_order, aps.id
     )) AS services_summary,
    (SELECT group_concat(sid) FROM (
       SELECT aps.service_id AS sid FROM appointment_services aps
       WHERE aps.appointment_id = a.id ORDER BY aps.sort_order, aps.id
     )) AS service_ids_csv,
    (SELECT COUNT(*) FROM appointment_services aps WHERE aps.appointment_id = a.id) AS service_count,
    (SELECT i.id FROM invoices i WHERE i.appointment_id = a.id AND i.status != 'void' LIMIT 1) AS invoice_id
  FROM appointments a
  LEFT JOIN clients c ON c.id = a.client_id
  LEFT JOIN staff s ON s.id = a.staff_id
  LEFT JOIN services sv ON sv.id = a.service_id`;

/** Full ordered service list for an appointment (with pricing/duration). */
function apptServiceRows(apptId) {
  return db.prepare(
    `SELECT sv.id, sv.name, sv.price_cents, sv.price_type, sv.duration_min
     FROM appointment_services aps JOIN services sv ON sv.id = aps.service_id
     WHERE aps.appointment_id = ? ORDER BY aps.sort_order, aps.id`
  ).all(apptId);
}

/** Replace an appointment's service list with the given ordered ids. */
function setApptServices(apptId, serviceIds) {
  // A service that stays on the visit keeps what it was booked as; only a newly
  // added one is read from the menu as it is now. Editing an old visit's time
  // or notes must not reprice what the client had done.
  const kept = new Map(db.prepare(
    'SELECT service_id, svc_name, price_cents, price_type, duration_min FROM appointment_services WHERE appointment_id = ?'
  ).all(apptId).filter((r) => r.svc_name).map((r) => [r.service_id, r]));
  const menu = db.prepare('SELECT name AS svc_name, price_cents, price_type, duration_min FROM services WHERE id = ?');
  db.prepare('DELETE FROM appointment_services WHERE appointment_id = ?').run(apptId);
  const ins = db.prepare(`INSERT INTO appointment_services (appointment_id, service_id, sort_order, svc_name, price_cents, price_type, duration_min)
                          VALUES (?, ?, ?, ?, ?, ?, ?)`);
  serviceIds.forEach((sid, i) => {
    const snap = kept.get(sid) || menu.get(sid) || { svc_name: '', price_cents: null, price_type: '', duration_min: null };
    ins.run(apptId, sid, i, snap.svc_name || '', snap.price_cents ?? null, snap.price_type || '', snap.duration_min ?? null);
  });
}

/**
 * Resolve a validated list of services from a request body. Accepts a
 * `service_ids` array (multi-service) or falls back to a single `service_id`.
 * Returns { ids:[], services:[], primaryId, totalDuration } — ids/services in
 * booking order, primaryId the first (kept on appointments.service_id).
 */
function resolveServices(body, { required = false, allowInactive = false } = {}) {
  let ids = [];
  if (Array.isArray(body.service_ids) && body.service_ids.length) {
    ids = body.service_ids.map((v) => Number(v)).filter(Boolean);
  } else if (body.service_id) {
    ids = [Number(body.service_id)];
  }
  const services = [];
  for (const id of ids) {
    const svc = allowInactive
      ? db.prepare('SELECT * FROM services WHERE id = ?').get(id)
      : db.prepare('SELECT * FROM services WHERE id = ? AND active = 1').get(id);
    if (!svc) throw httpError(400, 'One of the chosen services is unavailable');
    services.push(svc);
  }
  if (required && !services.length) throw httpError(400, 'Choose at least one service');
  return {
    ids: services.map((s) => s.id),
    services,
    primaryId: services[0]?.id || null,
    totalDuration: services.reduce((sum, s) => sum + s.duration_min, 0),
  };
}

route('GET', '/api/appointments', async ({ query }) => {
  const from = query.get('from'), to = query.get('to');
  const conds = [], args = [];
  if (isDateStr(from)) { conds.push('a.date >= ?'); args.push(from); }
  if (isDateStr(to)) { conds.push('a.date <= ?'); args.push(to); }
  const staffId = Number(query.get('staff_id'));
  if (staffId) { conds.push('a.staff_id = ?'); args.push(staffId); }
  const status = query.get('status');
  if (status && APPT_STATUSES.has(status)) { conds.push('a.status = ?'); args.push(status); }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  return db.prepare(`${APPT_SELECT} ${where} ORDER BY a.date, a.start_min LIMIT 2000`).all(...args);
});

function findConflict(staffId, date, startMin, endMin, excludeId = 0) {
  return db.prepare(
    `${APPT_SELECT}
     WHERE a.staff_id = ? AND a.date = ? AND a.id != ?
       AND a.status NOT IN ('cancelled', 'no_show')
       AND a.start_min < ? AND a.end_min > ?
     LIMIT 1`
  ).get(staffId, date, excludeId, endMin, startMin);
}

// ---------------------------------------------------------------------------
// Blocked time — owner-only periods that online booking must skip
// ---------------------------------------------------------------------------

/** Blocks covering one staff member on one date (a NULL staff_id = whole team). */
function blocksFor(staffId, date) {
  return db.prepare(
    'SELECT start_min, end_min FROM time_blocks WHERE date = ? AND (staff_id IS NULL OR staff_id = ?)'
  ).all(date, staffId);
}

/** The first block a proposed appointment would run into, if any. */
function findBlockConflict(staffId, date, startMin, endMin) {
  return db.prepare(
    `SELECT * FROM time_blocks
     WHERE date = ? AND (staff_id IS NULL OR staff_id = ?)
       AND start_min < ? AND end_min > ?
     LIMIT 1`
  ).get(date, staffId, endMin, startMin);
}

const BLOCK_SCHEMA = {
  staff_id: s.num(), date: s.str(10, { required: true }),
  start_min: s.num({ min: 0, max: 1439, required: true }),
  end_min: s.num({ min: 1, max: 1440, required: true }),
  reason: s.str(500),
};

async function blockBody(req) {
  const b = checkBody(await readJson(req), BLOCK_SCHEMA);
  if (!isDateStr(b.date)) throw httpError(400, 'Date must be YYYY-MM-DD');
  const start = clampInt(b.start_min, 0, 1439, NaN);
  const end = clampInt(b.end_min, 1, 1440, NaN);
  if (Number.isNaN(start) || Number.isNaN(end)) throw httpError(400, 'Start and end times are required');
  if (end <= start) throw httpError(400, 'The end time must be after the start time');
  // staff_id 0 / missing = every team member.
  const staffId = Number(b.staff_id) || 0;
  if (staffId && !db.prepare('SELECT id FROM staff WHERE id = ?').get(staffId)) throw httpError(400, 'Unknown team member');
  return [staffId || null, b.date, start, end, str(b.reason, 500)];
}

route('GET', '/api/time-blocks', async ({ query }) => {
  const from = query.get('from'), to = query.get('to');
  const conds = [], args = [];
  if (isDateStr(from)) { conds.push('b.date >= ?'); args.push(from); }
  if (isDateStr(to)) { conds.push('b.date <= ?'); args.push(to); }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  return db.prepare(
    `SELECT b.*, st.name AS staff_name FROM time_blocks b
     LEFT JOIN staff st ON st.id = b.staff_id
     ${where} ORDER BY b.date, b.start_min LIMIT 2000`
  ).all(...args);
});

route('POST', '/api/time-blocks', async ({ req }) => {
  const fields = await blockBody(req);
  const info = db.prepare(
    'INSERT INTO time_blocks (staff_id, date, start_min, end_min, reason) VALUES (?, ?, ?, ?, ?)'
  ).run(...fields);
  return db.prepare('SELECT * FROM time_blocks WHERE id = ?').get(info.lastInsertRowid);
});

// Busy time read from someone's own calendar is replaced on every read, so an
// edit here would silently come undone. Say so instead.
function refuseImported(id) {
  const b = db.prepare('SELECT source FROM time_blocks WHERE id = ?').get(id);
  if (b?.source === 'gcal') {
    throw httpError(409, 'This busy time comes from Google Calendar. Change it there, or turn the link off on the Team page.');
  }
  return b;
}

route('PUT', '/api/time-blocks/:id', async ({ req, params }) => {
  if (!refuseImported(params.id)) throw httpError(404, 'Block not found');
  db.prepare(
    'UPDATE time_blocks SET staff_id = ?, date = ?, start_min = ?, end_min = ?, reason = ? WHERE id = ?'
  ).run(...(await blockBody(req)), params.id);
  return db.prepare('SELECT * FROM time_blocks WHERE id = ?').get(params.id);
});

route('DELETE', '/api/time-blocks/:id', async ({ params }) => {
  refuseImported(params.id);
  db.prepare('DELETE FROM time_blocks WHERE id = ?').run(params.id);
  return { ok: true };
});

async function apptBody(req) {
  const b = checkBody(await readJson(req), APPT_SCHEMA);
  const staffId = Number(b.staff_id);
  if (!db.prepare('SELECT id FROM staff WHERE id = ?').get(staffId)) throw httpError(400, 'Choose a staff member');
  if (!isDateStr(b.date)) throw httpError(400, 'Date must be YYYY-MM-DD');
  const start = clampInt(b.start_min, 0, 1439, NaN);
  if (Number.isNaN(start)) throw httpError(400, 'Start time is required');

  // Multi-service: `service_ids` (ordered) wins; else the legacy `service_id`.
  // The first is stored as the appointment's primary service for back-compat.
  // `serviceIds === null` means the caller didn't send a service list at all
  // (e.g. a drag/resize) — leave the existing services untouched in that case.
  const svc = resolveServices(b, { allowInactive: true });
  const sentServices = Array.isArray(b.service_ids) || b.service_id != null;
  const serviceId = svc.primaryId;
  let end = clampInt(b.end_min, start + 5, 1440, NaN);
  if (Number.isNaN(end)) end = start + (svc.totalDuration || 30);

  let clientId = Number(b.client_id) || null;
  if (!clientId && b.new_client && str(b.new_client.first_name)) {
    const info = db.prepare('INSERT INTO clients (first_name, last_name, email, phone) VALUES (?, ?, ?, ?)')
      .run(str(b.new_client.first_name, 100), str(b.new_client.last_name, 100),
           str(b.new_client.email, 200).toLowerCase(), str(b.new_client.phone, 50));
    clientId = Number(info.lastInsertRowid);
  }

  const status = APPT_STATUSES.has(b.status) ? b.status : 'booked';
  return { b, staffId, date: b.date, start, end, serviceId, serviceIds: svc.ids, sentServices, clientId, status, notes: str(b.notes, 2000) };
}

route('POST', '/api/appointments', async ({ req }) => {
  const a = await apptBody(req);
  const conflict = findConflict(a.staffId, a.date, a.start, a.end);
  if (conflict && !a.b.force) {
    throw Object.assign(httpError(409, 'This time overlaps another appointment'), { data: { conflict } });
  }
  const block = findBlockConflict(a.staffId, a.date, a.start, a.end);
  if (block && !a.b.force) {
    throw Object.assign(httpError(409, 'This time is blocked out'), { data: { block } });
  }
  // A slot already promised to somebody in a consultation. Overridable like
  // every other conflict here — the owner may well be booking the very person
  // the invite was for — but never silent, because the alternative is sending
  // a link and then taking the slot back without noticing.
  const held = invites.heldConflict(a.staffId, a.date, a.start, a.end);
  if (held && !a.b.force) {
    throw Object.assign(httpError(409, 'A booking link you sent is holding this time'), {
      data: { invite: { id: held.id, client_name: held.client_name, status: held.status } },
    });
  }
  // A client's request waiting on the owner's answer. Overridable, never silent.
  const asked = requests.heldConflict(a.staffId, a.date, a.start, a.end);
  if (asked && !a.b.force) {
    throw Object.assign(httpError(409, 'A booking request is holding this time'), {
      data: {
        request: { id: asked.id },
        conflict: { client_name: `${asked.first_name || 'Someone'} (booking request)`, start_min: asked.start_min },
      },
    });
  }
  const info = db.prepare(
    `INSERT INTO appointments (client_id, staff_id, service_id, date, start_min, end_min, status, notes, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'staff')`
  ).run(a.clientId, a.staffId, a.serviceId, a.date, a.start, a.end, a.status, a.notes);
  const apptId = Number(info.lastInsertRowid);
  if (a.serviceIds.length) setApptServices(apptId, a.serviceIds);
  carryNoteToClient(a.clientId, a.notes, a.date);
  // The owner decides whether this booking is announced. Booking someone in
  // while they're standing at the counter doesn't need an email a second later,
  // and one made from a phone call might be better confirmed by text. The
  // reminder is a standing setting and is scheduled either way.
  const tell = a.b.notify_client !== false;
  queueAppointmentMessages(apptId, { confirmation: tell, reminder: true, channels: chosenChannel(a.b), message: a.b.client_message || '' });
  processQueue().catch(() => {});
  return {
    ...db.prepare(`${APPT_SELECT} WHERE a.id = ?`).get(apptId),
    client_notified: tell && countMessages(apptId, 'confirmation') > 0,
  };
});

/** How many messages of a kind exist for an appointment — "was it really sent?" */
function countMessages(apptId, kind, since = 0) {
  return db.prepare(
    'SELECT COUNT(*) AS n FROM messages WHERE appointment_id = ? AND kind = ? AND id > ?'
  ).get(apptId, kind, since).n;
}

/**
 * Carry an appointment's note onto the client's own record.
 *
 * A note written on the booking ("wants to go shorter next time", "reacted to
 * the toner") is about the person, not the hour — but it was only ever visible
 * on that one appointment, so by the next visit it was effectively lost. This
 * appends it to their profile, dated by the visit it came from, so it turns up
 * on every future booking with them.
 *
 * Only ever adds. The same note re-sent by a drag, a resize or an edit is
 * matched and skipped, so a note cannot accumulate copies of itself. The
 * client's own notes field is never rewritten or reordered — anything the owner
 * typed there by hand stays exactly where they put it.
 */
const CLIENT_NOTES_CAP = 2000;

function carryNoteToClient(clientId, note, whenDate) {
  const text = str(note, 500).trim();
  if (!clientId || !text) return false;
  const client = db.prepare('SELECT notes FROM clients WHERE id = ?').get(clientId);
  if (!client) return false;
  const existing = String(client.notes || '');
  // Already carried across (or the owner typed the same thing themselves).
  if (existing.includes(text)) return false;

  const stamp = isDateStr(whenDate)
    ? new Date(`${whenDate}T12:00:00`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })
    : '';
  const line = stamp ? `${stamp} — ${text}` : text;
  const merged = existing ? `${existing}\n${line}` : line;
  if (merged.length > CLIENT_NOTES_CAP) {
    // Keep the newest notes: drop whole lines off the front until it fits, so
    // the field never silently truncates mid-sentence.
    const lines = merged.split('\n');
    while (lines.length > 1 && lines.join('\n').length > CLIENT_NOTES_CAP) lines.shift();
    db.prepare('UPDATE clients SET notes = ? WHERE id = ?').run(lines.join('\n').slice(-CLIENT_NOTES_CAP), clientId);
  } else {
    db.prepare('UPDATE clients SET notes = ? WHERE id = ?').run(merged, clientId);
  }
  return true;
}

route('PUT', '/api/appointments/:id', async ({ req, params }) => {
  const before = db.prepare('SELECT * FROM appointments WHERE id = ?').get(params.id);
  if (!before) throw httpError(404, 'Appointment not found');
  const a = await apptBody(req);
  // Same team member, same day, same start: the booking hasn't moved, it has
  // only got longer — usually a service added on top. That is one client's
  // visit growing, not a second booking, so it saves without the double-booking
  // question. What it now runs into is reported back for the owner to see.
  const sameSlot = before.staff_id === a.staffId && before.date === a.date && before.start_min === a.start;
  const conflict = findConflict(a.staffId, a.date, a.start, a.end, params.id);
  if (conflict && !a.b.force && !sameSlot) {
    throw Object.assign(httpError(409, 'This time overlaps another appointment'), { data: { conflict } });
  }
  const block = findBlockConflict(a.staffId, a.date, a.start, a.end);
  if (block && !a.b.force && !sameSlot) {
    throw Object.assign(httpError(409, 'This time is blocked out'), { data: { block } });
  }
  // Only overwrite the service list when the caller sent one. A drag/resize
  // sends just the primary service_id (or none), so we keep the existing
  // multi-service rows intact rather than flattening them to one.
  const serviceId = a.sentServices ? a.serviceId : before.service_id;
  // Same rule for the client: a request that never mentions client_id (a
  // drag, a resize, a status nudge from the app) keeps the person on the
  // booking. Only an explicit null — the editor's "walk-in" — clears it.
  // Without this a move silently orphaned the appointment, and with no client
  // there was nobody to re-queue the reminder or the "your appointment has
  // moved" message for. Found by the test harness, 2026-09-05.
  const clientId = ('client_id' in a.b || a.b.new_client) ? a.clientId : before.client_id;
  // Setting Status to Cancelled in the editor IS a cancellation, so it takes
  // the same path as the Cancel button — including the owner's choice about
  // whether the client hears about it, and the undo window that follows.
  //
  // The status is deliberately left alone in this write: cancelAppointment
  // reads the row to work out what the booking is coming FROM. Writing
  // 'cancelled' here first made it find a booking that was already cancelled,
  // so it returned early and nobody — client or owner — was ever told.
  const cancelling = a.status === 'cancelled' && before.status !== 'cancelled';
  db.prepare(
    `UPDATE appointments SET client_id = ?, staff_id = ?, service_id = ?, date = ?, start_min = ?, end_min = ?, status = ?, notes = ?
     WHERE id = ?`
  ).run(clientId, a.staffId, serviceId, a.date, a.start, a.end,
    cancelling ? before.status : a.status, a.notes, params.id);
  if (Array.isArray(a.b.service_ids)) {
    setApptServices(params.id, a.serviceIds);
    billNewServices(params.id);
  }
  carryNoteToClient(clientId, a.notes, a.date);
  if (cancelling) {
    return cancelAppointment(params.id, { by: 'owner', notifyClient: a.b.notify_client !== false });
  }
  // A move is the change a client most needs to hear about, and until now it
  // was the one nobody told them about: the reminder was re-queued for the new
  // time and that was all, so a client rung up and moved on the owner's say-so
  // was fine, but one moved quietly still had the old time in writing.
  const moved = before.date !== a.date || before.start_min !== a.start;
  let rescheduleSent = 0;
  if (['cancelled', 'no_show', 'completed'].includes(a.status)) {
    cancelQueuedMessages(params.id);
    if (a.status === 'completed' && before.status !== 'completed') queueReviewRequest(params.id);
  } else if (moved) {
    requeueAppointmentMessages(params.id); // rescheduled → fresh reminder
    if (a.b.notify_client !== false) {
      // After the requeue, which skips everything still pending — otherwise
      // this notice is swept away along with the stale reminder.
      rescheduleSent = queueRescheduleMessage(params.id, {
        from: { date: before.date, start_min: before.start_min },
        channels: chosenChannel(a.b),
      });
      processQueue().catch(() => {});
    }
  }
  return {
    ...db.prepare(`${APPT_SELECT} WHERE a.id = ?`).get(params.id),
    moved,
    client_notified: rescheduleSent > 0,
    runs_into: sameSlot && conflict ? { client_name: conflict.client_name, start_min: conflict.start_min } : null,
  };
});

route('PATCH', '/api/appointments/:id/status', async ({ req, params }) => {
  const b = checkBody(await readJson(req), {
    status: s.oneOf(['booked', 'confirmed', 'completed', 'cancelled', 'no_show'], { required: true }),
    notify_client: s.bool(),
  });
  const { status } = b;
  if (!APPT_STATUSES.has(status)) throw httpError(400, 'Invalid status');
  const before = db.prepare('SELECT status FROM appointments WHERE id = ?').get(params.id);
  if (status === 'cancelled' && before?.status !== 'cancelled') {
    const out = cancelAppointment(params.id, { by: 'owner', notifyClient: b.notify_client !== false });
    if (!out) throw httpError(404, 'Appointment not found');
    return out;
  }
  db.prepare('UPDATE appointments SET status = ? WHERE id = ?').run(status, params.id);
  if (['cancelled', 'no_show', 'completed'].includes(status)) {
    cancelQueuedMessages(params.id);
    if (status === 'completed' && before?.status !== 'completed') queueReviewRequest(params.id);
  }
  return db.prepare(`${APPT_SELECT} WHERE a.id = ?`).get(params.id);
});

/**
 * The one way an appointment gets cancelled — used by the owner's calendar, a
 * status change to "cancelled", and the client's own cancel link.
 *
 * Cancelling and deleting were separate actions doing practically the same
 * job, except deleting threw away the history and told nobody. Now there is a
 * single path: the booking stays on record marked cancelled, its pending
 * reminders are dropped, both sides are emailed, and the slot is immediately
 * bookable again — availability already ignores cancelled bookings, so the
 * time reopens the moment this runs.
 *
 * Returns null if there was nothing to cancel, so callers can 404 honestly.
 */
/**
 * How long the client's cancellation message is held back when the OWNER
 * cancels, so an undo can catch it before it goes.
 *
 * Cancelling is one tap next to a diary full of other taps, and the message it
 * sends cannot be recalled once a client has read it. Holding it briefly costs
 * the client nothing — they hear a minute later — and turns a misfire from an
 * apologetic phone call into a button. A client who cancels themselves is never
 * held: they asked for it and want the receipt now.
 *
 * Two minutes, not one, because the queue's send_after is stored to the minute:
 * a 60-second hold applied at 10:30:59 lands on "10:31" and goes out a second
 * later. At 120 the worst case is still just over a minute of cover, which is
 * comfortably longer than the undo is offered for.
 */
const CANCEL_HOLD_SECONDS = 120;

function cancelAppointment(id, { by = 'owner', reason = '', notifyClient = true, ownerAlert = true } = {}) {
  const a = db.prepare('SELECT id, status FROM appointments WHERE id = ?').get(id);
  if (!a) return null;
  const already = a.status === 'cancelled';
  const holdSeconds = by === 'client' ? 0 : CANCEL_HOLD_SECONDS;
  const lastMsgId = db.prepare('SELECT COALESCE(MAX(id), 0) AS m FROM messages').get().m;
  if (!already) {
    db.prepare(
      `UPDATE appointments SET status = 'cancelled', prev_status = ?, cancelled_at = ?,
         cancelled_by = ?, cancel_reason = ? WHERE id = ?`
    ).run(a.status, new Date().toISOString().slice(0, 19).replace('T', ' '),
      by === 'client' ? 'client' : 'owner', str(reason, 300), id);
    cancelQueuedMessages(id);          // no reminder for a visit that isn't happening
    // The owner's copy: the record of their own cancellation, sent now; a
    // client's, to the phone first (below); a move, nothing — the new booking
    // carries the news.
    queueCancellationMessages(id, { by, notifyClient, holdSeconds, notifyOwner: ownerAlert && by !== 'client' });
    // The slot is free again — tell anyone waiting for it. Deliberately after
    // the cancellation is committed and wrapped so it can never be the reason
    // an appointment fails to cancel: a broken waitlist must cost the owner an
    // offer, not the ability to cancel a booking.
    try {
      const full = db.prepare(
        `SELECT a.date, a.start_min, a.staff_id, a.service_id, sv.name AS service_name
         FROM appointments a LEFT JOIN services sv ON sv.id = a.service_id WHERE a.id = ?`
      ).get(id);
      if (full && full.date >= bizToday()) {
        offerFreedSlot({
          date: full.date, startMin: full.start_min, staffId: full.staff_id,
          serviceId: full.service_id, serviceName: full.service_name,
          skipClients: recentlyMessagedSet(),
        });
      }
    } catch (err) {
      console.error('waitlist offer failed (cancellation still went through):', err.message);
    }
    // The owner's phone. Never awaited and never able to throw: the booking is
    // already cancelled, and Apple being slow must not turn that into an error.
    if (ownerAlert && by === 'client') notifyOwnerOfCancellation(id).catch(() => {});
  }
  // Whether the client was actually told — counted, not assumed. Asking for a
  // message doesn't create a way to send one: a walk-in with no email or phone
  // gets nothing, and the owner must never be left thinking otherwise.
  const clientTold = db.prepare(
    "SELECT COUNT(*) AS n FROM messages WHERE appointment_id = ? AND kind = 'cancellation' AND id > ?"
  ).get(id, lastMsgId).n > 0;
  return {
    ...db.prepare(`${APPT_SELECT} WHERE a.id = ?`).get(id),
    already_cancelled: already,
    client_notified: clientTold,
    // How long the owner has to change their mind before the client is told.
    undo_seconds: already || !clientTold ? 0 : holdSeconds,
  };
}

/**
 * Put a cancelled appointment back exactly as it was.
 *
 * Two things have to be true for this to be safe, and both are checked rather
 * than assumed: the slot must still be free (the booking page reopened it the
 * moment it was cancelled, so a customer may have taken it), and we must be
 * honest about whether the client already heard. If the held message has gone
 * out, restoring the appointment quietly would leave the owner believing the
 * client still expects them.
 */
function undoCancellation(id) {
  const a = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id);
  if (!a) return null;
  if (a.status !== 'cancelled') throw httpError(400, 'That appointment is not cancelled');

  // Did anyone take the slot while it was free?
  const clash = db.prepare(
    `SELECT id FROM appointments WHERE staff_id = ? AND date = ? AND id != ?
       AND status NOT IN ('cancelled', 'no_show') AND start_min < ? AND end_min > ?`
  ).get(a.staff_id, a.date, a.id, a.end_min, a.start_min);
  if (clash) {
    throw httpError(409, 'That time has been booked by someone else since you cancelled — rebook it instead.');
  }

  // Held messages that haven't gone yet are dropped; anything already sent is
  // reported back so the owner knows to make a phone call.
  const pending = db.prepare(
    "SELECT COUNT(*) AS n FROM messages WHERE appointment_id = ? AND kind = 'cancellation' AND status = 'queued'"
  ).get(id).n;
  const alreadySent = db.prepare(
    "SELECT COUNT(*) AS n FROM messages WHERE appointment_id = ? AND kind = 'cancellation' AND status = 'sent'"
  ).get(id).n;

  db.prepare(
    `UPDATE appointments SET status = ?, prev_status = '', cancelled_at = '', cancelled_by = '', cancel_reason = ''
     WHERE id = ?`
  ).run(APPT_STATUSES.has(a.prev_status) && a.prev_status !== 'cancelled' ? a.prev_status : 'booked', id);

  requeueAppointmentMessages(id);      // the reminder comes back with it
  return {
    ...db.prepare(`${APPT_SELECT} WHERE a.id = ?`).get(id),
    restored: true,
    held_messages_stopped: pending,
    client_already_told: alreadySent > 0,
  };
}

// Kept as DELETE so existing callers keep working, but it cancels rather than
// erases: same outcome for the calendar, without losing the record or the
// chance to tell the client.
route('DELETE', '/api/appointments/:id', async ({ params, query }) => {
  // ?notify=0 for a quiet cancellation — a DELETE carries no body, so the
  // choice has to live in the query string.
  const out = cancelAppointment(params.id, { by: 'owner', notifyClient: query.get('notify') !== '0' });
  if (!out) throw httpError(404, 'Appointment not found');
  return { ok: true, cancelled: true, appointment: out };
});

// Undo an owner's cancellation. Deliberately a separate route rather than a
// status PATCH: it has to check the slot is still free and report what the
// client was already told, which a plain status change would skip.
route('POST', '/api/appointments/:id/undo-cancel', async ({ params }) => {
  const out = undoCancellation(params.id);
  if (!out) throw httpError(404, 'Appointment not found');
  processQueue().catch(() => {});
  return out;
});

route('POST', '/api/appointments/:id/cancel', async ({ req, params }) => {
  const b = checkBody(await readJson(req), { reason: s.str(300), notify_client: s.bool() });
  // Telling the client is the default; the owner opts out per cancellation
  // when they'd rather say it themselves.
  const out = cancelAppointment(params.id, {
    by: 'owner',
    reason: b.reason || '',
    notifyClient: b.notify_client !== false,   // schema guarantees a real boolean or absent
  });
  if (!out) throw httpError(404, 'Appointment not found');
  return out;
});

// The owner reminding a client of their booking by hand, from the calendar:
// "Bobby, you're in at 11". Any upcoming booking that isn't cancelled.
route('POST', '/api/appointments/:id/remind', async ({ req, params }) => {
  const b = checkBody(await readJson(req), { channel: s.oneOf(['email', 'sms', 'both']) });
  const appt = db.prepare('SELECT id, client_id, date, status FROM appointments WHERE id = ?').get(params.id);
  if (!appt) throw httpError(404, 'Appointment not found');
  if (!appt.client_id) throw httpError(400, 'This booking has no client to remind');
  if (!['booked', 'confirmed'].includes(appt.status)) throw httpError(400, 'Only upcoming bookings can be reminded');
  if (appt.date < bizToday()) throw httpError(400, 'This appointment has already been');
  const sent = queueReminderNow(appt.id, { channels: b.channel || '' });
  if (!sent) throw httpError(400, 'There is no email or mobile on file for this client');
  processQueue().catch(() => {});
  return { ok: true, sent };
});

// ---------------------------------------------------------------------------
// Messages (confirmations & reminders log)
// ---------------------------------------------------------------------------

route('GET', '/api/messages', async ({ query }) => {
  const conds = [], args = [];
  const status = query.get('status');
  if (status && ['queued', 'sent', 'failed', 'skipped'].includes(status)) {
    conds.push('m.status = ?'); args.push(status);
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  // led_to_cents / led_to_bookings: what this exact message produced. A left
  // join rather than a lookup per row, so the log stays one query however long
  // it gets. Cancelled bookings are excluded — a booking that was cancelled
  // recovered nothing, and counting it would flatter every campaign.
  return db.prepare(
    `SELECT m.*, c.first_name || CASE WHEN c.last_name != '' THEN ' ' || c.last_name ELSE '' END AS client_name,
            a.date AS appt_date, a.start_min AS appt_start,
            COALESCE(led.n, 0)     AS led_to_bookings,
            COALESCE(led.cents, 0) AS led_to_cents
     FROM messages m
     LEFT JOIN clients c ON c.id = m.client_id
     LEFT JOIN appointments a ON a.id = m.appointment_id
     LEFT JOIN (
       SELECT b.source_message_id AS mid, COUNT(*) AS n, COALESCE(SUM(sv.price_cents), 0) AS cents
         FROM appointments b
         LEFT JOIN services sv ON sv.id = b.service_id
        WHERE b.source_message_id IS NOT NULL AND b.status != 'cancelled'
        GROUP BY b.source_message_id
     ) led ON led.mid = m.id
     ${where} ORDER BY m.id DESC LIMIT 300`
  ).all(...args);
});

/**
 * Somebody started booking and stopped.
 *
 * Called from the booking page once they have typed a first name AND a way to
 * reach them — so arriving on the page records nobody, and the notice above the
 * button has already said their details are kept for a week if they don't
 * finish. The same switch controls the notice and this route: no notice, no
 * storing. The notice promises an upper bound, and for a first-timer the real
 * answer is better than the promise: nothing is stored at all.
 *
 * Deliberately forgiving: if this fails, the customer's booking must not. It
 * returns ok either way, and it never lets a bad field become an error the
 * customer sees — a stranger posting a service that doesn't exist would
 * otherwise trip the foreign key and turn a public endpoint into a 500.
 */
route('POST', '/api/public/booking-attempt', async ({ req }) => {
  // Nothing is stored unless the owner has actually switched the follow-up on.
  // Holding contact details for a feature that is off would be collecting data
  // for no purpose, which is the thing the privacy principles are about.
  if (!getAutomation('abandoned_booking')?.enabled) return { ok: true, stored: false };

  const b = await readJson(req).catch(() => null);
  if (!b) return { ok: true, stored: false };
  const first = str(b.first_name, 100);
  const email = str(b.email, 200).toLowerCase();
  const phone = str(b.phone, 50);
  if (!first || (!email && !phone)) return { ok: true, stored: false };

  // One open attempt per person — a customer who edits the form five times is
  // one interrupted booking, not five.
  db.prepare(
    `DELETE FROM booking_attempts
      WHERE converted = 0 AND ((email != '' AND email = ?) OR (phone != '' AND phone = ?))`
  ).run(email, phone);

  // Only for somebody already on the books, and nothing is kept for anyone
  // else. Two reasons that point the same way.
  //
  // A first-timer who typed a number into a form never agreed to be contacted,
  // and Kairo has nowhere to hang an unsubscribe token for a person who has no
  // record — so the one message would arrive with no way out of it, and under
  // the Spam Act that lands on the salon, not on us. And holding a stranger's
  // details for a message that is never going to be sent is collecting data for
  // no purpose, which is the whole thing the privacy principles are about.
  //
  // For an existing client this is clean: there is a business relationship, an
  // opt-out already on their record, and a follow-up they will recognise.
  const client = db.prepare(
    "SELECT id FROM clients WHERE (email != '' AND email = ?) OR (phone != '' AND phone = ?) LIMIT 1"
  ).get(email, phone);
  if (!client) return { ok: true, stored: false };

  // Checked rather than trusted: service_id carries a foreign key, so a value
  // naming no service would raise a constraint error on an endpoint anyone on
  // the internet can call. It is only context for the follow-up, so an unknown
  // one is simply dropped.
  const wanted = Number(b.service_id) || 0;
  const serviceId = wanted && db.prepare('SELECT id FROM services WHERE id = ?').get(wanted)
    ? wanted : null;

  db.prepare(
    `INSERT INTO booking_attempts (first_name, email, phone, service_id, date, start_min, client_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(first, email, phone, serviceId,
    isDateStr(b.date) ? b.date : '', Number.isInteger(b.start_min) ? b.start_min : null,
    client?.id || null);
  return { ok: true, stored: true };
}, { auth: false });

// ---------------------------------------------------------------------------
// Marketing automations
// ---------------------------------------------------------------------------

route('GET', '/api/automations', async () => ({
  automations: listAutomations(),
  // Email is free but Resend's free tier stops at 100 a day, so an owner
  // choosing "email" for a big list needs to know it will spread out.
  sent_today: db.prepare(
    "SELECT COUNT(*) AS n FROM automation_sends WHERE substr(created_at, 1, 10) = date('now')"
  ).get().n,
}));

route('PUT', '/api/automations/:kind', async ({ req, params }) => {
  const b = await readJson(req);
  // Switching one on is the locked part; switching one off is always allowed.
  if (b?.enabled) trialLock('marketing');
  return saveAutomation(params.kind, b);
});

/**
 * Who this would reach, before it is switched on.
 *
 * The same function the runner uses, so what an owner approves is what
 * actually happens. Nothing is queued — this only looks.
 */
route('GET', '/api/automations/:kind/preview', async ({ params }) => {
  const conf = getAutomation(params.kind);
  if (!conf) throw httpError(404, 'Unknown automation');
  const found = candidatesFor(params.kind, { limit: 25 });
  return {
    ...conf,
    ...found,
    // What one run would actually cost, at today's cap.
    cost: messageCost(conf.body, conf.channel,
      found.eligible.slice(0, conf.max_per_day).map((c) => ({ phone: c.phone }))),
    example: fillTokens(conf.body, {
      firstName: found.eligible[0]?.first_name || 'Sam',
      token: 'EXAMPLE',
      businessName: getSetting('business_name', ''),
    }),
  };
});

/** Run one now, rather than waiting for tomorrow morning. */
route('POST', '/api/automations/:kind/run', async ({ req, params }) => {
  trialLock('marketing');
  const b = await readJson(req).catch(() => ({}));
  return runAutomation(params.kind, { dryRun: b?.dry_run === true });
});

/**
 * Everything about where new clients come from, in one answer.
 *
 * Referrals and discovery are reported apart on purpose. "You saved $136 in
 * commission" is only true for clients a marketplace would actually have
 * introduced — a referral from an existing client would never have come through
 * one, and folding the two together makes a number that does not survive an
 * owner checking it.
 */
route('GET', '/api/growth', async ({ query }) => {
  const since = isDateStr(query.get('since')) ? query.get('since') : '';
  const cfg = referralSettings();
  const refs = referralSummary({ since });
  const heard = heardFromSummary({ since });

  // How the review requests are actually doing. Sent, opened, and gone through
  // to Google are three different numbers, and an owner chasing reviews needs
  // to know which step is losing people before they can fix anything.
  const reviewWhere = since ? 'AND a.date >= ?' : '';
  const reviewArgs = since ? [since] : [];
  const reviews = db.prepare(
    `SELECT COUNT(DISTINCT m.appointment_id) AS sent,
            SUM(CASE WHEN a.review_opened_at != '' THEN 1 ELSE 0 END) AS opened,
            SUM(CASE WHEN a.review_clicked_at != '' THEN 1 ELSE 0 END) AS clicked
       FROM messages m JOIN appointments a ON a.id = m.appointment_id
      WHERE m.kind = 'review_request' ${reviewWhere}`
  ).get(...reviewArgs);
  const left = db.prepare(
    `SELECT COUNT(*) AS n FROM reviews rv JOIN appointments a ON a.id = rv.appointment_id
      WHERE 1 = 1 ${reviewWhere}`
  ).get(...reviewArgs).n;

  return {
    since,
    // The switch lives beside the number it fills, so it is returned here
    // rather than making the page fetch settings separately to render one box.
    ask_heard_from: getSetting('ask_heard_from', '0') === '1',
    referral: { ...cfg, ...refs },
    heard,
    reviews: {
      sent: reviews.sent || 0,
      opened: reviews.opened || 0,
      clicked: reviews.clicked || 0,
      left,
      google_url_set: Boolean(getSetting('google_review_url', '')),
    },
  };
});

/**
 * The growth plan, as it stands for this business.
 *
 * Read-only and computed fresh: a step is done because the setting is on right
 * now, not because a row somewhere remembers it once was.
 */
route('GET', '/api/growth/plan', async () => growthPlan());

/**
 * Ticking a step that happens outside Kairo.
 *
 * Only the manual steps — claiming a Google listing, rebooking at the counter.
 * A step that checks itself may also be ticked, for an owner who did it another
 * way, but it can never be un-ticked into looking undone when the setting says
 * otherwise: growthPlan() ORs the two.
 */
route('PUT', '/api/growth/plan/:step', async ({ req, params }) => {
  const b = checkBody(await readJson(req), { done: s.bool() });
  const known = growthPlan().stages.some((st) => st.steps.some((x) => x.id === params.step));
  if (!known) throw httpError(404, 'No such step');
  setManualTick(params.step, !!b.done);
  return growthPlan();
});

/** What to post and what to send this month, worked out from the business. */
route('GET', '/api/growth/content', async () => ({
  facts: businessFacts({ today: bizToday() }),
  ideas: contentIdeas({ today: bizToday() }),
  calendar: contentCalendar({ today: bizToday() }),
}));

/**
 * Kai — one question, answered from the owner's own data.
 *
 * No model, no side effects. Every answer is a read, and every one of them
 * carries what Kai believes it matched, so the owner can see it guessed wrong
 * before they press anything. That is the whole safety model: a bar that acts
 * on a guess is one bad match away from cancelling the wrong Sarah.
 */
route('GET', '/api/ask', async ({ query }) => {
  trialLock('kai');
  const q = str(query.get('q'), 200);
  const last = kaiLastChange();
  // The bar shows "you can still undo that" for as long as there is something
  // to undo — the whole point of acting immediately is that taking it back has
  // to be as easy as asking for it.
  const undo = last ? { title: last.title, token: last.token, at: last.at } : null;
  if (!q) return { query: '', answers: [], suggestions: kaiSuggestions(), undo };
  return { ...kaiAsk(q, { today: bizToday() }), suggestions: kaiSuggestions(), undo };
});

/**
 * Do the change Kai offered — and only that one.
 *
 * The sentence is re-read HERE rather than the browser's copy of the plan being
 * trusted, so a crafted request cannot apply a change Kai never proposed: it
 * would have to be a sentence that genuinely means that change, which is the
 * same thing the owner would have seen on screen.
 *
 * The fingerprint covers both the settings the plan would write and the ones it
 * was built against. If the hours moved in another tab between the proposal and
 * the press, it no longer matches and this refuses — the plan on screen was
 * describing a world that has since changed, and applying it would silently
 * undo whatever happened in between.
 */
route('POST', '/api/ask/apply', async ({ req, user }) => {
  trialLock('kai');
  const b = checkBody(await readJson(req), {
    q: s.str(200, { required: true }),
    fingerprint: s.str(64, { required: true }),
  });
  const plan = kaiPlanFor(str(b.q, 200), str(b.fingerprint, 64), { today: bizToday() });
  if (!plan) {
    throw httpError(409, 'That change no longer matches your settings — ask again and check it.');
  }
  const undoToken = kaiApply(plan, { who: str(user?.name, 100) });
  return {
    ok: true, did: plan.title, said: plan.said, changes: plan.changes,
    warnings: plan.warnings, undo_token: undoToken, settings: appSettings(),
  };
});

/**
 * Say it, and it happens.
 *
 * The owner asked for an assistant rather than a form, so this does the thing
 * and reports back instead of proposing and waiting. What makes that safe is
 * not confidence, it is reversibility: every change here records the prior
 * value of exactly the keys it writes, and comes back with an undo token. See
 * the header of src/kai-actions.js for why do-then-undo beats confirm-before
 * for this particular kind of change.
 *
 * Where the sentence has two plausible readings Kai does NOT pick one. It
 * returns them and asks, because a salon quietly saying something different
 * from what its owner believes is not fixed by an undo nobody knew to press.
 */
route('POST', '/api/ask/do', async ({ req, user }) => {
  trialLock('kai');
  const b = checkBody(await readJson(req), {
    q: s.str(200, { required: true }),
    turn: s.num({ min: 0, max: 100000 }),
  });
  const q = str(b.q, 200);
  // Which exchange this is, so the opener rotates rather than repeating. Sent
  // by the panel; a caller that omits it simply always gets the first one.
  const turn = Number.isFinite(Number(b.turn)) ? Math.floor(Number(b.turn)) : 0;
  // `said` is the fact and never changes. `warm` is the same sentence with a
  // greeting on the front — see the header of src/kai-voice.js for why those
  // are two fields and not one.
  // Three renderings of one sentence, and they are not interchangeable:
  //   said   — the fact, the receipt, never touched.
  //   warm   — the same fact with a greeting in front of it, for the screen.
  //   speech — the same fact with its punctuation made sayable, for the voice.
  // See the header of src/kai-voice.js for why these are separate fields.
  const dress = (r) => ({
    ...r,
    warm: kaiSpeak(r.kind, r.said, turn),
    speech: kaiForSpeech(r.said),
  });

  if (kaiIsUndo(q)) {
    const undone = kaiUndo('');
    if (!undone) return dress({ ok: false, kind: 'nothing', said: "There's nothing to undo." });
    return dress({
      ok: true, kind: 'undone', said: undone.said,
      did: undone.title, undone_token: undone.token, settings: appSettings(),
    });
  }

  // A booking, filled in but never made.
  //
  // Read before the change catalogue, because "book Sarah in for a cut on
  // Friday" is about a person rather than a setting; and before navigation,
  // because it names a day and would otherwise be taken as a request to look at
  // one. Nothing here creates an appointment — see the header of
  // src/kai-booking.js for why that line is where it is.
  const bookings = kaiReadBooking(q, { today: bizToday() });
  if (bookings.length) {
    const { plan: ready, options: whichOne } = kaiDecide(bookings);
    if (!ready && whichOne.length) {
      return dress({
        ok: false, kind: 'ambiguous',
        said: 'More than one of them matches that name — which did you mean?',
        options: whichOne.map((p) => ({
          title: p.title, detail: p.detail, changes: p.changes,
          warnings: p.warnings, fingerprint: p.fingerprint, href: p.href,
        })),
      });
    }
    if (ready) {
      return dress({
        ok: true, kind: 'prepare', said: ready.said, did: ready.title,
        href: ready.href, date: ready.date, warnings: ready.warnings,
      });
    }
  }

  // Two things in one breath, done in order. Only taken when each half is a
  // real change on its own — see readCompound.
  const many = kaiCompound(q, { today: bizToday() });
  if (many) {
    const said = [
      ...many.done.map((p) => p.short || p.said),
      ...many.already,
    ].join(' ');
    return dress({
      ok: many.done.length > 0,
      kind: many.done.length ? 'done' : 'already',
      did: many.done.map((p) => p.title).join(' + '),
      said: said || 'There was nothing to change there.',
      changes: many.done.flatMap((p) => p.changes || []),
      warnings: [
        ...many.done.flatMap((p) => p.warnings || []),
        ...many.stuck.map((c) => `I couldn't work out what to do with “${c}”.`),
      ],
      undo_token: many.token || null,
      settings: appSettings(),
    });
  }

  const { plans, noops } = kaiReadActions(q, { today: bizToday() });
  const { plan, options } = kaiDecide(plans);

  if (!plan && options.length) {
    return dress({
      ok: false, kind: 'ambiguous',
      said: 'I could read that two ways — which did you mean?',
      options: options.map((p) => ({
        title: p.title, detail: p.detail, changes: p.changes,
        warnings: p.warnings, fingerprint: p.fingerprint,
      })),
    });
  }
  if (!plan) {
    // Understood, but there was nothing to do. Telling an owner that "close
    // Mondays" made no sense, when the truth is Monday is already closed, sends
    // them off rephrasing something that was right the first time.
    //
    // The first reading only: two capabilities can both find nothing to do —
    // "open Monday to Friday 9 to 5" is already-open and already-those-hours —
    // and saying it twice in different words reads like a stutter.
    if (noops.length) return dress({ ok: true, kind: 'already', said: noops[0] });

    // "How do I get more clients?" — a question with no setting in it, and no
    // destination either. Read BEFORE navigation, because the sentence names a
    // topic rather than a screen: "how do I get more clients" was being taken
    // as a request to open the Clients list, which is the one answer nobody
    // asking that question wants. The patterns are deliberately narrow — see
    // src/kai-growth.js — so "show me my clients" still navigates.
    const path = kaiGrowth(q);
    if (path) {
      return dress({
        ok: true, kind: 'pathway', said: path.said, did: path.title,
        href: path.href, steps: path.steps,
      });
    }

    // Nothing to change, so: somewhere to go? Read after a change and after a
    // growth question. A sentence that changes something is never a request to
    // visit the screen that would have changed it by hand.
    const nav = kaiNav(q, { today: bizToday() });
    if (nav) {
      return dress({
        ok: true, kind: 'went', said: nav.said, did: nav.title, href: nav.href,
        date: nav.date, warnings: nav.date ? [kaiClosedOn(nav.date)].filter(Boolean) : [],
      });
    }
    return dress({
      ok: false, kind: 'unknown',
      said: "I couldn't work out what to change there.",
    });
  }

  const undoToken = kaiApply(plan, { who: str(user?.name, 100) });
  return dress({
    ok: true, kind: 'done', did: plan.title, said: plan.said,
    changes: plan.changes, warnings: plan.warnings,
    undo_token: undoToken, settings: appSettings(),
  });
});

/** Put back the last change, or a named one. */
route('POST', '/api/ask/undo', async ({ req }) => {
  const b = checkBody(await readJson(req), { token: s.str(32) });
  const undone = kaiUndo(str(b.token, 32));
  if (!undone) throw httpError(409, "There's nothing to undo.");
  return { ok: true, said: undone.said, did: undone.title, settings: appSettings() };
});

// ---------------------------------------------------------------------------
// Kai, the agent — see src/kai-agent.js
// ---------------------------------------------------------------------------

/**
 * Run one owner action in-process, exactly as if the owner's own screen had
 * sent it: the same route, the same validation, the same side effects, as the
 * same signed-in user. Only routes in Kai's reference (src/kai-catalogue.js)
 * are reachable — the rest are refused here, not just left out of the prompt.
 */
function kaiInvokerFor(req, user) {
  const invoke = async ({ method, path: pathname, query = {}, body }) => {
    const r = routes.find((x) => x.method === method && x.regex.test(pathname));
    if (!r) return { status: 404, data: { error: 'Not found' } };
    const m = r.regex.exec(pathname);
    const params = {};
    r.names.forEach((n, i) => { params[n] = PARAM_PATTERN[n] ? m[i + 1] : Number(m[i + 1]); });
    const raw = body === undefined ? '' : JSON.stringify(body);
    const fake = Readable.from(raw ? [Buffer.from(raw)] : []);
    fake.method = method;
    fake.url = pathname;
    fake.headers = { ...req.headers, 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(raw)) };
    fake.socket = req.socket;
    const out = { status: 200, body: null, headers: {} };
    const res = {
      writableEnded: false, headersSent: false,
      setHeader(k, v) { out.headers[k.toLowerCase()] = v; },
      getHeader(k) { return out.headers[k.toLowerCase()]; },
      writeHead(code, h = {}) { out.status = code; this.headersSent = true; for (const [k, v] of Object.entries(h)) out.headers[k.toLowerCase()] = v; return this; },
      write(chunk) { out.body = (out.body || '') + chunk; return true; },
      end(chunk) { if (chunk) out.body = (out.body || '') + chunk; this.writableEnded = true; },
    };
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(query || {})) if (v !== undefined && v !== null) q.set(k, String(v));
    let data;
    try {
      const result = await r.handler({ req: fake, res, params, query: q, user });
      if (res.writableEnded) {
        try { data = JSON.parse(out.body); } catch { data = { ok: out.status < 400, note: 'The action returned a file or page, not data.' }; }
      } else {
        data = result ?? { ok: true };
      }
    } catch (err) {
      const status = err.status || 500;
      if (status === 500) console.error(err);
      return { status, data: { error: err.message || 'Server error', ...(err.data || {}) } };
    }
    return { status: out.status, data: redactSecrets(data) };
  };
  /** Is this a call Kai may make, and must the owner confirm it first? */
  invoke.check = (method, rawPath, body) => {
    if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return { error: 'Unknown method' };
    let url;
    try { url = new URL(rawPath, 'http://kairo.local'); } catch { return { error: 'That is not a path' }; }
    const pathname = url.pathname;
    if (!pathname.startsWith('/api/') || pathname.includes('..')) return { error: 'That is not a Kairo action' };
    if (!kaiMatchPattern(method, pathname)) {
      return { error: `${method} ${pathname} is not an action Kai can take. Use one from the action reference.` };
    }
    if (method === 'PUT' && pathname === '/api/settings' && body) {
      const secret = Object.keys(body).filter(isSecretSetting);
      if (secret.length) return { error: `Kai can't set ${secret.join(', ')} — keys and passwords go in Settings by hand.` };
    }
    return { path: pathname, query: Object.fromEntries(url.searchParams), confirm: kaiNeedsConfirm(method, pathname, body) };
  };
  return invoke;
}

/** Credentials never reach the model, whichever route returned them. */
function redactSecrets(v, depth = 0) {
  if (depth > 6 || v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map((x) => redactSecrets(x, depth + 1));
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (isSecretSetting(k) || /^(salt|pass_hash|token_version)$/.test(k)) { if (x) out[k] = '(hidden)'; continue; }
    out[k] = redactSecrets(x, depth + 1);
  }
  return out;
}

function kaiContext(user) {
  const tz = getSetting('business_tz', '') || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { date, min } = bizNow();
  const d = new Date(`${date}T12:00:00Z`);
  const todayLong = d.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const h = Math.floor(min / 60), mm = String(min % 60).padStart(2, '0');
  return {
    business: getSetting('business_name', 'the business'),
    owner: user?.name || 'the owner',
    today: date, todayLong,
    time: `${((h + 11) % 12) + 1}:${mm} ${h < 12 ? 'am' : 'pm'} (${min} minutes after midnight)`,
    tz,
    currency: getSetting('currency', '$'),
  };
}

const kaiDeps = (req, user) => ({
  ctx: kaiContext(user),
  invoke: kaiInvokerFor(req, user),
  catalogue: kaiCatalogueText([...EDITABLE_SETTINGS]),
});

/**
 * What one salon may ask Kai in a day. A busy salon asks twenty or forty
 * things; 150 leaves room for a heavy day and caps what any one salon can
 * cost the platform (on Sonnet, a few dollars on the worst day). Counted in
 * the salon's own database, so a restart doesn't reset it, and kept on even
 * where the request rate limits are switched off — it is a budget, not a
 * guard against abuse. KAIRO_KAI_DAILY_LIMIT changes it.
 */
const KAI_DAILY_LIMIT = () => Math.max(1, Number(process.env.KAIRO_KAI_DAILY_LIMIT) || 150);
function kaiUsedToday() {
  const [day, n] = String(getSetting('kai_usage_day', '')).split(':');
  return day === bizToday() ? Number(n) || 0 : 0;
}

function kaiLimited(user, { counts = true } = {}) {
  const over = rateHit('kai', `u${user.id}:${currentTenant().slug || ''}`);
  if (over) throw httpError(429, `Kai needs a short breather — try again in ${Math.max(1, Math.ceil(over.retryAfterSec / 60))} minute(s).`);
  if (!counts) return;
  const used = kaiUsedToday();
  if (used >= KAI_DAILY_LIMIT()) {
    throw httpError(429, `That's Kai's limit for today (${KAI_DAILY_LIMIT()} messages) — it'll be ready again tomorrow. Everything else in Kairo works as normal.`);
  }
  setSetting('kai_usage_day', `${bizToday()}:${used + 1}`);
}

/**
 * Each owner's own yes to Kai, before anything they type reaches Anthropic.
 *
 * Kai sends what the owner asks, and the records it looks up to answer, to a
 * third-party AI. App Review guideline 5.1.2(i) asks for explicit permission
 * before an app does that, and it is the right thing anyway: the chat shows
 * what is shared and with whom, and nothing is sent until the owner presses
 * "Turn on Kai". Per user, not per salon — a receptionist's yes is not the
 * owner's — and revocable from the chat at any time.
 */
const kaiConsentKey = (user) => `kai_consent_${user.id}`;
const kaiConsented = (user) => Boolean(getSetting(kaiConsentKey(user), ''));

/**
 * Whether Kai may run here at all: the server has a key, and the salon has not
 * switched it off. The switch is the business's, above any one person's yes —
 * a salon that objects to a new sub-processor (the DPA gives it that right)
 * can keep Kai off for everyone in it, from Settings.
 */
const kaiSalonAllows = () => getSetting('kai_enabled', '1') !== '0';
const kaiOn = () => kaiAgent.agentEnabled() && kaiSalonAllows();
function kaiRequireOn() {
  if (!kaiAgent.agentEnabled()) throw httpError(503, 'Kai is not switched on for this server');
  if (!kaiSalonAllows()) throw httpError(503, 'Kai is switched off for this business — an owner can turn it back on in Settings');
}

route('GET', '/api/kai/status', async ({ user }) => ({
  agent: kaiOn(), consented: kaiConsented(user),
  server: kaiAgent.agentEnabled(), salon_enabled: kaiSalonAllows(),
  used_today: kaiUsedToday(), daily_limit: KAI_DAILY_LIMIT(),
  month: kaiAgent.allowance(),
}));

route('POST', '/api/kai/consent', async ({ user }) => {
  trialLock('kai');
  setSetting(kaiConsentKey(user), new Date().toISOString());
  return { consented: true };
});

route('DELETE', '/api/kai/consent', async ({ user }) => {
  setSetting(kaiConsentKey(user), '');
  return { consented: false };
});

route('GET', '/api/kai/chats', async ({ user }) => ({ chats: kaiAgent.listChats(user.id) }));

route('GET', '/api/kai/chats/:id', async ({ params, user }) => {
  const chat = kaiAgent.getChat(params.id, user.id);
  if (!chat) throw httpError(404, 'That conversation is gone');
  return chat;
});

route('DELETE', '/api/kai/chats/:id', async ({ params, user }) => {
  if (!kaiAgent.deleteChat(params.id, user.id)) throw httpError(404, 'That conversation is gone');
  return { ok: true };
});

route('POST', '/api/kai/chats', async ({ req, user }) => {
  trialLock('kai');
  kaiRequireOn();
  const b = checkBody(await readJson(req), { message: s.str(4000, { required: true }), chat_id: s.num({ min: 1 }) });
  if (!kaiConsented(user)) {
    throw Object.assign(httpError(428, 'Turn on Kai first — it needs your OK to send what you ask to Anthropic.'), { data: { consent_required: true } });
  }
  kaiLimited(user);
  return kaiAgent.send({ userId: user.id, chatId: b.chat_id ? Number(b.chat_id) : null, text: str(b.message, 4000), ...kaiDeps(req, user) });
});

route('POST', '/api/kai/chats/:id/confirm', async ({ req, params, user }) => {
  trialLock('kai');
  kaiRequireOn();
  const b = checkBody(await readJson(req), { approve: s.bool() });
  if (!kaiConsented(user)) throw Object.assign(httpError(428, 'Turn on Kai first.'), { data: { consent_required: true } });
  // Answering a Confirm card finishes a message already counted.
  kaiLimited(user, { counts: false });
  return kaiAgent.confirm({ userId: user.id, chatId: params.id, approve: b.approve === true, ...kaiDeps(req, user) });
});

/** One client's own referral link, minted on first ask. */
route('GET', '/api/clients/:id/referral', async ({ params }) => {
  if (!db.prepare('SELECT id FROM clients WHERE id = ?').get(params.id)) {
    throw httpError(404, 'No such client');
  }
  return {
    link: referralLinkFor(Number(params.id)),
    token: referralTokenFor(Number(params.id)),
    ...referralSettings(),
  };
});

/**
 * What the messages actually earned, by kind.
 *
 * Only bookings traced to a message by its own token — never "they booked
 * sometime after we texted", which is the number every marketing tool quotes
 * and none of them can defend.
 */
route('GET', '/api/attribution', async ({ query }) => {
  const since = isDateStr(query.get('since')) ? query.get('since') : '';
  const rows = attributionSummary({ since, kind: query.get('kind') || '' });
  return {
    since,
    by_kind: rows,
    bookings: rows.reduce((n, r) => n + r.bookings, 0),
    revenue_cents: rows.reduce((n, r) => n + r.revenue_cents, 0),
  };
});

/**
 * The SMS credit left with the provider.
 *
 * Cached for a couple of minutes: this is shown on a settings page and on the
 * Messages page, both of which get opened repeatedly, and the number moves by
 * cents. `?refresh=1` forces a fresh read for the button that says it will.
 */
// Per tenant: the cache lives on the tenant's own state, never on the module.
const smsBalanceCache = () => (currentTenant().state.smsBalance ||= { at: 0, key: '', data: null });
const SMS_BALANCE_TTL_MS = 120_000;

/** What is left before this salon is really running. */
route('GET', '/api/checklist', async () => checklist());

// ---------------------------------------------------------------------------
// The app on the owner's phone
//
// The phone runs the same Kairo everyone else does, so there is no second API
// here — only the four things a native shell needs and a browser does not:
// what to draw before the workspace loads, where to send push, how to stop it,
// and how to delete the account without leaving the app.
// ---------------------------------------------------------------------------

/**
 * What the shell needs at launch, before any screen exists.
 *
 * Deliberately small and deliberately not secret: it is the salon's own name
 * and colours, which are already on their public booking page.
 */
route('GET', '/api/app/config', async ({ user }) => ({
  version: VERSION,
  business: {
    name: getSetting('business_name', 'Kairo'),
    accent: getSetting('brand_accent', ''),
    theme: getSetting('brand_theme', ''),
    logo: getSetting('brand_logo', ''),
  },
  booking_url: publicUrl() ? `${publicUrl()}/book` : '',
  // '' until Apple's listing is known (src/app-store.js).
  app_store_url: appStoreUrl(),
  // What the App Store is giving out, so an app older than it offers the update.
  app_store_version: appStoreVersion(),
  push: {
    available: pushConfigured(),
    devices: devicesFor(user.id).length,
    // What this phone will actually be woken for. Sent to the app so a
    // settings screen there shows the truth rather than its own guess.
    kinds: {
      new_booking: getSetting('push_new_booking', '1') === '1',
      cancellation: getSetting('push_cancellation', '1') === '1',
      payment_check: getSetting('push_payment_check', '1') === '1',
      daily_summary: getSetting('push_daily_summary', '0') === '1',
      enquiry: getSetting('push_enquiry', '1') === '1',
      payment_received: getSetting('push_payment_received', '1') === '1',
      review: getSetting('push_review', '1') === '1',
      summary_hour: clampInt(getSetting('push_summary_hour', '7'), 0, 23, 7),
    },
  },
}));

/**
 * Does the owner want to be interrupted for this?
 *
 * Every owner push goes through here. Checked per kind rather than one master
 * switch, because "tell me the moment somebody books" and "tell me every
 * morning what the day looks like" are different appetites, and an owner who
 * can only have both or neither picks neither.
 */
function wantsPush(kind) {
  if (!pushConfigured()) return false;
  const key = {
    booking: 'push_new_booking',
    cancellation: 'push_cancellation',
    payment_check: 'push_payment_check',
    daily_summary: 'push_daily_summary',
    enquiry: 'push_enquiry',
    payment: 'push_payment_received',
    review: 'push_review',
  }[kind];
  if (!key) return true; // a test push is always wanted: it was just asked for
  return getSetting(key, '1') === '1';
}

/**
 * "Maya just booked Tuesday 2pm." The one push that earns the app its place on
 * the home screen — the owner finds out from their own book, not from an email
 * they will read tonight.
 *
 * Collapsed per appointment so a customer who books, cancels and rebooks
 * leaves one notification on the lock screen rather than three.
 */
async function pushNewBooking(apptId, { movedFrom = null } = {}) {
  if (!wantsPush('booking')) return { sent: 0, skipped: 'not wanted' };
  // Appointments carry no service name of their own — one booking can bundle
  // several — so it is read the way every other screen reads it.
  const a = db.prepare(
    `SELECT a.id, a.date, a.start_min,
            sv.name AS service_name,
            (SELECT group_concat(nm, ' + ') FROM (
               SELECT sv2.name AS nm FROM appointment_services aps
               JOIN services sv2 ON sv2.id = aps.service_id
               WHERE aps.appointment_id = a.id ORDER BY aps.sort_order, aps.id
             )) AS services_summary,
            c.first_name, c.last_name
       FROM appointments a
       LEFT JOIN clients c ON c.id = a.client_id
       LEFT JOIN services sv ON sv.id = a.service_id
      WHERE a.id = ?`
  ).get(apptId);
  if (!a) return { sent: 0, skipped: 'no appointment' };
  const who = `${a.first_name || 'Someone'} ${a.last_name || ''}`.trim();
  const hh = String(Math.floor(a.start_min / 60)).padStart(2, '0');
  const mm = String(a.start_min % 60).padStart(2, '0');
  if (movedFrom) {
    // One event, said once: not "cancelled" followed by "new booking".
    return pushToOwner({
      title: 'Booking moved',
      body: `${who} moved ${a.services_summary || a.service_name || 'their appointment'} to ${a.date} ${hh}:${mm} (was ${movedFrom.date} ${clock(movedFrom.start_min)}).`,
      threadId: 'bookings',
      collapseId: `appt-${a.id}`,
      data: { kind: 'moved', appointment_id: a.id, date: a.date },
    });
  }
  return pushToOwner({
    title: 'New booking',
    body: `${who} — ${a.services_summary || a.service_name || 'an appointment'}, ${a.date} ${hh}:${mm}`,
    threadId: 'bookings',
    collapseId: `appt-${a.id}`,
    data: { kind: 'booking', appointment_id: a.id, date: a.date },
  });
}

/**
 * "Ruby says she has paid." The one push the `link` payment route depends on.
 *
 * Under a plain payment link Kairo cannot see the money, so a human has to
 * look. An owner who does not find out has left a client holding a slot and
 * waiting on a confirmation that is never coming — which is the failure this
 * whole flow exists to prevent.
 */
async function pushInviteAwaitingCheck(inviteId) {
  if (!wantsPush('payment_check')) return { sent: 0, skipped: 'not wanted' };
  const inv = invites.byId(inviteId);
  if (!inv) return { sent: 0, skipped: 'no invite' };
  const hh = String(Math.floor(inv.start_min / 60)).padStart(2, '0');
  const mm = String(inv.start_min % 60).padStart(2, '0');
  const money = inv.price_cents > 0
    ? ` ${getSetting('currency', '$')}${(inv.price_cents / 100).toFixed(2)}` : '';
  return pushToOwner({
    title: 'Payment to check',
    body: `${inv.client_name || 'Someone'} says they have paid${money} for ${inv.date} ${hh}:${mm}. Confirm it to book them in.`,
    threadId: 'invites',
    collapseId: `invite-${inv.id}`,
    data: { kind: 'invite', invite_id: inv.id, date: inv.date },
  });
}

/**
 * "Ruby cancelled Thursday 2pm." The other half of the booking alert.
 *
 * Only for a cancellation the OWNER did not make — they know about their own.
 * A free slot the owner finds out about in the morning is a slot they could
 * have sold last night, which is the whole reason the app is on their phone.
 */
async function pushCancellation(apptId, { by = 'client' } = {}) {
  if (by === 'owner') return { sent: 0, skipped: 'the owner did it' };
  if (!wantsPush('cancellation')) return { sent: 0, skipped: 'not wanted' };
  const a = db.prepare(
    `SELECT a.id, a.date, a.start_min, c.first_name, c.last_name,
            (SELECT group_concat(nm, ' + ') FROM (
               SELECT sv2.name AS nm FROM appointment_services aps
               JOIN services sv2 ON sv2.id = aps.service_id
               WHERE aps.appointment_id = a.id ORDER BY aps.sort_order, aps.id
             )) AS services_summary
       FROM appointments a LEFT JOIN clients c ON c.id = a.client_id WHERE a.id = ?`
  ).get(apptId);
  if (!a) return { sent: 0, skipped: 'no appointment' };
  const who = `${a.first_name || 'Someone'} ${a.last_name || ''}`.trim();
  const hh = String(Math.floor(a.start_min / 60)).padStart(2, '0');
  const mm = String(a.start_min % 60).padStart(2, '0');
  return pushToOwner({
    title: 'Cancellation',
    body: `${who} cancelled ${a.services_summary || 'their appointment'} on ${a.date} at ${hh}:${mm}. The slot is free again.`,
    threadId: 'bookings',
    collapseId: `cancel-${a.id}`,
    data: { kind: 'cancellation', appointment_id: a.id, date: a.date },
  });
}

/**
 * "6 appointments today, first at 9:00." Once each morning, if asked for.
 *
 * Off by default and behind its own hour setting, because a notification at
 * seven in the morning is a decision an owner makes, never one Kairo makes for
 * them. Silent on a day with nothing in it: "0 appointments today" is a push
 * that teaches people to swipe the app away.
 */
async function pushDailySummary() {
  if (!wantsPush('daily_summary')) return { sent: 0, skipped: 'not wanted' };
  const today = bizToday();
  const rows = db.prepare(
    `SELECT a.start_min FROM appointments a
      WHERE a.date = ? AND a.status NOT IN ('cancelled', 'no_show')
      ORDER BY a.start_min`
  ).all(today);
  if (!rows.length) return { sent: 0, skipped: 'nothing on today' };
  const first = rows[0].start_min;
  const hh = String(Math.floor(first / 60)).padStart(2, '0');
  const mm = String(first % 60).padStart(2, '0');
  return pushToOwner({
    title: 'Today',
    body: rows.length === 1
      ? `One appointment today, at ${hh}:${mm}.`
      : `${rows.length} appointments today. First at ${hh}:${mm}.`,
    threadId: 'summary',
    collapseId: `summary-${today}`,
    data: { kind: 'daily_summary', date: today },
  });
}

/**
 * Fire the morning summary at most once a day, at the hour the owner chose.
 *
 * Called from the minute tick. The guard is a stored date rather than a timer,
 * so a restart at 7:01 does not either repeat it or skip it for the day.
 */
export async function maybeDailySummary() {
  if (getSetting('push_daily_summary', '0') !== '1') return { sent: 0, skipped: 'off' };
  const want = clampInt(getSetting('push_summary_hour', '7'), 0, 23, 7);
  const { date: today, min: nowMin } = bizNow();
  if (Math.floor(nowMin / 60) < want) return { sent: 0, skipped: 'too early' };
  if (getSetting('push_summary_sent_on', '') === today) return { sent: 0, skipped: 'already today' };
  setSetting('push_summary_sent_on', today);
  return pushDailySummary();
}

/** The branding every public page draws itself with. One shape, one place. */
function brandPayload() {
  return {
    accent: getSetting('brand_accent', '#38bdf8'),
    theme: getSetting('brand_theme', 'dark'),
    scheme: getSetting('brand_scheme', ''),
    font: getSetting('brand_font', 'modern'),
    logo: getSetting('brand_logo', ''),
  };
}

/** How long the owner's email waits on Apple before it stops waiting. */
const OWNER_PUSH_WAIT_MS = Number(process.env.KAIRO_OWNER_PUSH_WAIT_MS || 5000);

/**
 * Tell the owner a customer just booked: their phone first, their inbox only
 * if the phone did not get it.
 *
 * The owner used to get both, every time, which is the reason this exists —
 * an app that duplicates the email it was meant to replace is just a second
 * thing to dismiss. Client messages are untouched: a confirmation and a
 * reminder are for the customer, who has no app and never will.
 *
 * The email is skipped ONLY on proof, never on inference. `sent` counts
 * devices Apple actually accepted the alert for; a token it has retired comes
 * back 410 and is pruned rather than counted, so an owner whose phone is wiped
 * falls back to email on the very next booking instead of hearing nothing.
 *
 * Everything else falls back: push not configured, no phone signed in, Apple
 * refusing, Apple erroring, and Apple simply not answering — that last one is
 * why there is a timer. An unreachable APNs is not allowed to hold the alert
 * indefinitely, because the failure that matters here is not a duplicate
 * email, it is a booking the owner never hears about.
 */
async function notifyOwnerOfBooking(apptId, { movedFrom = null } = {}) {
  let sent = 0;
  try {
    // unref() so a pending timer can never be the reason the process lingers.
    let timer;
    const gaveUp = new Promise((resolve) => {
      timer = setTimeout(() => resolve({ sent: 0, skipped: 'apns timed out' }), OWNER_PUSH_WAIT_MS);
      if (typeof timer.unref === 'function') timer.unref();
    });
    const out = await Promise.race([pushNewBooking(apptId, { movedFrom }), gaveUp]);
    clearTimeout(timer);
    sent = Number(out && out.sent) || 0;
  } catch {
    sent = 0;
  }
  if (sent > 0) return { channel: 'push', sent };
  queueOwnerNotification(apptId, { movedFrom });
  processQueue().catch(() => {});
  return { channel: 'email', sent: 0 };
}

const clock = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/**
 * Tell the owner a client cancelled: the same rule as a booking, phone first
 * and the inbox only if the phone did not get it. (The owner's own
 * cancellations are not alerts at all; their email copy is the record.)
 *
 * When the phone cannot possibly get it (push off, no phone signed in, this
 * kind switched off) the email is queued at once rather than after a wait, so
 * nothing about the cancellation itself depends on Apple.
 */
async function notifyOwnerOfCancellation(apptId) {
  if (!wantsPush('cancellation') || !devicesFor().length) {
    queueOwnerCancellation(apptId, { by: 'client' });
    processQueue().catch(() => {});
    return { channel: 'email', sent: 0 };
  }
  let sent = 0;
  try {
    let timer;
    const gaveUp = new Promise((resolve) => {
      timer = setTimeout(() => resolve({ sent: 0, skipped: 'apns timed out' }), OWNER_PUSH_WAIT_MS);
      if (typeof timer.unref === 'function') timer.unref();
    });
    const out = await Promise.race([pushCancellation(apptId, { by: 'client' }), gaveUp]);
    clearTimeout(timer);
    sent = Number(out && out.sent) || 0;
  } catch {
    sent = 0;
  }
  if (sent > 0) return { channel: 'push', sent };
  queueOwnerCancellation(apptId, { by: 'client' });
  processQueue().catch(() => {});
  return { channel: 'email', sent: 0 };
}

/**
 * "Ava paid $40 online for Thursday 2pm." Money arriving is the other thing
 * an owner wants to hear about without opening anything.
 */
async function pushPaymentReceived(apptId, cents) {
  if (!wantsPush('payment')) return { sent: 0, skipped: 'not wanted' };
  const a = db.prepare(
    `SELECT a.id, a.date, a.start_min, c.first_name, c.last_name
       FROM appointments a LEFT JOIN clients c ON c.id = a.client_id WHERE a.id = ?`
  ).get(apptId);
  if (!a || !(cents > 0)) return { sent: 0, skipped: 'nothing paid' };
  const who = `${a.first_name || 'Someone'} ${a.last_name || ''}`.trim();
  return pushToOwner({
    title: 'Paid online',
    body: `${who} paid ${getSetting('currency', '$')}${(cents / 100).toFixed(2)} for ${a.date} ${clock(a.start_min)}.`,
    threadId: 'payments',
    collapseId: `paid-${a.id}`,
    data: { kind: 'payment', appointment_id: a.id, date: a.date },
  });
}

/**
 * "★★★★★ Ava: Loved it." A low score is the one an owner most wants to hear
 * about straight away, while there is still time to call the client.
 */
async function pushReview(reviewId) {
  if (!wantsPush('review')) return { sent: 0, skipped: 'not wanted' };
  const r = db.prepare(
    `SELECT r.id, r.rating, r.comment, r.appointment_id, a.date, c.first_name, c.last_name
       FROM reviews r LEFT JOIN appointments a ON a.id = r.appointment_id
       LEFT JOIN clients c ON c.id = r.client_id WHERE r.id = ?`
  ).get(reviewId);
  if (!r) return { sent: 0, skipped: 'no review' };
  const who = `${r.first_name || 'A client'} ${r.last_name || ''}`.trim();
  const stars = '★'.repeat(r.rating) + '☆'.repeat(5 - r.rating);
  const said = String(r.comment || '').trim();
  return pushToOwner({
    title: `New review ${stars}`,
    body: said ? `${who}: "${said.length > 110 ? `${said.slice(0, 107)}…` : said}"` : `${who} rated their visit ${r.rating} out of 5.`,
    threadId: 'reviews',
    collapseId: `review-${r.id}`,
    data: { kind: 'review', appointment_id: r.appointment_id, ...(r.date ? { date: r.date } : {}) },
  });
}

/**
 * The phone hands back the token Apple gave it. Upserted on the token: the
 * same phone reinstalled is the same phone.
 */
route('POST', '/api/app/devices', async ({ req, user }) => {
  const b = checkBody(await readJson(req), {
    token: s.str(200, { required: true }),
    platform: s.oneOf(['ios', 'android']),
    name: s.str(80),
  });
  const token = str(b.token, 200);
  // Apple's tokens are hex. Anything else is a mistake or somebody poking, and
  // either way storing it would only mean failed sends later.
  if (!/^[0-9a-fA-F]{32,200}$/.test(token)) throw httpError(400, 'That is not a device token');
  const row = registerDevice(user.id, token.toLowerCase(), {
    platform: b.platform === 'android' ? 'android' : 'ios',
    name: str(b.name, 80),
  });
  // In the log, so "is her phone registered?" has an answer without anybody
  // opening a database: which salon, which person, what the phone is called.
  // Never the token.
  console.log(`push${salonTag()} phone signed in: ${str(b.name, 80) || 'a phone'} (user ${user.id})`);
  return { ok: true, id: row.id, push_available: pushConfigured() };
});

/**
 * The app could not get a push token from Apple, and says why in Apple's own
 * words. Logged, because a phone that cannot register is otherwise invisible:
 * it looks exactly like a phone that has not been opened yet.
 */
route('POST', '/api/app/push-problem', async ({ req, user }) => {
  const b = checkBody(await readJson(req), { error: s.str(300) });
  console.error(`push${salonTag()} a phone could not turn on notifications (user ${user.id}): ${str(b.error, 300) || 'no reason given'}`);
  return { ok: true };
});

/** " [hairbysha]" in a log line, or nothing on a single-salon install. */
function salonTag() {
  try { const slug = currentTenant()?.slug; return slug ? ` [${slug}]` : ''; } catch { return ''; }
}

/** Signing out on a phone must stop that phone getting the book. */
route('DELETE', '/api/app/devices', async ({ req }) => {
  const b = checkBody(await readJson(req), { token: s.str(200, { required: true }) });
  return { ok: true, removed: forgetDevice(str(b.token, 200).toLowerCase()) };
});

/**
 * The phones signed in as this person, and whether each one is getting its
 * alerts: when Apple last took one for it, and what Apple said if it refused.
 */
route('GET', '/api/app/devices', async ({ user }) => ({
  available: pushConfigured(),
  devices: describeDevices(user.id).map((d) => ({
    id: d.id, name: d.name || 'Phone', platform: d.platform,
    signed_in_at: d.created_at, last_seen_at: d.last_seen_at, last_push_at: d.last_push_at,
    problem: d.last_error ? explainRefusal({ status: Number(d.last_error.split(' ')[0]) || 0, reason: d.last_error.split(' ').slice(1).join(' ') }) : '',
  })),
}));

/** Take one of your own phones off your account, from any device. */
route('DELETE', '/api/app/devices/:id', async ({ params, user }) => {
  if (!forgetDeviceById(user.id, Number(params.id))) throw httpError(404, 'That phone is not signed in to your account');
  return { ok: true };
});

// ---------------------------------------------------------------------------
// The Home Screen widget (ios/KairoWidget)
//
// The widget runs outside the app and cannot read the web view's cookie, so
// the app asks for a widget key once, from inside the signed-in page, and
// keeps it in the iPhone's keychain. The key opens exactly one door: today's
// book, read-only.
// ---------------------------------------------------------------------------

const widgetKeyHash = (key) => crypto.createHash('sha256').update(String(key)).digest('hex');

/** The person a widget key belongs to, or null. A retired session retires the key too. */
function widgetUser(req) {
  const m = /^Bearer ([a-f0-9]{64})$/.exec(String(req.headers.authorization || ''));
  if (!m) return null;
  const row = db.prepare(
    `SELECT w.id AS key_id, w.token_version AS key_version, u.id, u.token_version
       FROM widget_keys w JOIN users u ON u.id = w.user_id WHERE w.key_hash = ?`
  ).get(widgetKeyHash(m[1]));
  return row && row.key_version === row.token_version ? row : null;
}

route('POST', '/api/app/widget-key', async ({ req, user }) => {
  const b = checkBody(await readJson(req), { name: s.str(80) });
  const key = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO widget_keys (user_id, key_hash, token_version, name) VALUES (?, ?, ?, ?)')
    .run(user.id, widgetKeyHash(key), user.token_version, str(b.name, 80));
  // A reinstall mints a new key and the old one is never seen again: keep the
  // newest few, so the table cannot grow without end.
  db.prepare(
    `DELETE FROM widget_keys WHERE user_id = ? AND id NOT IN
       (SELECT id FROM widget_keys WHERE user_id = ? ORDER BY id DESC LIMIT 5)`
  ).run(user.id, user.id);
  return { key };
});

/** Signing out on the phone: the key it holds stops working. */
route('DELETE', '/api/app/widget-key', async ({ req }) => {
  const who = widgetUser(req);
  if (who) db.prepare('DELETE FROM widget_keys WHERE id = ?').run(who.key_id);
  return { ok: true };
}, { auth: false });

/**
 * Today's book, for the widget. Times come twice: as the salon's own clock
 * minutes (what is printed) and as instants (what the widget schedules on).
 */
route('GET', '/api/app/today', async ({ req }) => {
  const who = widgetUser(req);
  if (!who) throw httpError(401, 'Not signed in');
  const over = rateHit('authed', `w${who.id}:${clientIp(req)}`);
  if (over) throw httpError(429, 'Too many requests');
  db.prepare("UPDATE widget_keys SET last_used_at = datetime('now') WHERE id = ?").run(who.key_id);

  const tz = getSetting('business_tz', '');
  const now = bizNow();
  const ms = Date.now();
  // Every zone is a whole number of minutes from UTC, so the start of this
  // minute is the same instant here and in the salon.
  const at = (dayOffset, min) => ms - (ms % 60000) + (dayOffset * 1440 + min - now.min) * 60000;
  const tomorrow = addDaysStr(now.date, 1);
  const rows = db.prepare(
    `${APPT_SELECT} WHERE a.date IN (?, ?) AND a.status IN ('booked', 'confirmed', 'completed')
     ORDER BY a.date, a.start_min, a.id`
  ).all(now.date, tomorrow);
  const shortName = (full) => {
    const [first = '', ...rest] = String(full || '').trim().split(/\s+/);
    const last = rest.length ? rest[rest.length - 1] : '';
    return first ? (last ? `${first} ${last[0].toUpperCase()}.` : first) : 'Walk-in';
  };
  const today = rows.filter((a) => a.date === now.date).map((a) => ({
    id: a.id,
    start_min: a.start_min,
    end_min: a.end_min,
    starts_at: at(0, a.start_min),
    ends_at: at(0, a.end_min),
    client: shortName(a.client_name),
    service: a.services_summary || a.service_name || '',
    staff: a.staff_name || '',
    color: /^#[0-9a-f]{6}$/i.test(a.staff_color || '') ? a.staff_color : '',
    status: a.status,
  }));
  const next = rows.filter((a) => a.date === tomorrow);
  return {
    salon: getSetting('business_name', ''),
    tz: isValidTimeZone(tz) ? tz : '',
    date: now.date,
    now: ms,
    appointments: today.slice(0, 40),
    total: today.length,
    tomorrow: { date: tomorrow, count: next.length, first_at: next.length ? at(1, next[0].start_min) : null },
  };
}, { auth: false });

/** So the owner can prove to themselves that push works, rather than hope. */
route('POST', '/api/app/push/test', async ({ user }) => {
  if (!pushConfigured()) throw httpError(400, "Phone notifications aren't switched on for this server yet.");
  const out = await pushToOwner({
    title: getSetting('business_name', 'Kairo'),
    body: "Notifications are working. This is where you'll hear about new bookings, cancellations and payments.",
    collapseId: 'test',
    data: { kind: 'test' },
  }, { userId: user.id });
  if (!out.sent) {
    throw httpError(400, out.skipped === 'no devices'
      ? 'No phone is signed in yet. Open the Kairo app on your phone, sign in, and allow notifications.'
      : explainRefusal(out.results.find((r) => !r.ok)));
  }
  return { ok: true, sent: out.sent, of: out.of };
});

/**
 * Delete the account, from inside the app.
 *
 * Apple requires an account that can be created to be deletable in the same
 * app, and this is a salon's entire book — every client, every appointment,
 * every invoice — so it asks for the password *and* the business name typed
 * out. What it does not do is destroy anything on the spot: the salon is shut
 * immediately (signed out, booking page closed, nothing sends) and the files
 * go seven days later. Somebody who did this at 11pm by mistake can still be
 * helped at 9am, and that costs nothing.
 */
route('POST', '/api/account/delete', async ({ req, user }) => {
  const b = checkBody(await readJson(req), {
    password: s.str(200, { required: true }),
    confirm: s.str(200, { required: true }),
  });
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  if (!row || !verifyPassword(str(b.password, 200), row.salt, row.pass_hash)) {
    throw httpError(403, 'That password is not right');
  }
  const name = getSetting('business_name', '').trim();
  if (str(b.confirm, 200).trim().toLowerCase() !== name.toLowerCase() || !name) {
    throw httpError(400, `Type the business name exactly: ${name}`);
  }

  const at = new Date().toISOString().slice(0, 19).replace('T', ' ');
  setSetting('deletion_requested_at', at);
  setSetting('deletion_requested_by', String(user.id));
  // Shut it now: no bookings, no messages, nobody signed in anywhere.
  setSetting('booking_enabled', '0');
  db.prepare('UPDATE users SET token_version = token_version + 1').run();
  db.prepare('DELETE FROM devices').run();

  // Tell the platform, which owns the money and the files. Best effort on
  // purpose: the salon is already shut, and a platform that is down must not
  // turn "delete my account" into an error the owner has to trust us about.
  let told = false;
  const { platform_url: platform, connect_token: token } = platformHandles();
  if (platform && token) {
    try {
      const r = await fetch(`${platform}/api/connect/delete`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token, reason: 'deleted in the app' }),
        signal: AbortSignal.timeout(8000),
      });
      told = r.ok;
    } catch { told = false; }
  }
  return {
    ok: true,
    deleted_at: at,
    files_removed_after_days: 7,
    platform_notified: told,
    message: 'Your account is closed and your booking page is off. Your data is deleted in 7 days; until then we can still bring it back if this was a mistake.',
  };
});

/**
 * The 14-day, no-reason guarantee, asked of the platform that owns the money.
 *
 * The salon's own Kairo has no idea what was paid or when — that lives on the
 * platform, which took the card. So this asks, and answers honestly when it
 * cannot: an owner is never shown a countdown invented locally, because a wrong
 * number here is a promise about somebody's money.
 *
 * Read-only and best effort. A platform that is down must not break the
 * account screen.
 */
route('GET', '/api/account/guarantee', async () => {
  // A free trial has paid nothing, so there is nothing to refund and no
  // countdown to show; its own card on the Account page says how long is left.
  if (isTrial()) return { available: false, reason: 'trial' };
  const { platform_url: platform, connect_token: token } = platformHandles();
  if (!platform || !token) {
    // A self-hosted or hand-installed Kairo has no platform behind it. Saying
    // "unavailable" is honest; drawing a 14-day countdown would not be.
    return { available: false, reason: 'not_platform' };
  }
  try {
    const r = await fetch(`${platform}/api/connect/status?t=${encodeURIComponent(token)}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return { available: false, reason: 'unreachable' };
    const d = await r.json();
    return {
      available: true,
      days_left: Number(d.refund_days_left ?? 0),
      refunded: Boolean(d.refunded),
      paid_at: String(d.paid_at || ''),
      price_cents: Number(d.price_cents || 0),
      // 0 means no change-of-mind refunds (every plan can start with a free
      // trial). A platform too old to say is still on the 14-day window.
      window_days: Number(d.refund_window_days ?? 14),
      // The platform also returns the owner's email here; it is not carried
      // through. The account page already knows who is signed in, and passing a
      // personal detail down a second path is how it ends up somewhere it was
      // never meant to be.
    };
  } catch {
    return { available: false, reason: 'unreachable' };
  }
});

/**
 * The six digits a refund needs, emailed to the owner's own sign-in address.
 *
 * A refund ends the business, so the last step proves the person at the screen
 * is the person who reads the owner's email — not whoever picked up a phone
 * left signed in on the front desk. The rules are in src/refund-code.js.
 */
route('POST', '/api/account/refund/code', async ({ user }) => {
  if (user?.role && user.role !== 'owner') throw httpError(403, 'Only the owner can ask for a refund.');
  const { platform_url: platform, connect_token: token } = platformHandles();
  if (!platform || !token) throw httpError(400, 'This Kairo was not bought through the store, so there is nothing to refund here.');
  const owner = db.prepare('SELECT id, name, email FROM users WHERE id = ?').get(user.id);
  if (!owner?.email) throw httpError(400, 'Add your email in Account first, so the code has somewhere to go.');
  const wait = refundCodeWait(owner.id);
  if (wait) {
    throw Object.assign(httpError(429, `A code was sent a moment ago. You can ask for another in ${wait} seconds.`),
      { data: { retry_after: wait } });
  }
  // The amount, so the email says exactly what the code does. Asked of the
  // platform that took the card, never of the page: a number a browser sent
  // would be somebody else's words in an email from Kairo.
  let amount = '';
  try {
    const r = await fetch(`${platform}/api/connect/status?t=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(5000) });
    const cents = r.ok ? Number((await r.json()).price_cents || 0) : 0;
    if (cents > 0) amount = `$${(cents / 100).toFixed(2).replace(/\.00$/, '')}`;
  } catch { /* the email says "refund" without the figure */ }
  const now = Date.now();
  const code = mintRefundCode(owner.id, now);
  const sent = await emailRefundCode(owner, code, { amount });
  if (!sent.ok) {
    forgetRefundCode(owner.id, now);
    console.error(`refund code: could not email ${maskEmail(owner.email)} — ${String(sent.detail || '').slice(0, 160)}`);
    throw httpError(502, "We couldn't email your code just now. Nothing has changed. Try again in a minute, or contact Kairo support if it keeps happening.");
  }
  return {
    ok: true,
    sent_to: maskEmail(owner.email),
    expires_in_min: Math.round(REFUND_CODE_TTL_MS / 60_000),
    resend_after: Math.ceil(REFUND_CODE_GAP_MS / 1000),
  };
});

/**
 * Asking for that refund, from inside the app.
 *
 * Inside the window the platform refunds automatically — a policy that says
 * "no reason needed" and then demands one is not the policy it claims to be.
 * Outside it, the platform opens a task for a human rather than refusing:
 * Australian consumer law may still require a refund, and that is a judgement.
 *
 * Deliberately NOT best-effort. Unlike deletion — where the salon is already
 * shut and a silent failure is survivable — an owner told "refunded" who was
 * not would find out from their bank statement.
 */
route('POST', '/api/account/refund', async ({ req, user }) => {
  const b = checkBody(await readJson(req).catch(() => ({})), { reason: s.str(300), confirm: s.str(40), code: s.str(12) });
  if (user?.role && user.role !== 'owner') {
    throw httpError(403, 'Only the owner can ask for a refund.');
  }
  // The Account page sends this only from its "Are you sure?" step, after the
  // warnings have been read and ticked. A page from before that step existed,
  // still open somewhere, is told to reload rather than refunding on one tap.
  if (b.confirm !== 'refund-and-delete') {
    throw httpError(400, 'Reload the Account page and confirm the refund there. Nothing has changed.');
  }
  const { platform_url: platform, connect_token: token } = platformHandles();
  if (!platform || !token) throw httpError(400, 'This Kairo was not bought through the store, so there is nothing to refund here.');
  // And the six digits from the owner's inbox. Taken now, so a second press
  // with the same code cannot start a second refund; put back below if the
  // refund does not happen for a reason that is not theirs.
  const code = takeRefundCode(user.id, b.code);
  if (!code.ok) {
    throw Object.assign(httpError(400, REFUND_CODE_SAY[code.why]),
      { data: { code_error: code.why, ...(code.tries_left != null ? { tries_left: code.tries_left } : {}) } });
  }
  let r;
  try {
    r = await fetch(`${platform}/api/connect/refund`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ t: token, reason: str(b.reason, 300) }),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    putBackRefundCode(code.taken);
    throw httpError(502, 'Could not reach the billing service. Nothing was charged or changed — please try again in a minute.');
  }
  const out = await r.json().catch(() => ({}));
  if (!r.ok) {
    putBackRefundCode(code.taken);
    throw httpError(r.status === 404 ? 404 : 502, out?.error || 'The refund could not be completed. Nothing has changed.');
  }
  return out;
});

/** "Give feedback": the owner's words, emailed to Kairo (src/feedback.js). */
route('POST', '/api/feedback', async ({ req, user }) => {
  const b = checkBody(await readJson(req), {
    message: s.str(FEEDBACK_MAX, { required: true }),
    page: s.str(40, { pattern: /^[a-z-]+$/ }),
    in_app: s.bool(),
  });
  const message = str(b.message, FEEDBACK_MAX);
  if (!message) throw httpError(400, 'Write a few words first.');
  if (rateHit('feedback_day', currentTenant().slug || 'single')) {
    throw httpError(429, `That's a lot of feedback for one day, thank you. Email anything more to ${supportEmail()}.`);
  }
  const r = await sendFeedback({
    message, page: b.page || '', inApp: b.in_app === true, userAgent: req.headers['user-agent'], user,
  });
  if (!r.ok) {
    console.error(`feedback [${currentTenant().slug || 'single'}]: not sent: ${r.detail}`);
    throw httpError(502, `That didn't send. Your message is still here: try again in a minute, or email it to ${supportEmail()}.`);
  }
  return { ok: true };
});

// ---------------------------------------------------------------------------
// Texts: the salon's own ClickSend account, and their own number as the sender
// ---------------------------------------------------------------------------

/**
 * Step one: the key. Checked against ClickSend the moment it is pasted, so a
 * typo is caught here rather than by a reminder that silently never sends.
 */
/**
 * What an owner pasted, tidied the way a person would. ClickSend's page shows
 * "Username" and "API Key" beside the values, and copying from a phone picks up
 * the label, a trailing space or a line break as often as not. An API key never
 * contains spaces, so all of them go; a username keeps its inside.
 */
export function tidyClickSendPaste(v, { isKey = false } = {}) {
  let out = String(v ?? '').replace(/^\s*(api\s*key|username|user\s*name)\s*[:=]?\s*/i, '').trim();
  if (isKey) out = out.replace(/\s+/g, '');
  return out;
}

route('POST', '/api/sms/connect', async ({ req }) => {
  trialLock('sms');
  const b = checkBody(await readJson(req), {
    username: s.str(200, { required: true }),
    api_key: s.str(200, { required: true }),
  });
  const username = tidyClickSendPaste(b.username);
  const apiKey = tidyClickSendPaste(b.api_key, { isKey: true });
  if (!username || !apiKey) throw httpError(400, 'Paste both your ClickSend username and your API key.');
  const probe = await smsBalance({ username, apiKey });
  if (!probe.ok) {
    // The usual mistake is the account password in the API key box.
    throw httpError(400, /refused those credentials/.test(probe.detail || '')
      ? "ClickSend didn't accept those. Check you copied the API Key (the long one with dashes), not your password, and that the username is exactly as ClickSend shows it."
      : probe.detail);
  }
  setSetting('clicksend_username', username);
  setSetting('clicksend_api_key', apiKey);
  setSetting('sms_provider', 'clicksend');
  return {
    ok: true, account: probe.account, balance: probe.balance, currency: probe.currency, symbol: probe.symbol,
    // Under a dollar is a handful of texts: enough for the test, not for a week of reminders.
    low_credit: probe.balance < 1,
  };
});

/**
 * Step two: their own number, as the sender.
 *
 * Not a number bought for the purpose — the phone in the salon. Texts then
 * come FROM that number, and when a client replies "can I move to 3?" it lands
 * where a human reads it. ClickSend proves they hold it by texting a code.
 */
route('POST', '/api/sms/own-number', async ({ req }) => {
  trialLock('sms');
  const b = checkBody(await readJson(req), { number: s.str(24, { required: true }), label: s.str(80) });
  const out = await requestOwnNumberCode(str(b.number, 24), str(b.label, 80) || getSetting('business_name', 'Kairo'));
  if (!out.ok) throw httpError(400, out.detail);
  return { ok: true, verification_id: out.verification_id, sent_to: str(b.number, 24) };
});

route('POST', '/api/sms/own-number/verify', async ({ req }) => {
  trialLock('sms');
  const b = checkBody(await readJson(req), {
    verification_id: s.str(64, { required: true }),
    code: s.str(12, { required: true }),
    number: s.str(24, { required: true }),
  });
  const out = await verifyOwnNumberCode(str(b.verification_id, 64), str(b.code, 12));
  if (!out.ok) throw httpError(400, out.detail);
  const from = auNumber(str(b.number, 24));
  setSetting('clicksend_from', from);
  // Whatever was lent at handover is gone the moment they have their own.
  setSetting('clicksend_starter_from', '');
  return { ok: true, from };
});

// ── The owner's own ClickSend login ─────────────────────────────────────────
//
// Credit runs out and has to be topped up on ClickSend's own site, and many
// salons don't use auto top-up — so the login that does it is needed every few
// months and forgotten in between. This keeps it next to the balance it tops
// up. It is not the API key (that is what Kairo sends with) and Kairo never
// uses it for anything: it is a note the owner can read back, so unlike the
// keys it is not write-only — but only an owner can read it, it never appears
// in /api/settings, and Kai can neither see nor change it (kai-catalogue.js).
const CS_LOGIN_USER = 'clicksend_login_username';
const CS_LOGIN_PASS = 'clicksend_login_password';
const ownerOnly = (user) => {
  if (user?.role && user.role !== 'owner') throw httpError(403, 'Only the business owner can see this');
};

route('GET', '/api/sms/login', async ({ user }) => {
  ownerOnly(user);
  return { username: getSetting(CS_LOGIN_USER, ''), password_set: Boolean(getSetting(CS_LOGIN_PASS, '')) };
});

route('PUT', '/api/sms/login', async ({ req, user }) => {
  ownerOnly(user);
  const b = checkBody(await readJson(req), { username: s.str(200), password: s.str(200) });
  if (b.username !== undefined) setSetting(CS_LOGIN_USER, str(b.username, 200));
  // Blank means "keep what's saved"; the sentinel clears it, as for the keys.
  if (b.password === '__clear__') setSetting(CS_LOGIN_PASS, '');
  else if (b.password) setSetting(CS_LOGIN_PASS, String(b.password).slice(0, 200));
  return { username: getSetting(CS_LOGIN_USER, ''), password_set: Boolean(getSetting(CS_LOGIN_PASS, '')) };
});

route('POST', '/api/sms/login/reveal', async ({ user }) => {
  ownerOnly(user);
  return { password: getSetting(CS_LOGIN_PASS, '') };
});

route('GET', '/api/sms/balance', async ({ query }) => {
  // Changing the credentials or the provider must not serve the old account's
  // balance back, so they are part of the cache key.
  const key = [getSetting('sms_provider', 'clicksend'), getSetting('clicksend_username'),
    getSetting('clicksend_api_key') ? 'set' : ''].join('|');
  const fresh = query.get('refresh') === '1';
  const cache = smsBalanceCache();
  if (!fresh && cache.data && cache.key === key && Date.now() - cache.at < SMS_BALANCE_TTL_MS) {
    return { ...cache.data, cached: true };
  }
  const data = await smsBalance();
  Object.assign(cache, { at: Date.now(), key, data });
  return { ...data, cached: false };
});

// ---------------------------------------------------------------------------
// Backups — getting a copy off this machine
// ---------------------------------------------------------------------------

route('GET', '/api/backup/status', async () => backupStatus());

// ---------------------------------------------------------------------------
// The edge — making a Cloudflare layer actually apply, and keeping bots off
// the one form that is deliberately open
// ---------------------------------------------------------------------------

route('GET', '/api/edge/status', async ({ req }) => ({
  origin: originStatus(req),
  turnstile: { enabled: turnstileEnabled(), site_key: turnstileSiteKey() },
}));

/**
 * Move the lock, with the one check that stops it being a foot-gun.
 *
 * Enforce is only allowed if the request asking for it arrived carrying the
 * header — proof that Cloudflare is already forwarding correctly for this
 * browser, and therefore that the owner will still be able to reach Settings
 * afterwards to turn it back off. Without that check the switch is a coin flip
 * with the business's own admin access on it.
 */
route('POST', '/api/edge/lock-mode', async ({ req }) => {
  const wanted = String((await readJson(req))?.mode || '').trim();
  if (!MODES.includes(wanted)) throw httpError(400, 'Choose Off, Monitor or Enforce.');
  if (wanted !== 'off' && !getSetting('cf_origin_secret', '')) {
    throw httpError(400, 'Generate the Cloudflare secret first — there is nothing to check against yet.');
  }
  if (wanted === 'enforce' && !requestCameViaEdge(req)) {
    throw httpError(400,
      'This request did not come through Cloudflare, so enforcing would lock you out of Settings. '
      + 'Add the header rule in Cloudflare, reload this page through your own domain, and try again.');
  }
  setSetting('origin_lock_mode', wanted);
  return originStatus(req);
});

/**
 * Mint the shared secret here rather than asking the owner to invent one.
 * Returned in full exactly once — it has to be pasted into Cloudflare — and
 * write-only from then on, like every other secret in Settings.
 */
route('POST', '/api/edge/origin-secret', async ({ req }) => {
  const secret = newOriginSecret();
  setSetting('cf_origin_secret', secret);
  resetOriginCounter();
  // Cloudflare is still sending the old value, so enforcing against the new one
  // would shut the door on everybody including the owner. Step back to monitor
  // and let them enforce again once the rule is updated.
  const steppedDown = getSetting('origin_lock_mode', 'off') === 'enforce';
  if (steppedDown) setSetting('origin_lock_mode', 'monitor');
  return {
    secret, header: ORIGIN_HEADER, stepped_down: steppedDown,
    status: originStatus(req),
    instructions: `In Cloudflare → Rules → Transform Rules → Modify Request Header, add a static header `
      + `"${ORIGIN_HEADER}" with this value to every request. Then set the lock to Monitor here, watch `
      + `for a day, and only switch to Enforce once nothing is arriving directly.`,
  };
});

/** Start the count again — after fixing the Cloudflare rule, before enforcing. */
route('POST', '/api/edge/reset-counter', async ({ req }) => { resetOriginCounter(); return originStatus(req); });

/** Download a snapshot right now. Nothing to configure, nothing to remember. */
route('GET', '/api/backup/download', async ({ res }) => {
  const snap = snapshot();
  res.writeHead(200, {
    'Content-Type': 'application/gzip',
    'Content-Disposition': `attachment; filename="${snap.filename}"`,
    'Content-Length': snap.buffer.length,
    'Cache-Control': 'no-store',
  });
  res.end(snap.buffer);
});

/** Send one now, so the owner can see the whole path works before trusting it. */
route('POST', '/api/backup/email', async () => {
  const out = await emailBackup({ manual: true });
  return { ...out, status: backupStatus() };
});

route('POST', '/api/messages/:id/retry', async ({ params }) => {
  const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(params.id);
  if (!msg) throw httpError(404, 'Message not found');
  const result = await deliverMessage(msg);
  return { ok: result.ok, status: result.status, detail: result.detail };
});

route('POST', '/api/messages/test', async ({ req }) => {
  const b = checkBody(await readJson(req), {
    channel: s.oneOf(['email', 'sms']),
    to: s.str(200),
  });
  return sendTestMessage(b);
});

/**
 * Send one test message and log it like any other.
 *
 * Exported because the platform's control API sends one too, the moment it
 * finishes connecting a provider: a green tick that nobody earned is the kind
 * that fails at nine o'clock on a Saturday.
 */
export async function sendTestMessage(b) {
  const channel = b.channel === 'sms' ? 'sms' : 'email';
  const target = str(b.to, 200) || (channel === 'sms' ? getSetting('business_phone') : getSetting('business_email'));
  if (!target) throw httpError(400, 'No destination — set your business email/phone first');
  const testHtml = channel === 'email' ? renderEmail({
    heading: 'Your emails are working',
    greeting: 'Hi there,',
    paragraphs: [
      `This is a test from ${getSetting('business_name', 'Kairo')}. If you're reading this, your email is set up —`
      + ' confirmations, reminders, receipts and review requests will look just like this.',
    ],
    details: [['Status', 'Connected'], ['Sent from', getSetting('notif_from_email', '')]],
  }) : '';
  const info = db.prepare(
    `INSERT INTO messages (channel, kind, to_addr, subject, body, html, status, send_after)
     VALUES (?, 'test', ?, ?, ?, ?, 'queued', '')`
  ).run(channel, target,
        'Kairo test message', `Test from ${getSetting('business_name', 'Kairo')}: texts are working. Your clients' reminders will arrive just like this.`, testHtml);
  const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(info.lastInsertRowid);
  const result = await deliverMessage(msg);
  return { ok: result.ok, status: result.status, detail: result.detail };
}

// ---------------------------------------------------------------------------
// Invoices & payments
// ---------------------------------------------------------------------------

export const INVOICE_SELECT = `
  SELECT i.*,
    c.first_name || CASE WHEN c.last_name != '' THEN ' ' || c.last_name ELSE '' END AS client_name,
    c.email AS client_email, c.phone AS client_phone,
    COALESCE((SELECT CAST(ROUND(SUM(qty * unit_cents)) AS INTEGER) FROM invoice_items WHERE invoice_id = i.id), 0) AS subtotal_cents,
    COALESCE((SELECT SUM(amount_cents) FROM payments WHERE invoice_id = i.id), 0) AS paid_cents
  FROM invoices i
  LEFT JOIN clients c ON c.id = i.client_id`;

// Worked out in one place, shared with the receipts (src/invoice-math.js).
export { invoiceTotals };

/** 1 when this salon's prices include GST (the Australian rule), stamped on each new invoice. */
const pricesIncludeTax = () => (getSetting('prices_include_tax', '1') === '0' ? 0 : 1);

function getInvoice(id) {
  const inv = db.prepare(`${INVOICE_SELECT} WHERE i.id = ?`).get(id);
  if (!inv) throw httpError(404, 'Invoice not found');
  inv.items = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id').all(id);
  inv.payments = db.prepare('SELECT * FROM payments WHERE invoice_id = ? ORDER BY paid_at, id').all(id);
  return invoiceTotals(inv);
}

/** Flip a non-void invoice to `paid` when fully covered, back to `sent` otherwise. */
function refreshPaidStatus(id) {
  const inv = db.prepare(`${INVOICE_SELECT} WHERE i.id = ?`).get(id);
  if (!inv || inv.status === 'void' || inv.status === 'draft') return;
  invoiceTotals(inv);
  const next = inv.paid_cents >= inv.total_cents && inv.total_cents > 0 ? 'paid' : 'sent';
  if (next !== inv.status) db.prepare('UPDATE invoices SET status = ? WHERE id = ?').run(next, id);
}

route('GET', '/api/invoices', async ({ query }) => {
  const conds = [], args = [];
  const status = query.get('status');
  if (status && INVOICE_STATUSES.has(status)) { conds.push('i.status = ?'); args.push(status); }
  const q = str(query.get('q'), 100);
  if (q) {
    conds.push("(i.number LIKE ? OR c.first_name || ' ' || c.last_name LIKE ?)");
    args.push(`%${q}%`, `%${q}%`);
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const rows = db.prepare(`${INVOICE_SELECT} ${where} ORDER BY i.id DESC LIMIT 500`).all(...args);
  return rows.map(invoiceTotals);
});

route('GET', '/api/invoices/:id', async ({ params }) => getInvoice(params.id));

function writeItems(invoiceId, items) {
  db.prepare('DELETE FROM invoice_items WHERE invoice_id = ?').run(invoiceId);
  const ins = db.prepare('INSERT INTO invoice_items (invoice_id, description, qty, unit_cents) VALUES (?, ?, ?, ?)');
  for (const it of items || []) {
    const desc = str(it.description, 300);
    if (!desc) continue;
    const qty = Math.max(0, Number(it.qty) || 1);
    const cents = Math.max(0, Math.round(Number(it.unit_cents) || 0));
    ins.run(invoiceId, desc, qty, cents);
  }
}

route('POST', '/api/invoices', async ({ req }) => {
  const b = checkBody(await readJson(req), INVOICE_SCHEMA);
  const clientId = Number(b.client_id) || null;
  const issue = isDateStr(b.issue_date) ? b.issue_date : bizToday();
  const dueDays = clampInt(getSetting('invoice_due_days', '7'), 0, 365, 7);
  const due = isDateStr(b.due_date) ? b.due_date : addDays(issue, dueDays);
  const taxRate = Number.isFinite(Number(b.tax_rate)) ? Number(b.tax_rate) : Number(getSetting('tax_rate', '0'));
  const status = INVOICE_STATUSES.has(b.status) ? b.status : 'draft';
  const info = db.prepare(
    `INSERT INTO invoices (number, client_id, appointment_id, issue_date, due_date, status, tax_rate, tax_inclusive, discount_cents, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(nextInvoiceNumber(), clientId, Number(b.appointment_id) || null, issue, due, status, taxRate, pricesIncludeTax(),
        Math.max(0, Math.round(Number(b.discount_cents) || 0)), str(b.notes, 2000));
  writeItems(Number(info.lastInsertRowid), b.items);
  return getInvoice(Number(info.lastInsertRowid));
});

/**
 * A service added to an appointment after its bill was started goes on that
 * bill too, so checkout always shows the whole visit. Only adds: a line the
 * owner already has (or has edited) is left alone. A bill that is paid or
 * void is a closed record and isn't touched.
 */
function billNewServices(apptId) {
  const inv = db.prepare(
    "SELECT id FROM invoices WHERE appointment_id = ? AND status IN ('draft', 'sent') LIMIT 1"
  ).get(apptId);
  if (!inv) return;
  const onBill = db.prepare('SELECT description FROM invoice_items WHERE invoice_id = ?').all(inv.id)
    .map((r) => r.description);
  const add = db.prepare('INSERT INTO invoice_items (invoice_id, description, qty, unit_cents) VALUES (?, ?, 1, ?)');
  for (const svc of apptServiceRows(apptId)) {
    const i = onBill.indexOf(svc.name);
    if (i >= 0) onBill.splice(i, 1); // each line on the bill covers one service
    else add.run(inv.id, svc.name, svc.price_cents || 0);
  }
}

route('POST', '/api/invoices/from-appointment', async ({ req }) => {
  const { appointment_id } = checkBody(await readJson(req), { appointment_id: s.num({ required: true }) });
  const appt = db.prepare(`${APPT_SELECT} WHERE a.id = ?`).get(Number(appointment_id));
  if (!appt) throw httpError(404, 'Appointment not found');
  if (appt.invoice_id) {
    billNewServices(appt.id);
    return getInvoice(appt.invoice_id);
  }
  const issue = bizToday();
  const dueDays = clampInt(getSetting('invoice_due_days', '7'), 0, 365, 7);
  const info = db.prepare(
    `INSERT INTO invoices (number, client_id, appointment_id, issue_date, due_date, status, tax_rate, tax_inclusive)
     VALUES (?, ?, ?, ?, ?, 'draft', ?, ?)`
  ).run(nextInvoiceNumber(), appt.client_id, appt.id, issue, addDays(issue, dueDays), Number(getSetting('tax_rate', '0')), pricesIncludeTax());
  const invId = Number(info.lastInsertRowid);
  // Bill every service on the appointment (multi-service bookings become
  // multiple line items); fall back to the primary service for legacy rows.
  const services = apptServiceRows(appt.id);
  const lineItem = db.prepare('INSERT INTO invoice_items (invoice_id, description, qty, unit_cents) VALUES (?, ?, 1, ?)');
  if (services.length) {
    for (const svc of services) lineItem.run(invId, svc.name, svc.price_cents || 0);
  } else if (appt.service_id) {
    lineItem.run(invId, appt.service_name, appt.service_price_cents || 0);
  }
  // an online deposit already collected counts as a payment on this invoice
  if (appt.deposit_status === 'paid' && appt.deposit_cents > 0) {
    db.prepare("UPDATE invoices SET status = 'sent' WHERE id = ?").run(invId);
    db.prepare('INSERT INTO payments (invoice_id, amount_cents, method, paid_at, note) VALUES (?, ?, ?, ?, ?)')
      .run(invId, appt.deposit_cents, 'card', `${bizToday()} 00:00:00`,
        appt.pay_provider === 'manual'
          ? 'Paid on the booking link, confirmed by the salon'
          : 'Online booking deposit (Stripe)');
    refreshPaidStatus(invId);
  }
  return getInvoice(invId);
});

route('PUT', '/api/invoices/:id', async ({ req, params }) => {
  const existing = db.prepare('SELECT * FROM invoices WHERE id = ?').get(params.id);
  if (!existing) throw httpError(404, 'Invoice not found');
  const b = checkBody(await readJson(req), INVOICE_SCHEMA);
  db.prepare(
    'UPDATE invoices SET client_id = ?, issue_date = ?, due_date = ?, tax_rate = ?, discount_cents = ?, notes = ? WHERE id = ?'
  ).run(
    Number(b.client_id) || existing.client_id,
    isDateStr(b.issue_date) ? b.issue_date : existing.issue_date,
    isDateStr(b.due_date) ? b.due_date : existing.due_date,
    Number.isFinite(Number(b.tax_rate)) ? Number(b.tax_rate) : existing.tax_rate,
    Math.max(0, Math.round(Number(b.discount_cents) || 0)),
    str(b.notes, 2000),
    params.id
  );
  if (b.items) writeItems(params.id, b.items);
  refreshPaidStatus(params.id);
  return getInvoice(params.id);
});

route('PATCH', '/api/invoices/:id/status', async ({ req, params }) => {
  const { status } = checkBody(await readJson(req), { status: s.oneOf(['draft', 'sent', 'paid', 'void'], { required: true }) });
  if (!INVOICE_STATUSES.has(status)) throw httpError(400, 'Invalid status');
  if (!db.prepare('SELECT id FROM invoices WHERE id = ?').get(params.id)) throw httpError(404, 'Invoice not found');
  db.prepare('UPDATE invoices SET status = ? WHERE id = ?').run(status, params.id);
  if (status === 'sent') refreshPaidStatus(params.id);
  return getInvoice(params.id);
});

route('DELETE', '/api/invoices/:id', async ({ params }) => {
  db.prepare('DELETE FROM invoices WHERE id = ?').run(params.id);
  return { ok: true };
});

route('POST', '/api/invoices/:id/payments', async ({ req, params }) => {
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(params.id);
  if (!inv) throw httpError(404, 'Invoice not found');
  if (inv.status === 'void') throw httpError(400, 'Cannot record a payment on a void invoice');
  const b = checkBody(await readJson(req), {
    amount_cents: s.num({ min: 1, max: 100_000_000, required: true }),
    method: s.oneOf(['card', 'square', 'cash', 'transfer', 'other']),
    note: s.str(500),
  });
  const amount = Math.round(Number(b.amount_cents));
  if (!Number.isFinite(amount) || amount <= 0) throw httpError(400, 'Payment amount must be positive');
  const method = PAY_METHODS.has(b.method) ? b.method : 'card';
  db.prepare('INSERT INTO payments (invoice_id, amount_cents, method, paid_at, note) VALUES (?, ?, ?, ?, ?)')
    .run(params.id, amount, method, bizStamp(), str(b.note, 500));
  if (inv.status === 'draft') db.prepare("UPDATE invoices SET status = 'sent' WHERE id = ?").run(params.id);
  refreshPaidStatus(params.id);
  const updated = getInvoice(params.id);
  queueReceiptMessage(Number(params.id), { amountCents: amount, method, balanceCents: Math.max(0, updated.balance_cents) });
  processQueue().catch(() => {});
  return updated;
});

// ---------------------------------------------------------------------------
// Products (retail inventory sold at the POS counter)
// ---------------------------------------------------------------------------

const PRODUCT_SCHEMA = {
  name: s.str(150, { required: true }),
  category: s.str(80), supplier: s.str(120),
  sku: s.str(60), barcode: s.str(60),
  retail_cents: s.num({ min: 0, max: 100_000_000 }),
  cost_cents: s.num({ min: 0, max: 100_000_000 }),
  stock_qty: s.num({ min: 0, max: 1_000_000 }),
  low_stock_at: s.num({ min: 0, max: 100_000 }),
  image: s.str(900_000), taxable: s.bool(), active: s.bool(),
};

function productBody(b) {
  const image = str(b.image, 900_000);
  if (image && !isImageDataUri(image)) throw httpError(400, 'Product image must be an uploaded image');
  return [
    str(b.name, 150), str(b.category, 80) || 'General', str(b.supplier, 120),
    str(b.sku, 60), str(b.barcode, 60),
    clampInt(b.retail_cents, 0, 100_000_000, 0), clampInt(b.cost_cents, 0, 100_000_000, 0),
    clampInt(b.stock_qty, 0, 1_000_000, 0), clampInt(b.low_stock_at, 0, 100_000, 3),
    image, b.taxable === false ? 0 : 1, b.active === false ? 0 : 1,
  ];
}

route('GET', '/api/products', async ({ query }) => {
  const q = str(query.get('q'), 100);
  const all = query.get('all') === '1'; // include archived
  const conds = all ? [] : ['active = 1'];
  const args = [];
  if (q) {
    conds.push('(name LIKE ? OR sku LIKE ? OR barcode LIKE ? OR category LIKE ?)');
    const like = `%${q}%`;
    args.push(like, like, like, like);
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  return db.prepare(`SELECT * FROM products ${where} ORDER BY category, name LIMIT 1000`).all(...args);
});

route('POST', '/api/products', async ({ req }) => {
  const b = checkBody(await readJson(req), PRODUCT_SCHEMA);
  if (!str(b.name)) throw httpError(400, 'Product name is required');
  const info = db.prepare(
    `INSERT INTO products (name, category, supplier, sku, barcode, retail_cents, cost_cents, stock_qty, low_stock_at, image, taxable, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(...productBody(b));
  return db.prepare('SELECT * FROM products WHERE id = ?').get(info.lastInsertRowid);
});

route('PUT', '/api/products/:id', async ({ req, params }) => {
  if (!db.prepare('SELECT id FROM products WHERE id = ?').get(params.id)) throw httpError(404, 'Product not found');
  const b = checkBody(await readJson(req), PRODUCT_SCHEMA);
  db.prepare(
    `UPDATE products SET name = ?, category = ?, supplier = ?, sku = ?, barcode = ?, retail_cents = ?,
       cost_cents = ?, stock_qty = ?, low_stock_at = ?, image = ?, taxable = ?, active = ? WHERE id = ?`
  ).run(...productBody(b), params.id);
  return db.prepare('SELECT * FROM products WHERE id = ?').get(params.id);
});

route('DELETE', '/api/products/:id', async ({ params }) => {
  // Products that were ever sold are archived (history must keep pointing at
  // them); never-sold products can be removed outright.
  const sold = db.prepare('SELECT 1 FROM invoice_items WHERE product_id = ? LIMIT 1').get(params.id);
  if (sold) db.prepare('UPDATE products SET active = 0 WHERE id = ?').run(params.id);
  else db.prepare('DELETE FROM products WHERE id = ?').run(params.id);
  return { ok: true, archived: Boolean(sold) };
});

// ---------------------------------------------------------------------------
// Point of Sale. The server re-prices every line from the database (client
// input chooses WHAT is sold, never what it costs), wraps invoice + items in
// a transaction, and records payment + stock exactly once — verified against
// Stripe directly (pull model), so no webhook is needed and nothing can be
// spoofed from the browser.
// ---------------------------------------------------------------------------

const POS_SALE_SCHEMA = {
  client_id: s.num(), appointment_id: s.num(),
  items: s.arr(s.obj({
    type: s.oneOf(['service', 'product', 'custom'], { required: true }),
    id: s.num(),
    description: s.str(150),
    qty: s.num({ min: 1, max: 999 }),
    unit_cents: s.num({ min: 0, max: 100_000_000 }),
  }), 50, { required: true }),
  discount_cents: s.num({ min: 0, max: 100_000_000 }),
  method: s.oneOf(['stripe', 'square', 'cash', 'other'], { required: true }),
  origin: s.str(300),
};

/** Re-price sale lines from the database; returns rows ready for invoice_items. */
function posPriceItems(items) {
  if (!items.length) throw httpError(400, 'Add at least one item to the sale');
  return items.map((it) => {
    const qty = clampInt(it.qty, 1, 999, 1);
    if (it.type === 'service') {
      const svc = db.prepare('SELECT * FROM services WHERE id = ?').get(Number(it.id));
      if (!svc) throw httpError(400, 'One of the services no longer exists');
      // "From $X" services: staff set the final price at checkout; it can't be
      // below the advertised floor.
      let unit = svc.price_cents;
      if (svc.price_type === 'from' && it.unit_cents != null) {
        unit = Math.max(svc.price_cents, clampInt(it.unit_cents, 0, 100_000_000, svc.price_cents));
      }
      return { description: svc.name, qty, unit_cents: unit, product_id: null };
    }
    if (it.type === 'product') {
      const p = db.prepare('SELECT * FROM products WHERE id = ? AND active = 1').get(Number(it.id));
      if (!p) throw httpError(400, 'One of the products is unavailable');
      if (p.stock_qty < qty) throw httpError(409, `Only ${p.stock_qty} × ${p.name} left in stock`);
      return { description: p.name, qty, unit_cents: p.retail_cents, product_id: p.id };
    }
    // custom line — description + amount are the staff's own entry
    const desc = str(it.description, 150);
    if (!desc) throw httpError(400, 'Custom items need a description');
    return { description: desc, qty, unit_cents: clampInt(it.unit_cents, 0, 100_000_000, 0), product_id: null };
  });
}

/** Decrement stock for a sale's product lines — exactly once per invoice. */
function fulfillPosStock(invoiceId) {
  const inv = db.prepare('SELECT pos_fulfilled FROM invoices WHERE id = ?').get(invoiceId);
  if (!inv || inv.pos_fulfilled) return;
  const lines = db.prepare('SELECT product_id, qty FROM invoice_items WHERE invoice_id = ? AND product_id IS NOT NULL').all(invoiceId);
  for (const l of lines) {
    db.prepare('UPDATE products SET stock_qty = MAX(0, stock_qty - ?) WHERE id = ?').run(Math.round(l.qty), l.product_id);
  }
  db.prepare('UPDATE invoices SET pos_fulfilled = 1 WHERE id = ?').run(invoiceId);
}

/** Record a verified Stripe POS payment idempotently (dedupe on payment intent). */
function recordPosStripePayment(invoiceId, amountCents, paymentIntent) {
  if (paymentIntent && db.prepare('SELECT 1 FROM payments WHERE invoice_id = ? AND stripe_pi = ?').get(invoiceId, paymentIntent)) {
    return false; // already recorded — a poll race or double status call
  }
  db.prepare('INSERT INTO payments (invoice_id, amount_cents, method, paid_at, note, stripe_pi) VALUES (?, ?, ?, ?, ?, ?)')
    .run(invoiceId, amountCents, 'card', bizStamp(), 'POS — paid via Stripe', paymentIntent || '');
  return true;
}

route('POST', '/api/pos/sale', async ({ req }) => {
  const b = checkBody(await readJson(req), POS_SALE_SCHEMA);
  const priced = posPriceItems(b.items);
  const clientId = Number(b.client_id) || null;
  const apptId = Number(b.appointment_id) || null;
  const discount = clampInt(b.discount_cents, 0, 100_000_000, 0);
  const taxRate = Number(getSetting('tax_rate', '0')) || 0;
  const inclusive = pricesIncludeTax();

  const subtotal = priced.reduce((sum, l) => sum + l.qty * l.unit_cents, 0);
  if (discount > subtotal) throw httpError(400, 'Discount cannot exceed the subtotal');
  // The same sum the invoice will show, so the card is charged what it says.
  const total = Math.round(invoiceTotals({ subtotal_cents: subtotal, discount_cents: discount, tax_rate: taxRate, tax_inclusive: inclusive, paid_cents: 0 }).total_cents);
  if (total <= 0) throw httpError(400, 'Sale total must be above zero');
  if (b.method === 'stripe' && total < 50) throw httpError(400, 'Card payments need a total of at least 50 cents');

  const issue = bizToday();
  db.exec('BEGIN');
  let invId;
  try {
    const info = db.prepare(
      `INSERT INTO invoices (number, client_id, appointment_id, issue_date, due_date, status, tax_rate, tax_inclusive, discount_cents)
       VALUES (?, ?, ?, ?, ?, 'sent', ?, ?, ?)`
    ).run(nextInvoiceNumber(), clientId, apptId, issue, issue, taxRate, inclusive, discount);
    invId = Number(info.lastInsertRowid);
    const insItem = db.prepare('INSERT INTO invoice_items (invoice_id, description, qty, unit_cents, product_id) VALUES (?, ?, ?, ?, ?)');
    for (const l of priced) insItem.run(invId, l.description, l.qty, l.unit_cents, l.product_id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  if (b.method === 'cash' || b.method === 'other' || b.method === 'square') {
    // Paid on the spot (cash, bank transfer, or a card charged on the owner's
    // own Square reader/terminal): record, fulfil stock, receipt — all now.
    const note = b.method === 'square' ? 'POS — card charged on Square' : 'POS sale';
    db.prepare('INSERT INTO payments (invoice_id, amount_cents, method, paid_at, note) VALUES (?, ?, ?, ?, ?)')
      .run(invId, total, b.method, bizStamp(), note);
    refreshPaidStatus(invId);
    fulfillPosStock(invId);
    const updated = getInvoice(invId);
    queueReceiptMessage(invId, { amountCents: total, method: b.method, balanceCents: 0 });
    processQueue().catch(() => {});
    return { paid: true, invoice_id: invId, total_cents: total, invoice: updated };
  }

  // Card via Stripe Checkout. If Stripe rejects (bad key, offline), the sale
  // is voided so no half-finished invoice lingers — staff just retry or take cash.
  if (!stripeConfigured()) {
    db.prepare("UPDATE invoices SET status = 'void', notes = 'POS: Stripe not configured' WHERE id = ?").run(invId);
    throw httpError(400, 'Card payments need a Stripe key first (Settings → Online deposits)');
  }
  try {
    const origin = str(b.origin, 300) || `http://localhost:${process.env.PORT || 4820}`;
    const taxLabel = taxRate > 0 ? ` (incl. ${taxRate}% GST/tax)` : '';
    const items = discount > 0 || (taxRate > 0 && !inclusive)
      // One consolidated line keeps Stripe's total exactly equal to ours after
      // a discount or tax added on top; itemized lines otherwise (GST already
      // inside the prices leaves them adding up to the total as they are).
      ? [{ description: `Sale at ${getSetting('business_name', 'salon')}${taxLabel}`, qty: 1, unit_cents: total }]
      : priced;
    const idemToken = crypto.randomBytes(12).toString('hex');
    db.prepare('UPDATE invoices SET pos_token = ? WHERE id = ?').run(idemToken, invId);
    const session = await createPosCheckout({ invoiceId: invId, items, origin, idemToken });
    db.prepare('UPDATE invoices SET stripe_session_id = ? WHERE id = ?').run(session.session_id, invId);
    return { paid: false, invoice_id: invId, total_cents: total, checkout_url: session.url };
  } catch (err) {
    db.prepare("UPDATE invoices SET status = 'void', notes = ? WHERE id = ?").run(`POS: Stripe error — ${str(err.message, 300)}`, invId);
    throw httpError(502, `Card payment could not start: ${err.message}`);
  }
});

route('GET', '/api/pos/status/:id', async ({ params }) => {
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(params.id);
  if (!inv) throw httpError(404, 'Sale not found');
  if (inv.status === 'paid') {
    return { paid: true, invoice: getInvoice(inv.id) };
  }
  if (inv.status === 'void') return { paid: false, void: true };
  if (!inv.stripe_session_id) return { paid: false, pending: true };
  try {
    const check = await verifyPosSession(inv.stripe_session_id);
    if (!check.paid) return { paid: false, pending: true };
    // Verified with Stripe — record once (poll races dedupe on the intent).
    recordPosStripePayment(inv.id, check.amount_cents, check.payment_intent);
    refreshPaidStatus(inv.id);
    fulfillPosStock(inv.id);
    const updated = getInvoice(inv.id);
    if (updated.status === 'paid') {
      queueReceiptMessage(inv.id, { amountCents: check.amount_cents, method: 'card', balanceCents: 0 });
      processQueue().catch(() => {});
    }
    return { paid: updated.status === 'paid', invoice: updated };
  } catch {
    return { paid: false, pending: true }; // Stripe unreachable — keep polling
  }
});

// Refunds: full or partial; Stripe-paid sales are refunded at Stripe first
// (idempotent per amount), and product lines can restock. The invoice keeps
// its Paid status — the refund lives in payment history and reduces revenue.
route('POST', '/api/invoices/:id/refund', async ({ req, params }) => {
  const inv = getInvoice(params.id);
  const b = checkBody(await readJson(req), {
    amount_cents: s.num({ min: 1, max: 100_000_000 }),
    restock: s.bool(),
    note: s.str(300),
  });
  const paidIn = inv.payments.filter((p) => p.amount_cents > 0).reduce((sum, p) => sum + p.amount_cents, 0);
  const refunded = inv.payments.filter((p) => p.amount_cents < 0).reduce((sum, p) => sum - p.amount_cents, 0);
  const refundable = paidIn - refunded;
  const amount = b.amount_cents != null ? Math.round(Number(b.amount_cents)) : refundable;
  if (refundable <= 0) throw httpError(400, 'Nothing left to refund on this invoice');
  if (amount <= 0 || amount > refundable) throw httpError(400, `Refund must be between 1 and ${refundable} cents`);

  // Refund at Stripe first when the money went through Stripe.
  const stripePay = inv.payments.find((p) => p.stripe_pi && p.amount_cents > 0);
  let stripeRefundId = '';
  if (stripePay) {
    const r = await createStripeRefund(stripePay.stripe_pi, amount, refunded); // throws on Stripe failure — nothing recorded
    stripeRefundId = r.refund_id;
  }
  db.prepare('INSERT INTO payments (invoice_id, amount_cents, method, paid_at, note, stripe_pi) VALUES (?, ?, ?, ?, ?, ?)')
    .run(inv.id, -amount, stripePay ? 'card' : 'cash',
         bizStamp(),
         str(b.note, 300) || (stripeRefundId ? `Refund (Stripe ${stripeRefundId})` : 'Refund'),
         stripeRefundId);

  // Full refunds can put product stock back on the shelf.
  if (b.restock && amount === refundable) {
    const lines = db.prepare('SELECT product_id, qty FROM invoice_items WHERE invoice_id = ? AND product_id IS NOT NULL').all(inv.id);
    for (const l of lines) db.prepare('UPDATE products SET stock_qty = stock_qty + ? WHERE id = ?').run(Math.round(l.qty), l.product_id);
  }
  return getInvoice(inv.id);
});

route('DELETE', '/api/invoices/:id/payments/:pid', async ({ params }) => {
  db.prepare('DELETE FROM payments WHERE id = ? AND invoice_id = ?').run(params.pid, params.id);
  refreshPaidStatus(params.id);
  return getInvoice(params.id);
});

function addDays(date, days) {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Reviews (staff-facing)
// ---------------------------------------------------------------------------

const REVIEW_SELECT = `
  SELECT r.*,
    c.first_name || CASE WHEN c.last_name != '' THEN ' ' || c.last_name ELSE '' END AS client_name,
    s.name AS staff_name, a.date AS appt_date, sv.name AS service_name
  FROM reviews r
  LEFT JOIN clients c ON c.id = r.client_id
  LEFT JOIN staff s ON s.id = r.staff_id
  LEFT JOIN appointments a ON a.id = r.appointment_id
  LEFT JOIN services sv ON sv.id = a.service_id`;

route('GET', '/api/reviews', async ({ query }) => {
  const minRating = clampInt(query.get('max_rating'), 1, 5, 0);
  const where = minRating ? `WHERE r.rating <= ${minRating}` : '';
  const rows = db.prepare(`${REVIEW_SELECT} ${where} ORDER BY r.created_at DESC LIMIT 300`).all();
  const stats = db.prepare('SELECT COUNT(*) AS n, COALESCE(AVG(rating), 0) AS avg FROM reviews').get();
  const monthAgo = addDays(bizToday(), -30);
  const recent = db.prepare("SELECT COUNT(*) AS n FROM reviews WHERE created_at >= ?").get(`${monthAgo} 00:00:00`).n;
  return { reviews: rows, total: stats.n, average: Math.round(stats.avg * 10) / 10, last_30d: recent };
});

route('PUT', '/api/reviews/:id/response', async ({ req, params }) => {
  if (!db.prepare('SELECT id FROM reviews WHERE id = ?').get(params.id)) throw httpError(404, 'Review not found');
  const { response } = checkBody(await readJson(req), { response: s.str(2000) });
  db.prepare('UPDATE reviews SET response = ? WHERE id = ?').run(str(response, 2000), params.id);
  return db.prepare(`${REVIEW_SELECT} WHERE r.id = ?`).get(params.id);
});

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

route('GET', '/api/dashboard', async ({ query }) => {
  // The day this panel is about, and the minute it is measured against.
  //
  // The business's own zone is the default. The owner's device can override it
  // (?date=&now_min=), and normally does: the calendar has always drawn the
  // day the phone is standing in, so the dashboard follows the same clock and
  // the two can't tell the owner different things. A misconfigured zone then
  // shows up as a warning on the panel instead of as yesterday's appointments.
  const server = bizNow();
  const asked = query.get('date');
  const today = isDateStr(asked) ? asked : server.date;
  // Out of range is a broken caller, not a preference — fall back to the
  // business's own clock rather than pinning the day to 23:59.
  const askedMin = Number.parseInt(query.get('now_min'), 10);
  const nowMin = Number.isInteger(askedMin) && askedMin >= 0 && askedMin <= 1439 ? askedMin : server.min;
  const weekAgo = addDays(today, -6);
  const monthAgo = addDays(today, -29);

  const todayRow = db.prepare(
    `SELECT COUNT(*) AS n, COALESCE(SUM(sv.price_cents), 0) AS expected
     FROM appointments a LEFT JOIN services sv ON sv.id = a.service_id
     WHERE a.date = ? AND a.status NOT IN ('cancelled', 'no_show')`
  ).get(today);

  const weekRevenue = db.prepare(
    'SELECT COALESCE(SUM(amount_cents), 0) AS v FROM payments WHERE substr(paid_at, 1, 10) >= ?'
  ).get(weekAgo).v;

  const outstanding = db.prepare(
    `SELECT COALESCE(SUM(t.balance), 0) AS v FROM (
       SELECT CAST(ROUND((COALESCE((SELECT SUM(qty * unit_cents) FROM invoice_items WHERE invoice_id = i.id), 0) - i.discount_cents)
              * (CASE WHEN i.tax_inclusive = 1 THEN 1 ELSE 1 + i.tax_rate / 100 END)) AS INTEGER)
              - COALESCE((SELECT SUM(amount_cents) FROM payments WHERE invoice_id = i.id), 0) AS balance
       FROM invoices i WHERE i.status = 'sent'
     ) t WHERE t.balance > 0`
  ).get().v;

  const clientsTotal = db.prepare('SELECT COUNT(*) AS n FROM clients').get().n;
  const clientsNew = db.prepare("SELECT COUNT(*) AS n FROM clients WHERE substr(created_at, 1, 10) >= ?").get(monthAgo).n;

  const upcoming = db.prepare(
    `${APPT_SELECT}
     WHERE a.date >= ? AND a.status IN ('booked', 'confirmed')
     ORDER BY a.date, a.start_min LIMIT 8`
  ).all(today);

  // ---- Today at a glance -------------------------------------------------
  // The full run of the day, plus what's next, where the gaps are and what has
  // actually been taken so far — the operational view the owner opens on.
  const todayAppts = db.prepare(
    `${APPT_SELECT} WHERE a.date = ? ORDER BY a.start_min`
  ).all(today);
  const liveToday = todayAppts.filter((a) => a.status !== 'cancelled' && a.status !== 'no_show');

  const doneCount = liveToday.filter((a) => a.status === 'completed' || a.end_min <= nowMin).length;
  const next = liveToday.find((a) => a.start_min > nowMin && a.status !== 'completed') || null;
  const inProgress = liveToday.find((a) => a.start_min <= nowMin && a.end_min > nowMin && a.status !== 'completed') || null;

  const takingsToday = db.prepare(
    'SELECT COALESCE(SUM(amount_cents), 0) AS v FROM payments WHERE substr(paid_at, 1, 10) = ?'
  ).get(today).v;

  // Free windows left in the day: opening hours minus appointments and blocks,
  // from now onwards, so the owner can see where they could fit someone in.
  const gaps = [];
  const todayHours = hoursFor(today);
  if (todayHours) {
    const openM = todayHours.open;
    const closeM = todayHours.close;
    const busy = [
      ...liveToday.map((a) => ({ start_min: a.start_min, end_min: a.end_min })),
      ...db.prepare('SELECT start_min, end_min FROM time_blocks WHERE date = ?').all(today),
    ].sort((a, b) => a.start_min - b.start_min);
    let cursor = Math.max(openM, Math.floor(nowMin / 15) * 15);
    for (const b of busy) {
      if (b.end_min <= cursor) continue;
      if (b.start_min > cursor) gaps.push({ start_min: cursor, end_min: Math.min(b.start_min, closeM) });
      cursor = Math.max(cursor, b.end_min);
      if (cursor >= closeM) break;
    }
    if (cursor < closeM) gaps.push({ start_min: cursor, end_min: closeM });
  }
  const openGaps = gaps.filter((g) => g.end_min - g.start_min >= 15);

  // ---- Client growth & retention ----------------------------------------
  const visitCounts = db.prepare(
    `SELECT client_id, COUNT(*) AS n, MAX(date) AS last_date FROM appointments
     WHERE client_id IS NOT NULL AND status NOT IN ('cancelled', 'no_show')
     GROUP BY client_id`
  ).all();
  const byClient = new Map(visitCounts.map((r) => [r.client_id, r]));

  // New vs returning across the last 30 days: an appointment counts as
  // "returning" when that client had an earlier visit before it.
  const recentAppts = db.prepare(
    `SELECT client_id, date FROM appointments
     WHERE date >= ? AND date <= ? AND client_id IS NOT NULL AND status NOT IN ('cancelled', 'no_show')
     ORDER BY date`
  ).all(monthAgo, today);
  const firstVisit = new Map(
    db.prepare(
      `SELECT client_id, MIN(date) AS first_date FROM appointments
       WHERE client_id IS NOT NULL AND status NOT IN ('cancelled', 'no_show') GROUP BY client_id`
    ).all().map((r) => [r.client_id, r.first_date])
  );
  let newVisits = 0, returningVisits = 0;
  for (const a of recentAppts) {
    if (firstVisit.get(a.client_id) === a.date) newVisits++; else returningVisits++;
  }

  // Rebooking rate: of the clients seen in the 30 days before last month, how
  // many came back again afterwards. A plain, honest loyalty read.
  const priorStart = addDays(today, -59), priorEnd = addDays(today, -30);
  const priorClients = db.prepare(
    `SELECT DISTINCT client_id FROM appointments
     WHERE date >= ? AND date <= ? AND client_id IS NOT NULL AND status NOT IN ('cancelled', 'no_show')`
  ).all(priorStart, priorEnd).map((r) => r.client_id);
  const cameBack = priorClients.filter((id) => {
    const r = byClient.get(id);
    return r && r.last_date > priorEnd;
  }).length;
  const rebookRate = priorClients.length ? Math.round((cameBack / priorClients.length) * 100) : null;

  // Lapsed regulars: 2+ past visits but nothing in 8 weeks and nothing booked.
  const lapsedCutoff = addDays(today, -56);
  const booked = new Set(
    db.prepare("SELECT DISTINCT client_id FROM appointments WHERE date >= ? AND status IN ('booked','confirmed') AND client_id IS NOT NULL").all(today).map((r) => r.client_id)
  );
  const lapsedRows = visitCounts
    .filter((r) => r.n >= 2 && r.last_date < lapsedCutoff && !booked.has(r.client_id))
    .sort((a, b) => (b.n - a.n) || (a.last_date < b.last_date ? -1 : 1))
    .slice(0, 6);
  const lapsed = lapsedRows.map((r) => {
    const c = db.prepare('SELECT id, first_name, last_name, phone, email FROM clients WHERE id = ?').get(r.client_id);
    return c ? { ...c, visits: r.n, last_visit: r.last_date } : null;
  }).filter(Boolean);
  const lapsedCount = visitCounts.filter((r) => r.n >= 2 && r.last_date < lapsedCutoff && !booked.has(r.client_id)).length;

  const revenueByDay = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(today, -i);
    const v = db.prepare('SELECT COALESCE(SUM(amount_cents), 0) AS v FROM payments WHERE substr(paid_at, 1, 10) = ?').get(d).v;
    revenueByDay.push({ date: d, cents: v });
  }

  const rhythmRows = db.prepare(
    `SELECT (start_min / 60) AS hour, COUNT(*) AS n FROM appointments
     WHERE date >= ? AND date <= ? AND status NOT IN ('cancelled') GROUP BY hour ORDER BY hour`
  ).all(monthAgo, today);
  const bookingsByHour = rhythmRows.map((r) => ({ hour: r.hour, count: r.n }));

  const topServices = db.prepare(
    `SELECT sv.name, COUNT(*) AS n, COALESCE(SUM(sv.price_cents), 0) AS revenue_cents
     FROM appointments a JOIN services sv ON sv.id = a.service_id
     WHERE a.date >= ? AND a.status NOT IN ('cancelled', 'no_show')
     GROUP BY sv.id ORDER BY n DESC LIMIT 5`
  ).all(monthAgo);

  return {
    today: {
      date: today,
      count: todayRow.n,
      expected_cents: todayRow.expected,
      takings_cents: takingsToday,
      done_count: doneCount,
      remaining_count: Math.max(0, liveToday.length - doneCount),
      now_min: nowMin,
      // What the business's configured zone believes, whether or not it was
      // used. The panel compares this with the device to tell the owner their
      // time zone is wrong — which still matters even when the panel itself
      // reads correctly, because reminders and the booking page use the zone.
      server_date: server.date,
      server_now_min: server.min,
      is_open_day: isOpenDay(today),
      appointments: liveToday,
      cancelled_count: todayAppts.length - liveToday.length,
      next,
      in_progress: inProgress,
      gaps: openGaps,
      free_min: openGaps.reduce((n, g) => n + (g.end_min - g.start_min), 0),
    },
    week_revenue_cents: weekRevenue,
    outstanding_cents: outstanding,
    clients: {
      total: clientsTotal,
      new_30d: clientsNew,
      new_visits_30d: newVisits,
      returning_visits_30d: returningVisits,
      rebook_rate: rebookRate,
      lapsed,
      lapsed_count: lapsedCount,
    },
    upcoming,
    revenue_by_day: revenueByDay,
    bookings_by_hour: bookingsByHour,
    top_services: topServices,
  };
});

/**
 * What the diary is quietly costing the business — empty time, regulars who
 * have drifted, cancellations nobody backfilled, the weekly dead spot, and the
 * few clients behind most of the no-shows.
 *
 * Read-only by design. This route computes and returns; it never sends a
 * message, changes an appointment or spends a cent, which is what makes it
 * safe to show a live salon before any of the automation exists.
 */
// ---------------------------------------------------------------------------
// Performance — how the business is doing, for any dates (src/stats.js)
// ---------------------------------------------------------------------------

/**
 * The roster and blocked-time helpers for a report, with each member's roster
 * read once rather than once per day of the range.
 */
function statsHelpers() {
  const hs = hourSettings();
  const rosters = new Map();
  return {
    today: bizToday(),
    windowFor: (staffId, date) => {
      if (!rosters.has(staffId)) rosters.set(staffId, rosterFor(staffId));
      return bookableWindow(date, rosters.get(staffId), hoursForDate(date, hs));
    },
    blocksFor,
  };
}

/**
 * Email the report for a range to one address, from the salon's own sender.
 * Used by the owner's "Email this report" and by the operator's "Send them
 * their numbers" (src/platform.js), which may only name the salon's own
 * owner. Resolves { ok, detail }.
 */
export async function sendStatsReport(range, to, { greetingName = '' } = {}) {
  const report = businessStats(range, statsHelpers());
  const e = reportEmail(report, { greetingName });
  const html = renderEmail({ heading: e.heading, greeting: e.greeting, paragraphs: e.paragraphs, tables: e.tables, footNote: e.footNote });
  const r = await sendEmail(to, e.subject, e.text, html);
  return { ok: Boolean(r?.ok), detail: r?.detail || '', from: report.from, to_date: report.to, subject: e.subject };
}

/**
 * The business's numbers for a range: each month on its own, the totals, the
 * same length of time just before, the run rate, top services and the team.
 * ?preset=this_month|last_month|last_3_months|last_6_months|last_12_months|this_year,
 * or ?from=&to= for any dates. Owner only: it is the business's money.
 */
route('GET', '/api/stats', async ({ query, user }) => {
  ownerOnly(user);
  return businessStats({ preset: query.get('preset') || '', from: query.get('from') || '', to: query.get('to') || '' }, statsHelpers());
});

/**
 * Email the report on screen to the signed-in owner's own address.
 */
route('POST', '/api/stats/email', async ({ req, user }) => {
  ownerOnly(user);
  const b = checkBody(await readJson(req), { preset: s.str(30), from: s.str(10), to: s.str(10) });
  const me = db.prepare('SELECT name, email FROM users WHERE id = ?').get(user.id);
  if (!me?.email) throw httpError(400, 'Your account has no email address to send it to');
  if (!canSendEmail()) throw httpError(409, 'Email is not set up for this business yet, so the report cannot be sent');
  const r = await sendStatsReport({ preset: b.preset || '', from: b.from || '', to: b.to || '' }, me.email, { greetingName: String(me.name || '').split(' ')[0] });
  if (!r.ok) throw httpError(502, `The report could not be sent: ${r.detail || 'the email service refused it'}`);
  return { sent: true, to: me.email };
});

// ---------------------------------------------------------------------------
// Kai's week — the marketing assistant (src/marketing.js)
// ---------------------------------------------------------------------------

/** The plan for the next seven days. Read-only: every play opens the campaign preview. */
function kaiWeekPlan() {
  const now = bizNow();
  return weekPlan({ today: now.date, nowMin: now.min, hoursFor, staffWindow, blocksFor });
}

/** Not in the rollout yet: the page and its routes are simply not there. */
function kaiWeekRequired() {
  if (!kaiWeekOn()) throw httpError(404, 'Not found');
}

route('GET', '/api/marketing/week', async ({ user }) => {
  ownerOnly(user);
  kaiWeekRequired();
  return {
    ...kaiWeekPlan(),
    ai: { available: kaiOn(), ...kaiAgent.allowance() },
    settings: {
      weekly_push: getSetting('kai_weekly_push', '1') === '1',
      monthly_report: getSetting('monthly_report_enabled', '1') === '1',
    },
  };
});

/** A promo, built from the goal: quiet | occasion | service | winback. Read-only. */
route('GET', '/api/marketing/promo', async ({ query, user }) => {
  ownerOnly(user);
  kaiWeekRequired();
  const goal = PROMO_GOALS.includes(query.get('goal')) ? query.get('goal') : 'quiet';
  const weekdays = String(query.get('weekdays') || '').split(',').filter((d) => /^[0-6]$/.test(d)).map(Number);
  try {
    return buildPromo({
      today: bizToday(), goal, occasion: str(query.get('occasion') || '', 30),
      serviceId: Number(query.get('service_id')) || 0, weekdays: weekdays.length ? weekdays : null,
    });
  } catch (err) {
    throw httpError(err.status || 400, err.message);
  }
});

/**
 * Reword a draft in the owner's voice, with Kai's AI. One use of the month's
 * allowance. The draft holds no client details — {first_name} is still a
 * placeholder at this point — so nothing about a client leaves Kairo here.
 */
route('POST', '/api/marketing/rewrite', async ({ req, user }) => {
  ownerOnly(user);
  kaiWeekRequired();
  trialLock('kai');
  kaiRequireOn();
  const b = checkBody(await readJson(req), { text: s.str(1600, { required: true }), channel: s.oneOf(['email', 'sms', 'both']) });
  kaiLimited(user);
  return kaiAgent.rewriteDraft({ text: b.text, channel: b.channel === 'sms' ? 'sms' : 'email' });
});

/**
 * Monday morning: one notification with the week's plan. Guarded to once a
 * week by the Monday's date, after 9am where the salon is, and silent when
 * there is nothing worth sending.
 */
export async function maybeWeeklyPlan() {
  if (!kaiWeekOn()) return { sent: 0, skipped: 'not in the rollout' };
  if (getSetting('kai_weekly_push', '1') !== '1') return { sent: 0, skipped: 'off' };
  if (!pushConfigured()) return { sent: 0, skipped: 'push not configured' };
  const now = bizNow();
  if (new Date(`${now.date}T12:00:00`).getDay() !== 1) return { sent: 0, skipped: 'not Monday' };
  if (now.min < 9 * 60) return { sent: 0, skipped: 'too early' };
  if (getSetting('kai_week_pushed_on', '') === now.date) return { sent: 0, skipped: 'already this week' };
  setSetting('kai_week_pushed_on', now.date);
  const note = weekNote(kaiWeekPlan());
  if (!note) return { sent: 0, skipped: 'nothing to say' };
  return pushToOwner({
    title: 'Your week',
    body: note,
    threadId: 'kai-week',
    collapseId: `kai-week-${now.date}`,
    data: { kind: 'kai_week', route: '#/marketing' },
  });
}

/**
 * The 1st of the month: last month's numbers to the owner by email, the same
 * report as Performance → Email this report. Once a month by a stored marker,
 * after 9am local. Not for a trial (a fortnight has no "last month"), a paused
 * salon, or one with no way to send email.
 */
export async function maybeMonthlyReport() {
  if (!kaiWeekOn()) return { sent: 0, skipped: 'not in the rollout' };
  if (getSetting('monthly_report_enabled', '1') !== '1') return { sent: 0, skipped: 'off' };
  const now = bizNow();
  if (Number(now.date.slice(8)) !== 1 || now.min < 9 * 60) return { sent: 0, skipped: 'not yet' };
  const month = now.date.slice(0, 7);
  if (getSetting('monthly_report_sent', '') === month) return { sent: 0, skipped: 'already this month' };
  if (isTrial() || isReadOnly() || isMuted()) return { sent: 0, skipped: 'trial, paused or muted' };
  if (!canSendEmail()) return { sent: 0, skipped: 'no email' };
  setSetting('monthly_report_sent', month);
  const owners = db.prepare(
    "SELECT name, email FROM users WHERE role = 'owner' AND email != '' ORDER BY id"
  ).all();
  const to = owners.length ? owners : [{ name: '', email: getSetting('business_email', '') }].filter((o) => o.email);
  let sent = 0;
  for (const o of to.slice(0, 3)) {
    const r = await sendStatsReport({ preset: 'last_month' }, o.email, { greetingName: String(o.name || '').split(' ')[0] })
      .catch((err) => ({ ok: false, detail: err.message }));
    if (r.ok) sent += 1;
    else console.error(`monthly report: ${r.detail || 'not sent'}`);
  }
  return { sent };
}

route('GET', '/api/opportunities', async ({ query }) => {
  const asked = query.get('date');
  const today = isDateStr(asked) ? asked : bizToday();
  // The clock where the salon is, not where the server is. Today's gaps are
  // only opportunities if they haven't started yet, and a UTC box thinks it is
  // still yesterday evening all through a Melbourne morning — which would offer
  // the owner a nine o'clock slot at half past ten.
  const now = bizNow();
  return opportunities({
    today, hoursFor, staffWindow, blocksFor,
    nowMin: today === now.date ? now.min : -1,
  });
});

/**
 * Everything the owner needs to decide on one campaign, before anything is
 * sent: who it would go to and why, the words, and what it will actually cost.
 *
 * Still read-only. This is the screen that makes the send safe, so it has to
 * be reachable without committing to anything.
 */
route('GET', '/api/campaigns/preview', async ({ query }) => {
  const kind = String(query.get('kind') || '');
  if (!CAMPAIGN_KINDS.has(kind)) throw httpError(400, 'Unknown campaign');
  const channel = ['email', 'sms', 'both'].includes(query.get('channel')) ? query.get('channel') : 'email';
  const today = isDateStr(query.get('date')) ? query.get('date') : bizToday();
  const context = {
    weekday: query.get('weekday') === null ? undefined : Number(query.get('weekday')),
    when: str(query.get('when') || '', 60),
    times: str(query.get('times') || '', 60),
    service_id: Number(query.get('service_id')) || 0,
    perk: str(query.get('perk') || '', 120),
  };

  // Who it goes to. A broadcast is always email — two hundred texts is real
  // money for a long shot, and the whole reason this option is safe to offer is
  // that it costs nothing.
  const audience = AUDIENCES.has(query.get('audience')) ? query.get('audience') : 'matched';
  const chan = audience === 'everyone' ? 'email' : channel;

  const recipients = recipientsFor(kind, { today, channel: chan, context, audience });
  const draft = draftFor(kind, context, audience);
  const selectable = recipients.filter((r) => !r.cooling_off);
  return {
    kind,
    channel: chan,
    audience,
    draft,
    recipients,
    cost: messageCost(draft.body, chan, selectable),
    cooldown_days: Number(getSetting('marketing_cooldown_days', '14')) || 0,
    // How many one slot may go to. Sent whether or not this campaign has a slot
    // attached, so the screen can say the number before the owner runs into it.
    gap_offer_cap: gapOfferCap(),
    booking_url: publicUrl() ? `${publicUrl()}/book` : '',
    last_sent: lastSent(kind),
    // So the switch between the two can show what each would reach without the
    // owner having to click it to find out.
    audience_sizes: {
      matched: recipientsFor(kind, { today, channel, context, audience: 'matched' })
        .filter((r) => !r.cooling_off).length,
      everyone: recipientsFor(kind, { today, channel: 'email', context, audience: 'everyone' })
        .filter((r) => !r.cooling_off).length,
    },
  };
});

/**
 * Send it. One person, one button, having seen the list.
 *
 * The cooldown is re-checked inside sendCampaign rather than trusted from
 * here — a preview left open while another campaign went out would otherwise
 * message somebody twice.
 */
// ---------------------------------------------------------------------------
// Waitlist — the one automation that acts without the owner in the loop, and
// therefore the one that is off until they switch it on.
// ---------------------------------------------------------------------------

route('GET', '/api/waitlist', async () => ({
  enabled: waitlistEnabled(),
  autofill: autofillEnabled(),
  entries: listWaitlist(),
  stats: waitlistStats(),
}));

route('POST', '/api/waitlist', async ({ req }) => {
  const b = checkBody(await readJson(req), {
    client_id: s.num({ min: 1, required: true }),
    service_id: s.num({ min: 1 }),
    staff_id: s.num({ min: 1 }),
    weekdays: s.str(20),
    from_date: s.str(10),
    until_date: s.str(10),
    note: s.str(300),
  });
  if (!db.prepare('SELECT id FROM clients WHERE id = ?').get(b.client_id)) {
    throw httpError(400, 'That client does not exist');
  }
  const id = addToWaitlist({
    clientId: b.client_id, serviceId: b.service_id, staffId: b.staff_id,
    weekdays: b.weekdays || '', fromDate: b.from_date || '',
    untilDate: b.until_date || '', note: b.note || '',
  });
  return { id, entries: listWaitlist() };
});

route('DELETE', '/api/waitlist/:id', async ({ params }) => {
  if (!removeFromWaitlist(params.id)) throw httpError(404, 'Not on the waitlist');
  return { ok: true, entries: listWaitlist() };
});

route('POST', '/api/campaigns/send', async ({ req }) => {
  trialLock('marketing');
  const b = checkBody(await readJson(req), {
    kind: s.str(40, { required: true }),
    channel: s.oneOf(['email', 'sms', 'both'], { required: true }),
    subject: s.str(200),
    body: s.str(1600, { required: true }),
    client_ids: s.arr(s.num({ min: 1 }), 500, { required: true }),
    offer_service_ids: s.arr(s.num({ min: 1 }), 10),
    offer_staff_id: s.num({ min: 1 }),
    offer_date: s.str(10),
    offer_start_min: s.num({ min: 0, max: 1439 }),
    perk: s.str(120),
  });
  if (!CAMPAIGN_KINDS.has(b.kind)) throw httpError(400, 'Unknown campaign');
  if (!b.client_ids.length) throw httpError(400, 'Nobody is selected');

  const offer = b.offer_date ? {
    service_ids: b.offer_service_ids || [],
    staff_id: b.offer_staff_id || 0,
    date: b.offer_date,
    start_min: b.offer_start_min,
  } : null;

  // One slot cannot be given to a crowd.
  //
  // Offer 2:30 on Thursday to eight people and seven of them are told it has
  // gone — by the salon, in a message the salon chose to send. That is a worse
  // afternoon than an empty chair. The cap is what stands between "cast the net
  // wide" and eight small disappointments, and it is enforced HERE rather than
  // only on the screen, because the screen can be stale and this cannot.
  //
  // It applies only when a specific slot is attached. "We've got room in the
  // diary this week" is a different message with nothing to run out, and
  // capping that would be capping the wrong thing.
  if (offer) {
    const cap = gapOfferCap();
    if (b.client_ids.length > cap) {
      throw httpError(400,
        `That offers one slot to ${b.client_ids.length} people — ${b.client_ids.length - cap} of them `
        + `would be told it's gone. Pick ${cap} or fewer, or raise the limit in Settings.`);
    }
  }
  // A blank message is the owner's slip, not a server fault — say so plainly
  // rather than letting campaigns.js throw and turn it into a 500 with a stack
  // trace in the log. (The guard stays there too, for any other caller.)
  if (!String(b.body || '').trim()) throw httpError(400, 'The message is empty — write something first.');

  const out = sendCampaign(b.kind, {
    clientIds: b.client_ids, channel: b.channel,
    subject: b.subject || '', body: b.body, renderEmail, offer, perk: b.perk || '',
  });
  processQueue().catch(() => {});
  const aside = [
    out.skipped ? `${out.skipped} skipped (messaged recently)` : '',
    out.refused ? `${out.refused} opted out` : '',
  ].filter(Boolean).join(', ');
  return {
    ...out,
    detail: out.queued
      ? `${out.queued} message${out.queued === 1 ? '' : 's'} queued${aside ? `, ${aside}` : ''}`
      : 'Nobody was messaged — everyone selected has heard from you recently or opted out.',
  };
});

/**
 * "Don't send me offers."
 *
 * Its own route rather than a field on the client form, because it is the one
 * thing on a client record that is the client's decision rather than the
 * owner's note-keeping, and it should be as easy to honour as it was to ask.
 */
route('PUT', '/api/clients/:id/marketing', async ({ params, req }) => {
  const b = checkBody(await readJson(req), { opt_out: s.bool() });
  const optOut = Boolean(b.opt_out);
  if (!setMarketingOptOut(params.id, optOut)) throw httpError(404, 'No such client');
  return { ok: true, opt_out: optOut };
});

// ---------------------------------------------------------------------------
// Public booking (no auth) — powers /book
// ---------------------------------------------------------------------------

const DAY_NAMES_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * The trading week, one row per day.
 *
 * Starts on Monday because that is how an opening-hours sign reads, not because
 * of anything in the data — Sunday is day 0 in every date library there is, and
 * a list that opens on Sunday looks wrong to everybody who is not a programmer.
 */
function weekHours() {
  const open = new Set(String(getSetting('open_days', '0,1,2,3,4,5,6'))
    .split(',').map((d) => Number(String(d).trim())).filter(Number.isInteger));
  const rules = parseDayRules(getSetting('day_rules', '{}'));
  const baseOpen = Number(getSetting('open_min', '480'));
  const baseClose = Number(getSetting('close_min', '1200'));
  return [1, 2, 3, 4, 5, 6, 0].map((dow) => {
    const closed = !open.has(dow);
    const rule = rules[dow];
    return {
      dow,
      label: DAY_NAMES_FULL[dow],
      closed,
      open_min: closed ? null : (rule?.open_min ?? baseOpen),
      close_min: closed ? null : (rule?.close_min ?? baseClose),
    };
  });
}

/**
 * The rating summary, and nothing that identifies anybody.
 *
 * The distribution is what makes an average believable — 5.0 from 48 people
 * reads differently from 5.0 from two — so it is worth the extra query.
 *
 * EVERY review counts, including the bad ones. There is no "publish this one"
 * flag and this is not the place to add one: an average computed from the
 * reviews a business liked is not an average, and a booking page that shows a
 * curated 5.0 is doing the thing this product exists not to do. The control the
 * owner gets is whether the section appears at all.
 */
function publicReviewSummary() {
  try {
    const rows = db.prepare(
      'SELECT rating, COUNT(*) AS n FROM reviews GROUP BY rating'
    ).all();
    const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let count = 0;
    let total = 0;
    for (const r of rows) {
      const k = Math.max(1, Math.min(5, Number(r.rating) || 0));
      dist[k] += r.n;
      count += r.n;
      total += k * r.n;
    }
    return {
      count,
      average: count ? Math.round((total / count) * 10) / 10 : 0,
      distribution: dist,
    };
  } catch {
    return { count: 0, average: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };
  }
}

/**
 * Which extra sections the booking page shows.
 *
 * Each one defaults to on only when there is something real to put in it — with
 * one deliberate exception.
 *
 * REVIEWS DEFAULT TO OFF, even for a business with a wall of five-stars. The
 * others publish facts the business already publishes: where it is, when it
 * opens, what its number is. A rating is a judgement about them, and switching
 * it on by default would mean an upgrade landing overnight and a salon's page
 * advertising a 3.2 to every prospective customer the next morning without
 * anybody choosing that.
 *
 * It stays an opt-in for that reason alone. Once it IS on, every review counts,
 * the one-stars included — see publicReviewSummary. Choosing whether to publish
 * a rating is the owner's; choosing which reviews go into it is nobody's.
 */
/**
 * The business's own terms and conditions, written in Settings → Online
 * booking. Null when there are none, so the page shows nothing rather than an
 * empty "Terms" link. `required` means the client ticks "I agree" before the
 * booking goes through; the server checks that tick, not just the page.
 */
function termsInfo() {
  const text = String(getSetting('page_terms', '') || '').trim();
  if (!text) return null;
  return { text, required: getSetting('page_terms_required', '0') === '1' };
}

function pageSections() {
  const on = (key, dflt) => getSetting(key, dflt) === '1';
  const hasAddress = String(getSetting('business_address', '') || '').trim().length > 0;
  const want = {
    about: on('page_show_about', getSetting('brand_tagline', '') ? '1' : '0'),
    contact: on('page_show_contact', '1'),
    location: on('page_show_location', hasAddress ? '1' : '0'),
    hours: on('page_show_hours', '1'),
    reviews: on('page_show_reviews', '0'),
    map: on('page_show_map', hasAddress ? '1' : '0'),
    about_text: String(getSetting('page_about_text', '') || ''),
  };

  // Wanting a section and having something to put in it are two questions, and
  // they have to be answered in the same place. They were not: the browser
  // decided what to draw while Settings ticked a box from what was stored, so a
  // barber with no phone number saw "Contact ✓" over a page with no Contact on
  // it — and, before that, a Contact tab over an empty box.
  //
  // `live` is that one answer. The booking page draws these and nothing else;
  // Settings ticks the box from `want` (it is still the owner's choice) and says
  // "nothing to show yet" against anything wanted but not live.
  const has = {
    about: Boolean(want.about_text || getSetting('brand_tagline', '')),
    // The phone, and only the phone. business_email is the address on the
    // business profile — where invoices and billing go, often a personal inbox —
    // and /api/public/info has never sent it to the booking page. Counting it
    // here said "there is a way to contact this salon" about something the page
    // could not draw, which is how Horahaircutz got an empty Contact section
    // twice in a row. Publishing that address by default is not a fix; it is a
    // different mistake, and not one to make on somebody's behalf.
    contact: Boolean(getSetting('business_phone', '')),
    location: hasAddress,
    hours: weekHours().length > 0,
    reviews: publicReviewSummary().count > 0,
    map: hasAddress,
  };
  // Location carries the opening hours too, so it survives on either one.
  const live = ['about', 'contact', 'location', 'hours', 'reviews', 'map']
    .filter((id) => want[id] && has[id]);
  if (want.hours && has.hours && !live.includes('location')) live.push('location');

  return { ...want, live, empty: Object.keys(has).filter((id) => want[id] && !has[id]) };
}

route('GET', '/api/public/info', async () => {
  if (getSetting('booking_enabled', '1') !== '1') throw httpError(404, 'Online booking is disabled');
  // Worked out once. It reads the week and counts the reviews to decide what is
  // live, and this route needs the answer twice.
  const sections = pageSections();
  return {
    business_name: getSetting('business_name'),
    business_phone: getSetting('business_phone'),
    business_address: getSetting('business_address'),
    // Maintenance in progress: the page says so and stops offering "Confirm".
    read_only: isReadOnly(),
    // The DOMAIN mail leaves from — never the mailbox. It is already on every
    // message this business sends, so it discloses nothing new, and it lets
    // scripts/verify-business.mjs check DKIM and SPF on the domain actually in
    // use instead of guessing the platform one. Guessing produced a confident
    // "records missing" against a salon whose email was working perfectly,
    // because that salon sends from its own domain.
    mail_domain: String(getSetting('notif_from_email', '')).split('@')[1] || '',
    currency: getSetting('currency', '$'),
    open_min: Number(getSetting('open_min', '480')),
    close_min: Number(getSetting('close_min', '1200')),
    open_days: String(getSetting('open_days', '0,1,2,3,4,5,6')).split(',').map(Number),
    // Every date customers may book, worked out here rather than in the
    // browser — a day that only runs on alternating weeks can't be derived
    // from the weekday alone. The full horizon is sent (not just the next
    // fortnight) so someone can book two or three months ahead.
    open_dates: openDatesFrom(bizToday(), hourSettings(),
      bookingHorizonDays(), bookingHorizonDays()),
    booking_horizon_days: bookingHorizonDays(),
    cancel_window_hours: getSetting('client_cancel_enabled', '1') === '1'
      ? Math.max(0, Number(getSetting('cancel_window_hours', '12')) || 0) : -1,
    // "Can't find a time?" — the escape hatch under the booking form. Sent
    // always, so the page never has to guess whether to draw it.
    enquiries: {
      enabled: enquiriesEnabled(),
      note: getSetting('enquiries_note', ''),
    },
    // Consultation-first: the booking page draws a "message us" card instead
    // of a slot picker. Sent always, so the page never has to guess.
    // They pick a time, you approve: the page works exactly as normal, but the
    // last button sends a request and the screen after it says so plainly.
    approve: requests.approveMode(),
    consult: {
      mode: invites.consultMode(),
      channel: getSetting('consult_channel', 'instagram'),
      handle: getSetting('consult_handle', ''),
      note: getSetting('consult_note', ''),
    },
    brand: {
      accent: getSetting('brand_accent', '#38bdf8'),
      theme: getSetting('brand_theme', 'dark'),
      scheme: getSetting('brand_scheme', ''),
      font: getSetting('brand_font', 'modern'),
      logo: getSetting('brand_logo', ''),
      cover: getSetting('brand_cover', ''),
      gallery: safeGallery(getSetting('brand_gallery', '')),
      tagline: getSetting('brand_tagline', ''),
    },
    services: db.prepare('SELECT id, name, category, duration_min, price_cents, price_type, description, photo_v FROM services WHERE active = 1 ORDER BY category, name').all(),
    // Each member carries the dates they are actually rostered for, so the date
    // strip can drop the days the chosen stylist doesn't work instead of
    // offering a Tuesday that turns out to have no times on it.
    staff: db.prepare('SELECT id, name, title, location_id FROM staff WHERE active = 1 ORDER BY id').all()
      .map((m) => {
        const roster = rosterFor(m.id);
        return {
          ...m,
          open_dates: openDatesFrom(bizToday(), hourSettings(), bookingHorizonDays(), bookingHorizonDays())
            .filter((d) => bookableWindow(d.date, roster, { open: d.open_min, close: d.close_min }))
            .map((d) => d.date),
        };
      }),
    locations: db.prepare('SELECT id, name, address, phone FROM locations WHERE active = 1 ORDER BY id').all(),
    // The public half of the Turnstile pair — meant for the browser. Empty
    // when it is off, which is how the page knows not to render the widget.
    turnstile_site_key: turnstileSiteKey(),
    // Whether half-finished bookings get followed up. The page uses it for two
    // things that must agree: showing the privacy notice, and sending the
    // details at all. The server refuses to store an attempt when this is off,
    // so a page working from a stale copy of this flag loses nothing — it just
    // makes a call that gets politely declined.
    follow_up_unfinished: Boolean(getAutomation('abandoned_booking')?.enabled),
    // Whether to ask how they found the salon, and what to offer as answers.
    // Off by default: a question on a booking form costs a small percentage of
    // the people answering it, and that trade is the owner's to make.
    ask_heard_from: getSetting('ask_heard_from', '0') === '1',
    heard_options: HEARD_OPTIONS.map(([value, label]) => ({ value, label })),
    waitlist_enabled: waitlistEnabled(),
    deposit: {
      enabled: stripeConfigured() && getSetting('deposit_type', 'none') !== 'none',
      type: getSetting('deposit_type', 'none'),
      value: Number(getSetting('deposit_value', '0')) || 0,
    },
    // Paying for the booking itself: who processes the card, and whether the
    // customer is asked for it now, offered the choice, or left to pay in
    // person. The page cannot offer a card the business cannot take, so this is
    // computed from what is actually connected rather than from a tick box.
    payment: paymentInfo(),
    // The week, as a table anybody can read: one row per day, in the salon's
    // own order, with the days it is shut said plainly rather than left out.
    // Built here rather than in the browser because the day rules are stored as
    // JSON and the page should not have to know that.
    hours: weekHours(),
    // What people said afterwards — numbers only, never a client's name against
    // a low score.
    //
    // Withheld entirely when the section is off, rather than sent and hidden by
    // the browser. A rating the owner chose not to publish must not be sitting
    // in the page's JSON for anyone who opens the network tab: "off" would mean
    // nothing more than "not drawn".
    reviews: sections.reviews
      ? publicReviewSummary()
      : { count: 0, average: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } },
    // Which of the extra sections this business wants on its page. Off is a
    // real answer: a mobile barber has no address worth a map, and an empty
    // "Location" tab is worse than no tab at all.
    page_sections: sections,
    terms: termsInfo(),

    // What each service needs before it can happen — the salon's own policy,
    // and nothing about any client. The same sentence printed on the wall of
    // every colour bar in the country, so it discloses nothing, and having it
    // here means the page can warn while somebody is choosing rather than after
    // they have filled in a form.
    requirements: publicRequirements(),
    patch: {
      lead_hours: safetySettings().patch_lead_hours,
      // Whether a patch test can actually be booked online, or whether the gate
      // has to fall back to "give us a call".
      bookable: Boolean(patchService()),
      service: patchService(),
    },
  };
}, { auth: false });

/** How far ahead customers may book online (days), clamped to something sane. */
function bookingHorizonDays() {
  return clampInt(getSetting('booking_horizon_days', '90'), 1, 365, 90);
}

/**
 * How many people one freed slot may be offered to.
 *
 * Five by default. Low on purpose: the arithmetic of offering a single 2:30 to
 * a crowd is that one person is pleased and everybody else is told they were
 * too slow, by a salon they did not ask to hear from. An owner who wants to
 * cast wider can, but they should have to decide to.
 */
/**
 * How they say they found the salon.
 *
 * Only ever one of the offered answers — this is a select on a public form, and
 * anything else in the column would be a stranger's free text on the owner's
 * dashboard. A booking that came through a referral link says so by itself,
 * whatever they picked, because the link is the harder evidence.
 */
const HEARD_VALUES = new Set(HEARD_OPTIONS.map(([v]) => v));
function heardValue(raw, referredBy) {
  if (referredBy) return 'friend';
  const v = str(raw, 20);
  return HEARD_VALUES.has(v) ? v : '';
}

function gapOfferCap() {
  return clampInt(getSetting('gap_offer_cap', '5'), 1, 50, 5);
}

/**
 * The deposit asked of a client who has tripped a no-show rule.
 *
 * Falls back to the salon's own percentage or fixed amount where one is set, so
 * an owner who has already decided what a deposit looks like does not have to
 * decide again. Where nothing is set, a quarter of the booking — enough to be
 * worth turning up for, not so much that it reads as a fine.
 */
function ruleDepositCents(priceCents) {
  const configured = depositCentsFor({ price_cents: priceCents });
  if (configured > 0) return configured;
  return Math.max(500, Math.round((priceCents || 0) * 0.25));
}

/** The hour settings the shared rules engine needs. */
function hourSettings() {
  return {
    open_days: getSetting('open_days', '0,1,2,3,4,5,6'),
    open_min: getSetting('open_min', '480'),
    close_min: getSetting('close_min', '1200'),
    day_rules: getSetting('day_rules', '{}'),
  };
}

/**
 * Opening hours for a date, or null when shut — honouring both the weekly
 * open days and any per-day rule (alternating weeks, different hours).
 */
function hoursFor(date) {
  return hoursForDate(date, hourSettings());
}

function isOpenDay(date) {
  return hoursFor(date) !== null;
}

/**
 * One team member's roster, tidied for the resolver.
 *
 * Read per request rather than cached: a roster changes when the owner edits
 * it, and a customer being offered a slot the stylist no longer works is worse
 * than a query.
 */
function rosterFor(staffId) {
  return buildRoster(db.prepare(
    'SELECT weekday, date, start_min, end_min, working FROM staff_shifts WHERE staff_id = ?'
  ).all(staffId));
}

/**
 * The window a member can be booked in on a date — their shift clipped to the
 * salon's hours, or the salon's hours alone if they have no roster yet.
 */
function staffWindow(staffId, date) {
  return bookableWindow(date, rosterFor(staffId), hoursFor(date));
}

function freeSlotsFor(staffId, date, durationMin, { exceptRequestId = 0, ignoreLead = false } = {}) {
  // Not "is the salon open" but "is this person there" — the two are different
  // questions the moment a salon has more than one pair of hands.
  const hours = staffWindow(staffId, date);
  if (!hours) return []; // shut, or nobody rostered on
  const { open, close } = hours;
  const step = Math.max(5, Number(getSetting('slot_interval', '15')));
  const busy = db.prepare(
    "SELECT start_min, end_min FROM appointments WHERE staff_id = ? AND date = ? AND status NOT IN ('cancelled', 'no_show')"
  ).all(staffId, date);
  // Owner-blocked time (lunch, training, holiday…) is unbookable online, exactly
  // like an existing appointment. A block with no staff_id covers the whole team.
  busy.push(...blocksFor(staffId, date));
  // A slot the owner has already promised somebody in a consultation. Held
  // exactly like a block, and released by its own expiry — see src/invites.js.
  busy.push(...invites.heldSlotsFor(staffId, date));
  // A time a client has asked for and the owner has not answered yet. Held
  // the same way, so nobody else can take it while the owner decides.
  // `exceptRequestId` is the request being accepted, which must not be in its
  // own way.
  busy.push(...requests.heldSlotsFor(staffId, date, { exceptId: exceptRequestId }));

  // "Now" in the business's own time zone, so a slot that has already passed
  // today is never offered (the server may run in UTC while the salon is in
  // Australia). A minimum-notice buffer pushes the earliest bookable time
  // further out if the owner wants advance warning.
  const { date: todayLocal, min: nowMin } = bizNow();
  const isToday = date === todayLocal;
  // The owner accepting a request is not a stranger booking at short notice:
  // the notice rule protected them when it was asked for, and they are saying
  // yes now with their eyes open.
  const leadMin = ignoreLead ? 0 : Math.max(0, Number(getSetting('booking_lead_min', '0')) || 0);
  const earliest = nowMin + leadMin; // slots must start strictly after this today

  const slots = [];
  for (let t = open; t + durationMin <= close; t += step) {
    if (isToday && (t <= nowMin || t < earliest)) continue;
    if (!busy.some((b) => t < b.end_min && t + durationMin > b.start_min)) slots.push(t);
  }
  return slots;
}

/**
 * Free slots for a patch test that would still count for a treatment at a
 * given date and time.
 *
 * The deadline is the treatment minus the lead time the salon set — 48 hours by
 * default, which is what the instructions on every box of colour say. Slots are
 * offered soonest-first: a patch test is ten minutes and nobody wants to plan
 * it, they want it out of the way.
 *
 * Public and unauthenticated, and it must stay that way — but notice what it
 * does NOT take: no client, no contact details, no reference to anybody's
 * record. It answers "when is this salon free", which the availability endpoint
 * beside it already answers for every other service.
 */
route('GET', '/api/public/patch-slots', async ({ query }) => {
  if (getSetting('booking_enabled', '1') !== '1') throw httpError(404, 'Online booking is disabled');
  const svc = patchService();
  if (!svc) return { service: null, slots: [], deadline: null };
  const forDate = query.get('for_date');
  const forStart = clampInt(query.get('for_start_min'), 0, 1439, NaN);
  const today = bizToday();
  if (!isDateStr(forDate) || Number.isNaN(forStart)) throw httpError(400, 'Which appointment is this for?');
  if (forDate < today) throw httpError(400, 'Choose an upcoming date');
  if (forDate > addDaysStr(today, bookingHorizonDays())) throw httpError(400, 'That date is too far ahead');

  const lead = safetySettings().patch_lead_hours;
  // The last moment a test may be done and still count, in whole minutes from
  // midnight on some earlier day. Worked in day/minute rather than as a
  // timestamp because that is the only arithmetic the rest of this file does,
  // and mixing the two is how off-by-one-day bugs get in.
  let dl = { date: forDate, min: forStart - (lead * 60) };
  while (dl.min < 0) dl = { date: addDaysStr(dl.date, -1), min: dl.min + 1440 };

  const staffList = db.prepare('SELECT id FROM staff WHERE active = 1 ORDER BY id').all();
  const out = [];
  for (let day = today; day <= dl.date && out.length < 12; day = addDaysStr(day, 1)) {
    if (!isOpenDay(day)) continue;
    const limit = day === dl.date ? dl.min : 1440;
    const seen = new Set();
    for (const m of staffList) {
      for (const t of freeSlotsFor(m.id, day, svc.duration_min)) {
        if (t + svc.duration_min > limit) continue;
        if (seen.has(t)) continue;
        seen.add(t);
        out.push({ date: day, start_min: t, staff_id: m.id });
      }
    }
  }
  out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.start_min - b.start_min));
  return {
    service: { id: svc.id, name: svc.name, duration_min: svc.duration_min, price_cents: svc.price_cents, price_type: svc.price_type },
    lead_hours: lead,
    deadline: dl,
    slots: out.slice(0, 12),
  };
}, { auth: false });

route('GET', '/api/public/availability', async ({ query }) => {
  // Under consultation-first there is nothing for a stranger to shop for, and
  // an open availability feed would map the salon's whole week to anyone.
  if (invites.consultMode()) throw httpError(404, 'This salon books by consultation');
  if (getSetting('booking_enabled', '1') !== '1') throw httpError(404, 'Online booking is disabled');
  const date = query.get('date');
  const todayForSlots = bizToday();
  if (!isDateStr(date) || date < todayForSlots) throw httpError(400, 'Choose an upcoming date');
  if (date > addDaysStr(todayForSlots, bookingHorizonDays())) throw httpError(400, 'That date is too far ahead');
  // Duration is the sum of every chosen service (service_ids CSV), or a single
  // service (service_id). All must be real, active services.
  const idsParam = (query.get('service_ids') || '').split(',').map((v) => Number(v)).filter(Boolean);
  const ids = idsParam.length ? idsParam : [Number(query.get('service_id'))];
  let totalDuration = 0;
  for (const id of ids) {
    const svc = db.prepare('SELECT duration_min FROM services WHERE id = ? AND active = 1').get(id);
    if (!svc) throw httpError(400, 'Choose a service');
    totalDuration += svc.duration_min;
  }
  if (!totalDuration) throw httpError(400, 'Choose a service');

  const staffParam = query.get('staff_id');
  const locationId = Number(query.get('location_id')) || 0;
  const staffList = staffParam && staffParam !== 'any'
    ? db.prepare('SELECT id, name FROM staff WHERE id = ? AND active = 1').all(Number(staffParam))
    : locationId
      ? db.prepare('SELECT id, name FROM staff WHERE active = 1 AND location_id = ? ORDER BY id').all(locationId)
      : db.prepare('SELECT id, name FROM staff WHERE active = 1 ORDER BY id').all();

  // slot -> first staff free at that time (keeps "Any available" simple and fair)
  const slotMap = new Map();
  for (const s of staffList) {
    for (const t of freeSlotsFor(s.id, date, totalDuration)) {
      if (!slotMap.has(t)) slotMap.set(t, s.id);
    }
  }
  return {
    duration_min: totalDuration,
    slots: [...slotMap.entries()].sort((a, b) => a[0] - b[0]).map(([start_min, staff_id]) => ({ start_min, staff_id })),
  };
}, { auth: false });

/**
 * The slot a message was offering, resolved from the token in its link.
 *
 * "We've had 2:30 on Thursday come free" is worth nothing if it lands the
 * client on a general booking page to go hunting. This is what lets the page
 * open ON that slot.
 *
 * Two things it deliberately does NOT do. It never returns who the message was
 * sent to — the token is in a link that gets forwarded, screenshotted and left
 * open on shared phones, and a stranger holding it must learn nothing about the
 * client beyond a time that was free. And it never reserves anything: the slot
 * is checked against the diary right now and reported honestly as taken or
 * free, because a soft hold that a second person can also see is worse than no
 * hold at all. First to actually book gets it, which is what the message says.
 */
/**
 * A referral link, from the friend's side.
 *
 * Answers only two things: is this link real, and what is on offer. Never who
 * it belongs to beyond a first name — the link gets forwarded, screenshotted
 * and posted in group chats, and whoever ends up holding it should learn a
 * first name and an offer, not a customer list.
 */
route('GET', '/api/public/referral', async ({ query }) => {
  if (getSetting('booking_enabled', '1') !== '1') throw httpError(404, 'Online booking is disabled');
  const refer = referrerFor(str(query.get('ref'), 32));
  if (!refer) return { referral: null };
  const cfg = referralSettings();
  return {
    referral: {
      first_name: refer.first_name,
      friend_type: cfg.friend_type,
      friend_value: cfg.friend_value,
    },
  };
}, { auth: false });

route('GET', '/api/public/offer', async ({ query }) => {
  if (getSetting('booking_enabled', '1') !== '1') throw httpError(404, 'Online booking is disabled');
  const token = str(query.get('m'), 64);
  const empty = { offer: null };
  if (!token) return empty;

  const msg = db.prepare(
    `SELECT offer_service_ids, offer_staff_id, offer_date, offer_start_min
       FROM messages WHERE token = ? AND offer_date != '' ORDER BY id DESC LIMIT 1`
  ).get(token);
  if (!msg || msg.offer_start_min === null) return empty;

  // A slot in the past is not an offer, it is an apology. Said as expired
  // rather than taken, because they are different disappointments.
  if (msg.offer_date < bizToday()) return { offer: null, expired: true };

  const ids = String(msg.offer_service_ids || '').split(',').map(Number).filter(Boolean);
  const services = ids.length
    ? db.prepare(`SELECT id, name, duration_min, price_cents, price_type FROM services
                   WHERE active = 1 AND id IN (${ids.map(() => '?').join(',')})`).all(...ids)
    : [];
  // A service deleted since the message went out leaves an offer that cannot be
  // honoured. Better a plain booking page than a link that opens on an error.
  if (services.length !== ids.length || !services.length) return empty;

  const duration = services.reduce((n, s) => n + s.duration_min, 0);
  const staff = msg.offer_staff_id
    ? db.prepare('SELECT id, name, title FROM staff WHERE id = ? AND active = 1').get(msg.offer_staff_id)
    : null;
  if (msg.offer_staff_id && !staff) return empty; // the stylist has left

  // Free right now, for the member it was offered with — or for anybody, if it
  // went out as "any available".
  const pool = staff
    ? [staff.id]
    : db.prepare('SELECT id FROM staff WHERE active = 1 ORDER BY id').all().map((r) => r.id);
  const freeWith = pool.find((id) => freeSlotsFor(id, msg.offer_date, duration).includes(msg.offer_start_min));

  return {
    offer: {
      service_ids: services.map((s) => s.id),
      services,
      staff: staff || null,
      date: msg.offer_date,
      start_min: msg.offer_start_min,
      duration_min: duration,
      // Which member is actually free, so the booking names the same person the
      // page just promised rather than whoever the server picks later.
      staff_id: freeWith ?? null,
      still_free: freeWith !== undefined,
    },
  };
}, { auth: false });

/**
 * A customer putting their name down for a time that isn't free.
 *
 * Rate-limited like every other public write, and it creates a client record if
 * they are new — somebody who wants a Saturday badly enough to ask is worth
 * having in the book whether or not a slot ever opens.
 */
route('POST', '/api/public/waitlist', async ({ req }) => {
  if (!waitlistEnabled()) throw httpError(404, 'The waitlist is not open');
  const b = checkBody(await readJson(req), {
    first_name: s.str(80, { required: true }),
    last_name: s.str(80),
    email: s.str(160),
    phone: s.str(40),
    service_id: s.num({ min: 1 }),
    staff_id: s.num({ min: 1 }),
    weekdays: s.str(20),
    from_date: s.str(10),
    until_date: s.str(10),
    note: s.str(300),
  });
  // Without one of these there is no way to tell them a slot opened, which
  // makes the whole entry pointless — say so rather than storing a dead row.
  if (!String(b.email || '').trim() && !String(b.phone || '').trim()) {
    throw httpError(400, 'Please leave an email or a phone number so we can let you know.');
  }

  const email = str(b.email || '').trim().toLowerCase();
  const phone = str(b.phone || '').trim();
  const existing = email
    ? db.prepare('SELECT id FROM clients WHERE lower(email) = ?').get(email)
    : (phone ? db.prepare('SELECT id FROM clients WHERE phone = ?').get(phone) : null);
  const clientId = existing ? existing.id : Number(db.prepare(
    'INSERT INTO clients (first_name, last_name, email, phone) VALUES (?, ?, ?, ?)'
  ).run(str(b.first_name, 80), str(b.last_name || '', 80), email, phone).lastInsertRowid);

  addToWaitlist({
    clientId, serviceId: b.service_id, staffId: b.staff_id,
    weekdays: b.weekdays || '', fromDate: b.from_date || '',
    untilDate: b.until_date || '', note: b.note || '',
  });
  return { ok: true, detail: "You're on the list. We'll message you the moment something opens up." };
}, { auth: false });

route('POST', '/api/public/book', async ({ req }) => {
  if (getSetting('booking_enabled', '1') !== '1') throw httpError(404, 'Online booking is disabled');
  // Consultation-first: this salon books people itself, after talking to them.
  // Refused HERE and not merely hidden in the page, because a bookmarked link,
  // a cached bundle or a replayed request would otherwise walk straight past
  // the only rule the owner asked for.
  if (invites.consultMode()) throw httpError(404, 'This salon books by consultation');
  const b = checkBody(await readJson(req), {
    service_id: s.num(), service_ids: s.arr(s.num(), 20), staff_id: s.num(), location_id: s.num(),
    date: s.str(10, { required: true }), start_min: s.num({ min: 0, max: 1439, required: true }),
    notes: s.str(1000), origin: s.str(300), turnstile_token: s.str(2048),
    from_message: s.str(64), reschedule_token: s.str(64),
    // 'now' or 'in_person' — only meaningful when the salon offers the choice.
    pay_choice: s.oneOf(['now', 'in_person']),
    referral_token: s.str(32), heard_from: s.str(20),
    // Ticked "I agree to the terms and conditions", when the business asks for it.
    agreed_terms: s.bool(),
    // What they have just agreed to, and the patch-test slot they picked when
    // the gate asked for one. Both arrive on the second attempt: the first is
    // refused with a 409 saying exactly what is missing.
    consents: s.arr(s.obj({ service_id: s.num({ required: true }), typed_name: s.str(200, { required: true }) }), 20),
    patch: s.obj({ date: s.str(10), start_min: s.num({ min: 0, max: 1439 }), staff_id: s.num() }),
    client: s.obj({ first_name: s.str(100), last_name: s.str(100), email: s.str(200), phone: s.str(50) }, { required: true }),
  });
  // Before anything is written: is there a person on the other end? Checked
  // here rather than in the browser, because a bot never runs the browser half.
  const human = await verifyTurnstile(b.turnstile_token, clientIp(req));
  if (!human.ok) throw httpError(400, human.detail);
  // "They pick a time, you approve": every check below still runs now, while
  // the client is on the page to answer it, but what gets written is a request.
  return placeOnlineBooking(b, { asRequest: requests.approveMode() });
}, { auth: false });

/**
 * Everything a booking from the public page does, after the request has been
 * read and the person on the other end checked.
 *
 * Shared by two callers, on purpose:
 *   - the booking page itself — `asRequest` when the owner approves bookings,
 *     which stops at the point a booking would be written and holds the time
 *     as a request instead (src/booking-requests.js);
 *   - the owner tapping Accept on that request — `fromRequest`, which puts the
 *     booking as it was asked through exactly this code, so an accepted request
 *     is the booking it would have been: same client record, consent record,
 *     patch test, referral credit, confirmation and reminder.
 *
 * Accepting skips three things and only three: the minimum-notice rule (the
 * owner is saying yes knowingly), taking payment online (there is nobody on a
 * checkout page to pay), and the owner's own new-booking alert (they just made
 * it).
 */
async function placeOnlineBooking(b, { asRequest = false, fromRequest = null } = {}) {
  // One or more services; the first is the appointment's primary service.
  const svc = resolveServices(b, { required: true });
  const service = svc.services[0];
  const duration = svc.totalDuration;
  const { date: todayLocal, min: nowMin } = bizNow();
  if (!isDateStr(b.date) || b.date < todayLocal) throw httpError(400, 'Choose an upcoming date');
  // Far-future bookings are welcome, but not beyond the horizon the owner set —
  // otherwise a crafted request could sit in the diary years out.
  if (b.date > addDaysStr(todayLocal, bookingHorizonDays())) {
    throw httpError(400, `We only take bookings up to ${bookingHorizonDays()} days ahead`);
  }
  const start = clampInt(b.start_min, 0, 1439, NaN);
  if (Number.isNaN(start)) throw httpError(400, 'Choose a time');
  // Reject a time that's already passed today, even if a stale page offered it.
  const leadMin = Math.max(0, Number(getSetting('booking_lead_min', '0')) || 0);
  if (b.date === todayLocal && start <= nowMin) throw httpError(400, 'That time has already passed — please pick a later time');
  if (!fromRequest && b.date === todayLocal && start < nowMin + leadMin) throw httpError(400, 'That time is too soon — please pick a later time');

  const first = str(b.client?.first_name, 100);
  const phone = str(b.client?.phone, 50);
  if (!first) throw httpError(400, 'Your first name is required');
  if (!phone && !str(b.client?.email)) throw httpError(400, 'A phone number or email is required');

  // The business's terms, when it asks for a tick. Not asked again on Accept:
  // the client answered it when they sent the request.
  const terms = termsInfo();
  if (terms?.required && !fromRequest && b.agreed_terms !== true) {
    throw httpError(400, 'Please tick that you agree to the terms and conditions');
  }

  // Shut that day — a closed weekday, or an off week of a day that only runs
  // every 2nd/3rd/4th week. Said plainly, because "that time was just taken"
  // would send someone hunting for another slot that was never there.
  if (!isOpenDay(b.date)) throw httpError(409, "We're closed that day — please pick another date");

  // Accepting: the request's own hold must not count against it, and the
  // team member is the one whose time it has been holding.
  const slotOpts = fromRequest ? { exceptRequestId: fromRequest.id, ignoreLead: true } : {};
  let staffId = fromRequest ? fromRequest.staff_id : (Number(b.staff_id) || 0);
  if (staffId) {
    if (!freeSlotsFor(staffId, b.date, duration, slotOpts).includes(start)) {
      throw httpError(409, fromRequest
        ? 'Something else is now in the diary at that time, so this request can\'t be booked as it is'
        : 'That time was just taken — please pick another slot');
    }
  } else {
    const locationId = Number(b.location_id) || 0;
    const staffList = locationId
      ? db.prepare('SELECT id FROM staff WHERE active = 1 AND location_id = ? ORDER BY id').all(locationId)
      : db.prepare('SELECT id FROM staff WHERE active = 1 ORDER BY id').all();
    staffId = staffList.find((s) => freeSlotsFor(s.id, b.date, duration).includes(start))?.id;
    if (!staffId) throw httpError(409, 'That time was just taken — please pick another slot');
  }

  // Who this is, if we already know them. Looked up but NOT created yet: every
  // gate below runs against the person we found, and a booking that gets
  // refused must not leave a client record behind. It would be a ghost in the
  // owner's list, and — because a referral is only credited when the booking
  // had to create the record — it would silently cost the referrer their
  // reward on the second, successful attempt.
  const email = str(b.client?.email, 200).toLowerCase();
  let client = email ? db.prepare('SELECT * FROM clients WHERE email = ?').get(email) : null;
  if (!client && phone) client = db.prepare('SELECT * FROM clients WHERE phone = ? AND first_name = ?').get(phone, first);

  // A client the salon has closed online booking to. Checked HERE, after the
  // client is resolved and before anything is written, so a repeat no-show
  // cannot slip through by booking under a new spelling of their own name — and
  // so the slot is not taken and then handed back.
  //
  // The reason given is the client-facing one. The owner's version ("4
  // no-shows in the last 180 days") is true and is exactly the sentence that
  // loses a customer who is about to explain that their mother was in hospital.
  const totalCents = svc.services.reduce((sum, x) => sum + (x.price_cents || 0), 0);
  const rule = bookingRuleFor(client?.id || 0, { priceCents: totalCents });
  if (rule.blocked) {
    throw httpError(403, rule.client_note
      + (getSetting('business_phone', '') ? ` ${getSetting('business_phone')}` : ''));
  }

  // ── The safety gate ───────────────────────────────────────────────────────
  //
  // Every answer here is the same for a stranger as for a client whose test
  // lapsed last week, deliberately: "needs a patch test" either way, "give us a
  // call" either way. So this endpoint cannot be used to find out whether
  // somebody is a client of this salon, or what is in their record.
  const gate = safetyGateFor(client?.id || 0, svc.ids, { date: b.date, consents: b.consents });
  if (gate.call_us) {
    throw httpError(403, gate.client_note
      + (getSetting('business_phone', '') ? ` ${getSetting('business_phone')}` : ''));
  }
  if (gate.consents_needed.length) {
    const err = httpError(409, 'Please read and agree before we book this in');
    err.data = { needs: 'consent', consents: gate.consents_needed };
    throw err;
  }

  // Needs a patch test, and they have not picked a slot for one yet. Refused
  // with everything the page needs to offer that booking in the same flow —
  // which is the whole point: "you need a patch test" and nothing else is just
  // a locked door.
  let patchSlot = null;
  if (gate.patch_test_needed) {
    const pSvc = patchService();
    const want = b.patch || {};
    const wantDate = str(want.date, 10);
    const wantStart = clampInt(want.start_min, 0, 1439, NaN);
    const lead = safetySettings().patch_lead_hours;
    // The last moment a test still counts for this booking.
    let dl = { date: b.date, min: start - (lead * 60) };
    while (dl.min < 0) dl = { date: addDaysStr(dl.date, -1), min: dl.min + 1440 };

    const usable = pSvc && isDateStr(wantDate) && !Number.isNaN(wantStart)
      && (wantDate < dl.date || (wantDate === dl.date && wantStart + pSvc.duration_min <= dl.min))
      && wantDate >= todayLocal && isOpenDay(wantDate);
    if (!usable) {
      const err = httpError(409, gate.client_note);
      err.data = {
        needs: 'patch_test',
        patch_test: {
          ...gate.patch_test_needed,
          bookable: Boolean(pSvc),
          service: pSvc ? { id: pSvc.id, name: pSvc.name, duration_min: pSvc.duration_min } : null,
          deadline: dl,
          phone: getSetting('business_phone', ''),
        },
      };
      throw err;
    }
    // Whoever is free. A patch test does not need the colourist — insisting on
    // them is how a test ends up three weeks out and the colour gets cancelled.
    const wantStaff = Number(want.staff_id) || 0;
    const pool = wantStaff
      ? [{ id: wantStaff }]
      : db.prepare('SELECT id FROM staff WHERE active = 1 ORDER BY id').all();
    const pStaff = pool.find((m) => freeSlotsFor(m.id, wantDate, pSvc.duration_min, slotOpts).includes(wantStart))?.id;
    if (!pStaff) {
      const err = httpError(409, 'That patch test time was just taken — please pick another');
      err.data = { needs: 'patch_test', patch_test: { ...gate.patch_test_needed, bookable: true, service: { id: pSvc.id, name: pSvc.name, duration_min: pSvc.duration_min }, deadline: dl, phone: getSetting('business_phone', '') } };
      throw err;
    }
    patchSlot = { service: pSvc, date: wantDate, start: wantStart, staffId: pStaff };
  }

  // ── A request, not a booking ──────────────────────────────────────────────
  // Every check has passed. Hold the time, keep the booking as it was asked
  // for, and tell both sides. No client record is created: a request the owner
  // declines must not leave somebody in their client list.
  if (asRequest) {
    // They finished the page, so the "didn't finish booking" follow-up must not
    // chase them while they wait for an answer.
    db.prepare(
      `UPDATE booking_attempts SET converted = 1
        WHERE converted = 0 AND (client_id = ? OR (email != '' AND email = ?) OR (phone != '' AND phone = ?))`
    ).run(client?.id || 0, email || '\u0000', phone || '\u0000');
    const payload = {
      ...b, staff_id: staffId, turnstile_token: undefined, pay_choice: undefined,
      // Who the patch test was held with, so Accept books the same person.
      patch: patchSlot ? { date: patchSlot.date, start_min: patchSlot.start, staff_id: patchSlot.staffId } : undefined,
    };
    const r = requests.create({
      staffId, serviceIds: svc.ids, date: b.date, startMin: start, endMin: start + duration,
      patch: patchSlot
        ? { staffId: patchSlot.staffId, date: patchSlot.date, start: patchSlot.start, duration: patchSlot.service.duration_min }
        : null,
      clientId: client?.id || null, firstName: first, lastName: str(b.client?.last_name, 100),
      email, phone, notes: str(b.notes, 1000), payload,
    });
    queueRequestMessage('request_received', r);
    processQueue().catch(() => {});
    notifyOwnerOfRequest(r).catch(() => {});
    return {
      requested: true,
      request_id: r.id,
      date: b.date, start_min: start, end_min: start + duration,
      service: svc.services.map((x) => x.name).join(' + '),
      staff: db.prepare('SELECT name FROM staff WHERE id = ?').get(staffId)?.name || '',
      business_name: getSetting('business_name'),
      patch_appointment: patchSlot
        ? { date: patchSlot.date, start_min: patchSlot.start, service: patchSlot.service.name, duration_min: patchSlot.service.duration_min }
        : null,
    };
  }

  let newClient = false;
  if (!client) {
    const info = db.prepare('INSERT INTO clients (first_name, last_name, email, phone) VALUES (?, ?, ?, ?)')
      .run(first, str(b.client?.last_name, 100), email, phone);
    client = { id: Number(info.lastInsertRowid) };
    newClient = true;
  }

  // Which message brought them, if any. Looked up rather than trusted: the
  // token has to name a real message we sent to this same client, so a token
  // shared between friends credits nobody rather than crediting the wrong
  // person and inflating what the campaign appears to have earned.
  const credited = attributionFor(str(b.from_message, 64), client.id);
  // A Kai offer they are booking on: said on the appointment, so whoever is at
  // the desk honours it without having to remember which message said what.
  const perk = perkFor(credited);
  const bookingNotes = [perk ? `Kai offer: ${perk}` : '', str(b.notes, 1000)].filter(Boolean).join(' · ').slice(0, 1000);

  // They finished. Close any open attempt so the "didn't finish" follow-up can
  // never chase somebody who is already in the diary.
  db.prepare(
    `UPDATE booking_attempts SET converted = 1
      WHERE converted = 0 AND (client_id = ? OR (email != '' AND email = ?) OR (phone != '' AND phone = ?))`
  ).run(client.id, email || '\u0000', phone || '\u0000');

  // Somebody a client sent.
  //
  // Credited only when this booking had to CREATE the client record. That is
  // the one trustworthy test of "were they already ours": matching on the
  // contact details they typed cannot work here, because by this point the
  // record exists either way — it was just made, three lines up.
  //
  // Without it, a client texts their own link to the partner they have been
  // bringing in for six years and the salon pays a discount for a customer it
  // already had. It also stops anyone referring themselves.
  const refer = referrerFor(str(b.referral_token, 32));
  const referredBy = refer && newClient && refer.id !== client.id ? refer.id : null;

  const info = db.prepare(
    `INSERT INTO appointments (client_id, staff_id, service_id, date, start_min, end_min, status, notes, source,
                               source_message_id, referrer_client_id, heard_from)
     VALUES (?, ?, ?, ?, ?, ?, 'booked', ?, 'online', ?, ?, ?)`
  ).run(client.id, staffId, service.id, b.date, start, start + duration, bookingNotes, credited,
    referredBy, heardValue(b.heard_from, referredBy));
  const apptId = Number(info.lastInsertRowid);
  setApptServices(apptId, svc.ids);
  if (terms && b.agreed_terms === true) {
    db.prepare("UPDATE appointments SET terms_agreed_at = datetime('now') WHERE id = ?").run(apptId);
  }

  // What they agreed to, in the words that were on screen at the time. Written
  // here rather than at the gate so a consent is never on file for a booking
  // that then failed to happen — the record and the appointment stand or fall
  // together.
  // The wording comes from the gate, never from the request: a consent whose
  // words arrived in the same body as the name records nothing.
  for (const c of gate.consents_given) {
    recordConsent({
      clientId: client.id, appointmentId: apptId, serviceId: c.service_id,
      serviceName: c.service_name, body: c.text,
      typedName: str(c.typed_name, 200), takenBy: 'client',
    });
  }

  // The patch test itself, booked in the same breath. It carries the id of the
  // appointment it clears, so a free ten-minute slot on Thursday is never a
  // mystery in the owner's diary.
  let patchAppt = null;
  if (patchSlot) {
    const pInfo = db.prepare(
      `INSERT INTO appointments (client_id, staff_id, service_id, date, start_min, end_min, status, notes, source, patch_for_id)
       VALUES (?, ?, ?, ?, ?, ?, 'booked', ?, 'online', ?)`
    ).run(client.id, patchSlot.staffId, patchSlot.service.id, patchSlot.date, patchSlot.start,
      patchSlot.start + patchSlot.service.duration_min,
      `Patch test for ${svc.services.map((x) => x.name).join(' + ')} on ${b.date}`, apptId);
    const pId = Number(pInfo.lastInsertRowid);
    setApptServices(pId, [patchSlot.service.id]);
    queueAppointmentMessages(pId);
    patchAppt = {
      appointment_id: pId, date: patchSlot.date, start_min: patchSlot.start,
      service: patchSlot.service.name, duration_min: patchSlot.service.duration_min,
    };
  }

  // Deposit via Stripe Checkout (optional). If Stripe errors, never lose the
  // booking — it proceeds without a deposit and the workspace still sees it.
  // A percentage deposit is taken on the combined price of all services.
  let checkoutUrl = null;
  const totalPriceCents = totalCents;
  const serviceLabel = svc.services.map((x) => x.name).join(' + ');
  // The salon's standing deposit, or — when this particular client has tripped
  // a rule — one asked for on this booking specifically. Whichever is set; the
  // per-client rule never makes a deposit smaller than the standing one.
  const standing = depositCentsFor({ price_cents: totalPriceCents });
  const depositCents = rule.deposit_required
    ? Math.max(standing, ruleDepositCents(totalPriceCents))
    : standing;
  //
  // Three ways this can go, decided by the salon's pay_mode:
  //
  //   deposit — the original behaviour, unchanged: one line, part of the total.
  //   full    — the whole basket, online, before the booking is confirmed.
  //   choice  — the whole basket, online, only if the customer picked "pay now".
  //             Otherwise they pay in person and the booking is simply made.
  //
  // Under 'full' and 'choice' the charge is ONE payment covering EVERY service:
  // a haircut and a beard trim are a single $65 checkout with two lines on it,
  // not two transactions the customer has to complete in a row.
  const mode = payMode();
  const payChoice = str(b.pay_choice, 12); // 'now' | 'in_person' | ''
  // Decided in one place — src/payments.js — so the booking route and the
  // booking page can never disagree about whether a card is wanted.
  const wantsToPayNow = (mode === 'full' || mode === 'choice') && paymentRequired({ payChoice });
  const origin = str(b.origin, 300) || `http://localhost:${process.env.PORT || 4820}`;

  if (!fromRequest && wantsToPayNow && paymentsConfigured()) {
    try {
      // One line per service, so the customer can see what the total is made of.
      const items = svc.services.map((x) => ({ name: x.name, cents: x.price_cents }));
      const due = amountDueCents(totalPriceCents, depositCents);
      if (due > 0 && items.length) {
        const session = await createPayCheckout({
          appointmentId: apptId, items, origin, idemToken: String(apptId), when: whenLabel(b.date, start),
        });
        db.prepare(`UPDATE appointments SET deposit_cents = ?, deposit_status = 'pending',
                    stripe_session_id = ?, pay_provider = ? WHERE id = ?`)
          .run(due, session.session_id, session.provider || payProvider(), apptId);
        checkoutUrl = session.url;
      }
    } catch (err) {
      // The booking is never lost to a payment problem. They can pay when they
      // arrive, and the salon still has the appointment in the diary.
      console.error('Checkout failed, booking continues unpaid:', err.message);
    }
  } else if (!fromRequest && !wantsToPayNow && mode === 'deposit' && depositCents > 0 && stripeConfigured()) {
    try {
      const session = await createDepositCheckout({
        appointmentId: apptId, serviceName: serviceLabel, depositCents, origin, when: whenLabel(b.date, start),
      });
      db.prepare("UPDATE appointments SET deposit_cents = ?, deposit_status = 'pending', stripe_session_id = ? WHERE id = ?")
        .run(depositCents, session.session_id, apptId);
      checkoutUrl = session.url;
    } catch (err) {
      console.error('Stripe checkout failed, booking continues without deposit:', err.message);
    }
  }

  // Moving an existing appointment rather than making a new one. The old slot
  // is released HERE — after the new booking exists, never before — so a client
  // who gets halfway through changing their mind and closes the tab still has
  // the appointment they started with.
  //
  // Strict about whose it is: the token must name a live booking belonging to
  // this same client. A token that has leaked cannot be used to cancel a
  // stranger's appointment by booking one of your own.
  let moved = null;
  const rToken = str(b.reschedule_token, 64);
  if (rToken) {
    const old = db.prepare(
      `SELECT id, client_id, status, date, start_min FROM appointments
        WHERE cancel_token = ? AND cancel_token != ''`
    ).get(rToken);
    if (old && old.client_id === client.id && old.id !== apptId
        && !['cancelled', 'completed', 'no_show'].includes(old.status)) {
      // No cancellation message: they are getting a confirmation for the new
      // time in the same breath, and "your appointment is cancelled" arriving
      // alongside it reads as something having gone wrong. The waitlist offer
      // still fires, because the old slot genuinely is free again and somebody
      // may want it.
      cancelAppointment(old.id, { by: 'client', reason: 'Moved to a new time', notifyClient: false, ownerAlert: false });
      moved = { from_date: old.date, from_start_min: old.start_min };
    }
  }

  // The customer's own confirmation and reminder go out immediately and are
  // not affected by any of the owner-alert logic below.
  queueAppointmentMessages(apptId);
  processQueue().catch(() => {});
  // The owner is told separately: phone first, inbox only if that misses.
  // Not awaited and never able to throw — the booking is already made, and
  // Apple being slow must not turn a good booking into an error page.
  if (!fromRequest) {
    notifyOwnerOfBooking(apptId, moved ? { movedFrom: { date: moved.from_date, start_min: moved.from_start_min } } : {}).catch(() => {});
  }

  const appt = db.prepare(`${APPT_SELECT} WHERE a.id = ?`).get(apptId);
  return {
    reference: `BK-${String(appt.id).padStart(5, '0')}`,
    appointment_id: appt.id,
    // The signed link for this booking's calendar file — the customer gets it
    // because they just made the booking, not because they know its id.
    ics_url: `/api/public/ics/${appt.id}?t=${recordToken('ics', appt.id, getSetting('session_secret'))}`,
    date: appt.date, start_min: appt.start_min, end_min: appt.end_min,
    service: appt.services_summary || appt.service_name, staff: appt.staff_name,
    business_name: getSetting('business_name'),
    checkout_url: checkoutUrl,
    deposit_cents: checkoutUrl ? depositCents : 0,
    // Who sent them, and what they were promised for coming. Shown on the
    // confirmation so the offer they were told about is honoured in writing,
    // not just implied by a link they clicked twenty minutes ago.
    referred_by: referredBy ? { first_name: refer.first_name } : null,
    friend_reward_cents: referredBy
      ? rewardCents(referralSettings().friend_type, referralSettings().friend_value, totalPriceCents) : 0,
    // So the confirmation screen can say "moved from Tuesday 2pm" rather than
    // leaving somebody wondering whether they now have two appointments.
    moved_from: moved,
    // Why a deposit is being asked of THIS booking when the salon does not ask
    // for one as a rule. Said in the client's terms, never as a count.
    deposit_note: checkoutUrl && rule.deposit_required ? rule.client_note : '',
    // The patch test booked alongside, so the confirmation screen shows both
    // appointments. Somebody who thinks they booked one thing and turns up to
    // find they booked two has been tricked, however helpfully.
    patch_appointment: patchAppt,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Booking requests: they pick a time, you approve. docs/15-approve-bookings.md
// ─────────────────────────────────────────────────────────────────────────────

const bookPageUrl = () => (publicUrl() ? `${publicUrl()}/book` : '');

/** Names of the services a request asked for, in the order they were asked. */
function requestServices(r) {
  const ids = String(r.service_ids || '').split(',').map(Number).filter(Boolean);
  if (!ids.length) return [];
  const rows = db.prepare(
    `SELECT id, name, duration_min, price_cents, price_type FROM services WHERE id IN (${ids.map(() => '?').join(',')})`
  ).all(...ids);
  const byId = new Map(rows.map((x) => [x.id, x]));
  return ids.map((i) => byId.get(i)).filter(Boolean);
}

/**
 * Anything else in the diary at the time a request is for. The time is held
 * from the moment it is asked for, so this is normally empty — but the owner
 * can book over a hold, and busy time read from their Google Calendar arrives
 * every ten minutes. "Does this clash with anything?" is the question the owner
 * is asking before they tap Accept, so it is answered on the request itself.
 */
function requestClashes(r) {
  const out = [];
  const appts = db.prepare(
    `SELECT a.start_min, a.end_min, c.first_name, c.last_name FROM appointments a
       LEFT JOIN clients c ON c.id = a.client_id
      WHERE a.staff_id = ? AND a.date = ? AND a.status NOT IN ('cancelled', 'no_show')
        AND a.start_min < ? AND a.end_min > ?`
  ).all(r.staff_id, r.date, r.end_min, r.start_min);
  for (const a of appts) {
    out.push({ kind: 'appointment', start_min: a.start_min, end_min: a.end_min,
      label: [a.first_name, a.last_name].filter(Boolean).join(' ') || 'Another appointment' });
  }
  const blocks = db.prepare(
    `SELECT start_min, end_min, reason, source FROM time_blocks
      WHERE date = ? AND (staff_id IS NULL OR staff_id = ?) AND start_min < ? AND end_min > ?`
  ).all(r.date, r.staff_id, r.end_min, r.start_min);
  for (const b of blocks) {
    out.push({ kind: b.source === 'gcal' ? 'calendar' : 'blocked', start_min: b.start_min, end_min: b.end_min,
      label: b.source === 'gcal' ? 'Busy in your Google Calendar' : (b.reason || 'Blocked out') });
  }
  return out;
}

/** The owner's view of one request. */
function requestView(r) {
  const services = requestServices(r);
  const known = r.client_id
    ? db.prepare(
      "SELECT COUNT(*) AS n FROM appointments WHERE client_id = ? AND status NOT IN ('cancelled', 'no_show')"
    ).get(r.client_id).n
    : null;
  return {
    id: r.id, status: r.status,
    date: r.date, start_min: r.start_min, end_min: r.end_min,
    staff_id: r.staff_id,
    staff_name: db.prepare('SELECT name FROM staff WHERE id = ?').get(r.staff_id)?.name || '',
    services: services.map((x) => ({ id: x.id, name: x.name, duration_min: x.duration_min, price_cents: x.price_cents })),
    service: services.map((x) => x.name).join(' + '),
    price_cents: services.reduce((n, x) => n + (x.price_cents || 0), 0),
    patch: r.patch_date ? { date: r.patch_date, start_min: r.patch_start_min, end_min: r.patch_end_min } : null,
    first_name: r.first_name, last_name: r.last_name, email: r.email, phone: r.phone, notes: r.notes,
    // A stranger or somebody who already comes in, and how often.
    known: r.client_id ? { id: r.client_id, visits: known || 0 } : null,
    clashes: r.status === 'pending' ? requestClashes(r) : [],
    appointment_id: r.appointment_id || null,
    decline_note: r.decline_note,
    created_at: r.created_at, expires_at: r.expires_at, decided_at: r.decided_at,
  };
}

/**
 * Retire requests nobody answered in time, and tell each client once. Run on
 * the minute tick and before anything reads the list.
 */
export function expireBookingRequests() {
  const { date: today, min: nowMin } = bizNow();
  const gone = requests.expireStale((d, m) => d < today || (d === today && m <= nowMin));
  for (const r of gone) queueRequestMessage('request_expired', r, { bookUrl: bookPageUrl() });
  if (gone.length) processQueue().catch(() => {});
  return gone.length;
}

/**
 * "Ava would like Thursday 2pm." Phone first, inbox only if the phone did not
 * get it — the same rule, and the same switch, as a new booking. A request
 * needs an answer, so an owner who never hears about it is worse off than one
 * who hears twice.
 */
async function notifyOwnerOfRequest(r) {
  let sent = 0;
  if (wantsPush('booking')) {
    try {
      let timer;
      const gaveUp = new Promise((resolve) => {
        timer = setTimeout(() => resolve({ sent: 0, skipped: 'apns timed out' }), OWNER_PUSH_WAIT_MS);
        if (typeof timer.unref === 'function') timer.unref();
      });
      const who = [r.first_name, r.last_name].filter(Boolean).join(' ') || 'Someone';
      const what = requestServices(r).map((x) => x.name).join(' + ');
      const out = await Promise.race([pushToOwner({
        title: 'Booking request',
        body: `${who} would like ${what || 'an appointment'} on ${r.date} at ${clock(r.start_min)}. Tap to accept or decline.`,
        threadId: 'requests',
        collapseId: `request-${r.id}`,
        data: { kind: 'booking_request', request_id: r.id, date: r.date },
      }), gaveUp]);
      clearTimeout(timer);
      sent = Number(out && out.sent) || 0;
    } catch {
      sent = 0;
    }
  }
  if (sent > 0) return { channel: 'push', sent };
  queueOwnerRequestNotification(r, { appUrl: publicUrl() ? `${publicUrl()}/#/dashboard` : '' });
  processQueue().catch(() => {});
  return { channel: 'email', sent: 0 };
}

/** The owner's list: waiting ones first, soonest first. `from`/`to` for the calendar. */
route('GET', '/api/booking-requests', async ({ query }) => {
  expireBookingRequests();
  const all = String(query.get('all') || '') === '1';
  const from = query.get('from'), to = query.get('to');
  const conds = [], args = [];
  if (!all) conds.push("status = 'pending'");
  if (isDateStr(from)) { conds.push('date >= ?'); args.push(from); }
  if (isDateStr(to)) { conds.push('date <= ?'); args.push(to); }
  const rows = db.prepare(
    `SELECT * FROM booking_requests ${conds.length ? `WHERE ${conds.join(' AND ')}` : ''}
      ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, date, start_min LIMIT 300`
  ).all(...args);
  return {
    requests: rows.map(requestView),
    pending_count: db.prepare("SELECT COUNT(*) AS n FROM booking_requests WHERE status = 'pending'").get().n,
    approve: requests.approveMode(),
  };
});

/** What to say when a request is no longer waiting. */
function settledMessage(status) {
  return {
    accepted: 'That request has already been accepted',
    declined: 'That request has already been declined',
    expired: 'That request ran out of time and its slot was released',
    deciding: 'That request is being answered already',
  }[status] || 'That request is no longer waiting';
}

/**
 * Accept: the booking exactly as it was asked for, through the same code as
 * every other online booking. The client gets the ordinary confirmation and
 * reminder from that code; nothing extra is sent from here.
 */
route('POST', '/api/booking-requests/:id/accept', async ({ params }) => {
  expireBookingRequests();
  const r = requests.byId(params.id);
  if (!r) throw httpError(404, 'That request no longer exists');
  if (r.status !== 'pending') throw httpError(409, settledMessage(r.status));
  if (!requests.claimForDecision(r.id)) throw httpError(409, settledMessage('deciding'));
  let out;
  try {
    let payload = {};
    try { payload = JSON.parse(r.payload || '{}'); } catch { payload = {}; }
    out = await placeOnlineBooking(payload, { fromRequest: r });
  } catch (err) {
    requests.release(r.id);
    // The checks the client passed when they asked are run again, and these
    // two can fail for reasons that are nobody's fault. Said in the owner's
    // terms, not the client's.
    if (err.data?.needs === 'consent') {
      throw httpError(409, 'The consent wording for this service changed after they asked. Decline this one and ask them to book again, so they can agree to the new wording.');
    }
    if (err.data?.needs === 'patch_test') {
      throw httpError(409, "The patch test time they picked can't be booked any more. Decline this one and ask them to choose again.");
    }
    throw err;
  }
  requests.markAccepted(r.id, out.appointment_id);
  return { ok: true, appointment_id: out.appointment_id, date: out.date, start_min: out.start_min };
});

/** Decline, with an optional line from the owner. The client is told either way. */
route('POST', '/api/booking-requests/:id/decline', async ({ req, params }) => {
  const b = checkBody(await readJson(req).catch(() => ({})), { note: s.str(600) });
  expireBookingRequests();
  const r = requests.byId(params.id);
  if (!r) throw httpError(404, 'That request no longer exists');
  if (r.status !== 'pending') throw httpError(409, settledMessage(r.status));
  if (!requests.claimForDecision(r.id)) throw httpError(409, settledMessage('deciding'));
  requests.markDeclined(r.id, str(b.note || '', 600));
  queueRequestMessage('request_declined', requests.byId(r.id), { bookUrl: bookPageUrl() });
  processQueue().catch(() => {});
  return { ok: true };
});

/**
 * Back from a hosted checkout — did it actually get paid?
 *
 * Verified with the PROVIDER, never taken from the URL. A customer who edits
 * "?paid=success" into their address bar has told us nothing, and a booking
 * marked paid on the strength of a query string is a booking the salon cannot
 * collect on.
 *
 * The provider is read off the appointment rather than off settings, so an
 * owner who switches from Stripe to Square today can still verify yesterday's
 * pending payment.
 */
route('POST', '/api/public/confirm-payment', async ({ req }) => {
  const { appointment_id, session_id } = checkBody(await readJson(req), {
    appointment_id: s.num({ required: true }), session_id: s.str(300) ,
  });
  const appt = db.prepare('SELECT * FROM appointments WHERE id = ?').get(Number(appointment_id));
  if (!appt) throw httpError(404, 'Booking not found');
  const ref = str(session_id, 300) || appt.stripe_session_id;
  // The reference has to be the one this booking was issued, or anybody could
  // attach somebody else's completed payment to their own appointment.
  if (!appt.stripe_session_id || appt.stripe_session_id !== ref) {
    throw httpError(400, 'That payment does not match this booking');
  }

  let paid = appt.deposit_status === 'paid';
  let cents = appt.deposit_cents;
  if (!paid) {
    const check = await verifyPayPayment(ref, appt.pay_provider || '');
    paid = check.paid;
    if (paid) {
      cents = check.amount_cents || appt.deposit_cents;
      db.prepare("UPDATE appointments SET deposit_status = 'paid', deposit_cents = ?, status = 'confirmed' WHERE id = ?")
        .run(cents, appt.id);
      queueDepositReceipt(appt.id, cents);
      processQueue().catch(() => {});
      pushPaymentReceived(appt.id, cents).catch(() => {});
    }
  }
  const full = db.prepare(`${APPT_SELECT} WHERE a.id = ?`).get(appt.id);
  return {
    paid, deposit_cents: cents,
    provider: appt.pay_provider || '',
    reference: `BK-${String(full.id).padStart(5, '0')}`,
    appointment_id: full.id,
    ics_url: `/api/public/ics/${full.id}?t=${recordToken('ics', full.id, getSetting('session_secret'))}`,
    date: full.date, start_min: full.start_min, end_min: full.end_min,
    service: full.service_name, staff: full.staff_name,
    business_name: getSetting('business_name'),
  };
}, { auth: false });

route('POST', '/api/public/confirm-deposit', async ({ req }) => {
  const { appointment_id, session_id } = checkBody(await readJson(req), {
    appointment_id: s.num({ required: true }), session_id: s.str(300, { required: true }),
  });
  const appt = db.prepare('SELECT * FROM appointments WHERE id = ?').get(Number(appointment_id));
  if (!appt) throw httpError(404, 'Booking not found');
  if (!appt.stripe_session_id || appt.stripe_session_id !== str(session_id, 300)) {
    throw httpError(400, 'That payment session does not match this booking');
  }
  let paid = appt.deposit_status === 'paid';
  let cents = appt.deposit_cents;
  if (!paid) {
    const check = await verifyDepositSession(appt.stripe_session_id);
    paid = check.paid;
    if (paid) {
      cents = check.amount_cents || appt.deposit_cents;
      db.prepare("UPDATE appointments SET deposit_status = 'paid', deposit_cents = ?, status = 'confirmed' WHERE id = ?")
        .run(cents, appt.id);
      queueDepositReceipt(appt.id, cents);
      processQueue().catch(() => {});
      pushPaymentReceived(appt.id, cents).catch(() => {});
    }
  }
  const full = db.prepare(`${APPT_SELECT} WHERE a.id = ?`).get(appt.id);
  return {
    paid, deposit_cents: cents,
    reference: `BK-${String(full.id).padStart(5, '0')}`,
    appointment_id: full.id,
    ics_url: `/api/public/ics/${full.id}?t=${recordToken('ics', full.id, getSetting('session_secret'))}`,
    date: full.date, start_min: full.start_min, end_min: full.end_min,
    service: full.service_name, staff: full.staff_name,
    business_name: getSetting('business_name'),
  };
}, { auth: false });

// A team member's bookings as a calendar Google subscribes to. The random
// token in the address is the only credential, as with a Google "secret
// address"; switching the feed off or making a new link kills the old one.
route('GET', '/api/public/calendar/:token\\.ics', async ({ res, params }) => {
  const ics = gcal.feedFor(params.token);
  if (!ics) throw httpError(404, 'Calendar not found');
  sendText(res, 200, ics, 'text/calendar; charset=utf-8', { 'Cache-Control': 'no-store' });
}, { auth: false });

// "Add to calendar" file for a confirmed booking. Exposes only service/time/
// business (no client details), so a guessed id leaks nothing personal.
// The calendar file for one booking. The appointment id alone is not proof of
// anything — ids are sequential, so without a token anyone could walk 1,2,3…
// and read back the salon's whole diary: every date, time and service booked.
// The signed token in the link is the credential, exactly as it is for the
// cancel and review links. A wrong or missing one is a 404, not a 403, so the
// response never confirms whether that booking exists.
route('GET', '/api/public/ics/:id', async ({ res, params, query }) => {
  if (!recordTokenValid('ics', params.id, query.get('t'), getSetting('session_secret'))) {
    throw httpError(404, 'Booking not found');
  }
  const a = db.prepare(
    `SELECT a.*, sv.name AS service_name FROM appointments a
     LEFT JOIN services sv ON sv.id = a.service_id WHERE a.id = ?`
  ).get(params.id);
  if (!a || a.status === 'cancelled') throw httpError(404, 'Booking not found');
  const biz = getSetting('business_name', 'Appointment');
  const d = a.date.replace(/-/g, '');
  const t = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}${String(min % 60).padStart(2, '0')}00`;
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Kairo//Booking//EN',
    'BEGIN:VEVENT',
    `UID:kairo-appt-${a.id}@kairo`,
    `DTSTART:${d}T${t(a.start_min)}`,
    `DTEND:${d}T${t(a.end_min)}`,
    `SUMMARY:${(a.service_name || 'Appointment').replace(/[,;]/g, ' ')} — ${biz.replace(/[,;]/g, ' ')}`,
    `LOCATION:${getSetting('business_address', '').replace(/[,;]/g, ' ')}`,
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
  sendText(res, 200, ics, 'text/calendar; charset=utf-8', { 'Content-Disposition': 'attachment; filename="appointment.ics"' });
}, { auth: false });

// ---------------------------------------------------------------------------
// Public reviews — reached via a random per-appointment token, not the
// numeric id, so a guessed/incremented URL can't leave a review on someone
// else's visit. Only a 'completed' appointment can be reviewed, once.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Client self-cancellation (no auth — the token in the link IS the credential)
// ---------------------------------------------------------------------------

/** Everything the appointment page and its three actions need to decide. */
function cancelLinkContext(token) {
  const a = db.prepare(
    `SELECT a.id, a.status, a.date, a.start_min, a.end_min, a.cancelled_by,
            a.confirmed_at, a.client_id, a.staff_id,
            c.first_name, s.name AS staff_name
     FROM appointments a
     LEFT JOIN clients c ON c.id = a.client_id
     LEFT JOIN staff s ON s.id = a.staff_id
     WHERE a.cancel_token = ? AND a.cancel_token != ''`
  ).get(token);
  if (!a) return null;
  const names = db.prepare(
    `SELECT sv.name FROM appointment_services aps JOIN services sv ON sv.id = aps.service_id
     WHERE aps.appointment_id = ? ORDER BY aps.sort_order, aps.id`
  ).all(a.id).map((r) => r.name);
  a.service_name = names.join(' + ') || db.prepare(
    'SELECT sv.name FROM appointments ap LEFT JOIN services sv ON sv.id = ap.service_id WHERE ap.id = ?'
  ).get(a.id)?.name || 'your appointment';

  // Minutes from now until the appointment starts, in the business's own time
  // zone — the same clock the booking page uses, so "12 hours before" means
  // the same thing to the client and the salon.
  const { date: todayLocal, min: nowMin } = bizNow();
  const dayDiff = (Date.parse(`${a.date}T00:00:00Z`) - Date.parse(`${todayLocal}T00:00:00Z`)) / 86400000;
  const minutesUntil = dayDiff * 1440 + a.start_min - nowMin;
  const windowHrs = Math.max(0, Number(getSetting('cancel_window_hours', '12')) || 0);

  return {
    appt: a,
    windowHrs,
    minutesUntil,
    past: minutesUntil <= 0,
    tooLate: minutesUntil > 0 && minutesUntil < windowHrs * 60,
    enabled: getSetting('client_cancel_enabled', '1') === '1',
  };
}

/**
 * Where "change the time" sends them.
 *
 * The ordinary booking page, pre-filled with the same services and stylist —
 * the machinery built for gap offers, reused, because "land the client on the
 * right screen already filled in" is the same problem both times.
 *
 * `r` carries this appointment's own token. Nothing is released when they
 * arrive; the old slot is given up only if and when a new booking is actually
 * made. Somebody who changes their mind halfway still has their appointment.
 */
function rescheduleUrlFor(appt) {
  const ids = db.prepare(
    `SELECT service_id FROM appointment_services WHERE appointment_id = ? ORDER BY sort_order, id`
  ).all(appt.id).map((r) => r.service_id);
  const list = ids.length ? ids : [db.prepare('SELECT service_id FROM appointments WHERE id = ?').get(appt.id)?.service_id];
  const live = list.filter(Boolean).filter((id) =>
    db.prepare('SELECT id FROM services WHERE id = ? AND active = 1').get(id));
  if (!live.length) return '';
  const token = db.prepare('SELECT cancel_token FROM appointments WHERE id = ?').get(appt.id)?.cancel_token || '';
  const staffLive = appt.staff_id
    && db.prepare('SELECT id FROM staff WHERE id = ? AND active = 1').get(appt.staff_id);
  const q = new URLSearchParams({ s: live.join(','), r: token });
  if (staffLive) q.set('st', String(appt.staff_id));
  const origin = publicUrl();
  return `${origin || ''}/book?${q.toString()}`;
}

const cancelPayload = (ctx) => ({
  business_name: getSetting('business_name'),
  business_phone: getSetting('business_phone', ''),
  first_name: ctx.appt.first_name || '',
  service_name: ctx.appt.service_name,
  staff_name: ctx.appt.staff_name || '',
  date: ctx.appt.date,
  start_min: ctx.appt.start_min,
  end_min: ctx.appt.end_min,
  status: ctx.appt.status,
  cancelled_by: ctx.appt.cancelled_by || '',
  cancel_window_hours: ctx.windowHrs,
  can_cancel: ctx.enabled && !ctx.past && !ctx.tooLate && ctx.appt.status !== 'cancelled' && ctx.appt.status !== 'completed',
  too_late: ctx.tooLate,
  past: ctx.past,
  disabled: !ctx.enabled,
  // Confirming has no notice period. There is no version of "yes, I'm coming"
  // that is too late to be useful — an hour's warning is still an hour the
  // salon did not have — so the only thing that closes it is the appointment
  // starting, or it already being cancelled.
  confirmed: Boolean(ctx.appt.confirmed_at),
  can_confirm: !ctx.past && ctx.appt.status !== 'cancelled' && ctx.appt.status !== 'completed'
    && !ctx.appt.confirmed_at,
  // Moving it is cancelling it with a replacement lined up, so it lives behind
  // the same notice period. The old slot is held until the new one is booked —
  // a client who releases their time and then finds nothing better has been
  // made worse off by a feature meant to help them.
  can_reschedule: ctx.enabled && !ctx.past && !ctx.tooLate
    && ctx.appt.status !== 'cancelled' && ctx.appt.status !== 'completed'
    && getSetting('booking_enabled', '1') === '1',
  // Where "change the time" goes: the ordinary booking page, pre-filled with
  // what they already have, carrying this token so the old booking is released
  // only once the new one exists.
  reschedule_url: rescheduleUrlFor(ctx.appt),
  brand: {
    accent: getSetting('brand_accent', '#38bdf8'),
    theme: getSetting('brand_theme', 'dark'),
    scheme: getSetting('brand_scheme', ''),
    font: getSetting('brand_font', 'modern'),
    logo: getSetting('brand_logo', ''),
  },
});

/**
 * Just enough to put a page in the business's colours: name, accent, scheme,
 * whether there is a logo. For the small pages a client lands on after paying,
 * which have no business loading the whole booking page's gallery to do it.
 */
route('GET', '/api/public/brand', async () => ({
  business_name: getSetting('business_name', ''),
  accent: getSetting('brand_accent', '#38bdf8'),
  theme: getSetting('brand_theme', 'dark'),
  scheme: getSetting('brand_scheme', ''),
  logo: /^data:image\//i.test(getSetting('brand_logo', '') || ''),
}), { auth: false });

/**
 * The business's logo as a real image over HTTP.
 *
 * It is stored as a data: URI, which is fine in a browser but blocked outright
 * by Gmail and Outlook — so an email has to point at a URL instead. Public by
 * design: it is the same logo already on the booking page.
 */
/**
 * A service's photo, for the booking page. Public by design: it is shown to
 * anyone choosing a service. Cached hard, because the page asks for it with
 * ?v=<photo_v> and a new photo gets a new v.
 */
route('GET', '/api/public/service-photo/:id', async ({ res, params }) => {
  const row = db.prepare(
    'SELECT mime, data FROM service_photos WHERE service_id = ?'
  ).get(Number(params.id) || 0);
  if (!row) throw httpError(404, 'No photo');
  const bytes = Buffer.from(row.data);
  res.writeHead(200, {
    'Content-Type': row.mime,
    'Content-Length': bytes.length,
    'Cache-Control': 'public, max-age=604800',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox", // it is an image, never a document
  });
  res.end(bytes);
}, { auth: false });

route('GET', '/api/public/logo', async ({ res }) => {
  const raw = getSetting('brand_logo', '');
  const m = /^data:(image\/[a-z+.-]{1,20});base64,([A-Za-z0-9+/=\s]+)$/i.exec(raw || '');
  if (!m) throw httpError(404, 'No logo set');
  const bytes = Buffer.from(m[2], 'base64');
  if (!bytes.length) throw httpError(404, 'No logo set');
  res.writeHead(200, {
    'Content-Type': m[1],
    'Content-Length': bytes.length,
    'Cache-Control': 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox", // it is an image, never a document
  });
  res.end(bytes);
}, { auth: false });

/**
 * The unsubscribe link at the foot of every campaign email.
 *
 * Two steps rather than one, deliberately. A GET that changes something is
 * followed by corporate link-scanners and mail-security products, and a client
 * quietly dropped off a salon's list by their own IT department is a failure
 * nobody would ever see. So the link opens a page with a button, and the button
 * is what does it.
 *
 * Plain HTML with no scripts: this has to work in a stripped-down in-app
 * browser, on a slow phone, with JavaScript off. It is the one page where
 * "didn't load" is not an acceptable outcome.
 */
/* The only HTML this module builds by hand, so the escaper lives with it. */
const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

const unsubPage = (title, body, buttonToken) => `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escHtml(title)}</title>
<style>
  :root { color-scheme: light dark; }
  body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center;
    background:#f4f5f7; color:#16202c; padding:24px;
    font:16px/1.65 ui-sans-serif,-apple-system,"Segoe UI",Roboto,sans-serif; }
  @media (prefers-color-scheme: dark) { body { background:#10151b; color:#e7ecf2; } .card { background:#19202a !important; border-color:#2a3441 !important; } }
  .card { background:#fff; border:1px solid #dfe4ea; border-radius:14px; padding:30px 28px;
    max-width:30rem; width:100%; box-shadow:0 10px 30px -22px rgba(0,0,0,.5); }
  h1 { font-size:20px; margin:0 0 12px; line-height:1.3; }
  p { margin:0 0 14px; }
  p:last-child { margin-bottom:0; }
  .muted { color:#68727f; font-size:14px; }
  button { font:inherit; font-weight:600; cursor:pointer; margin-top:6px;
    background:#16202c; color:#fff; border:none; border-radius:9px; padding:11px 18px; }
  button:hover { background:#2a3745; }
</style>
</head><body><div class="card">
<h1>${escHtml(title)}</h1>
${body}
${buttonToken ? `<form method="POST" action="/api/public/unsubscribe">
  <input type="hidden" name="t" value="${escHtml(buttonToken)}">
  <button type="submit">Yes, stop sending me offers</button>
</form>` : ''}
</div></body></html>`;

const sendUnsubPage = (res, status, html) => {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'",
  });
  res.end(html);
};

route('GET', '/api/public/unsubscribe', async ({ res, query }) => {
  const biz = getSetting('business_name', 'this business');
  const c = clientByUnsubToken(str(query.get('t'), 64));
  if (!c) {
    sendUnsubPage(res, 404, unsubPage('That link has expired',
      '<p class="muted">We couldn\'t match this link to anyone. If you\'re still getting messages '
      + 'you don\'t want, just reply to one of them and we\'ll sort it out.</p>', ''));
    return;
  }
  if (c.marketing_opt_out) {
    sendUnsubPage(res, 200, unsubPage('You\'re already unsubscribed',
      `<p>You won't be sent offers from ${escHtml(biz)}.</p>`
      + '<p class="muted">You\'ll still get confirmations and reminders for appointments you book — '
      + 'those aren\'t marketing, and you\'d want to know what time to turn up.</p>', ''));
    return;
  }
  sendUnsubPage(res, 200, unsubPage('Stop receiving offers?',
    `<p>Hi ${escHtml(c.first_name || 'there')} — confirm and ${escHtml(biz)} won't send you offers again.</p>`
    + '<p class="muted">You\'ll still get confirmations and reminders for appointments you book. '
    + 'Those aren\'t marketing, and you\'d want to know what time to turn up.</p>',
  str(query.get('t'), 64)));
}, { auth: false });

route('POST', '/api/public/unsubscribe', async ({ req, res }) => {
  // Sent as a plain form post, because the page it comes from has no scripts.
  const raw = await readBody(req);
  const token = str(new URLSearchParams(raw).get('t') || '', 64);
  const biz = getSetting('business_name', 'this business');
  const c = clientByUnsubToken(token);
  if (!c) {
    sendUnsubPage(res, 404, unsubPage('That link has expired',
      '<p class="muted">We couldn\'t match this link to anyone. Reply to any message from us and '
      + 'we\'ll take you off by hand.</p>', ''));
    return;
  }
  setMarketingOptOut(c.id, true);
  sendUnsubPage(res, 200, unsubPage('Done — no more offers',
    `<p>${escHtml(biz)} won't send you offers again.</p>`
    + '<p class="muted">You\'ll still get confirmations and reminders for appointments you book. '
    + 'Changed your mind? Just let us know next time you\'re in.</p>', ''));
}, { auth: false });

route('GET', '/api/public/cancel', async ({ query }) => {
  const ctx = cancelLinkContext(str(query.get('token'), 64));
  if (!ctx) throw httpError(404, 'This cancellation link is no longer valid');
  return cancelPayload(ctx);
}, { auth: false });

route('POST', '/api/public/cancel', async ({ req }) => {
  const b = checkBody(await readJson(req), { token: s.str(64, { required: true }), reason: s.str(300) });
  const ctx = cancelLinkContext(str(b.token, 64));
  if (!ctx) throw httpError(404, 'This cancellation link is no longer valid');
  if (!ctx.enabled) throw httpError(403, 'Online cancellation is turned off — please call us instead');
  if (ctx.appt.status === 'cancelled') return { ...cancelPayload(ctx), ok: true, already: true };
  if (ctx.appt.status === 'completed') throw httpError(409, 'That visit has already happened');
  if (ctx.past) throw httpError(409, 'That appointment has already started — please call us');
  if (ctx.tooLate) {
    throw httpError(409, `Cancellations need ${ctx.windowHrs} hours' notice — please call us so we can free the slot`);
  }
  cancelAppointment(ctx.appt.id, { by: 'client', reason: b.reason || '' });
  const after = cancelLinkContext(str(b.token, 64));
  return { ...cancelPayload(after), ok: true };
}, { auth: false });

/**
 * "Yes, I'll be there."
 *
 * The cheapest no-show prevention there is: ask, and give them one tap to
 * answer. Deliberately has no notice period — an hour's warning is still an
 * hour the salon did not have — and deliberately cannot be undone into
 * "actually, no". Somebody who confirms and then can't come needs the cancel
 * button, which is on the same page, and which frees the slot for somebody
 * else. A confirm that could be toggled off would leave a slot in limbo.
 */
route('POST', '/api/public/confirm', async ({ req }) => {
  const b = checkBody(await readJson(req), { token: s.str(64, { required: true }) });
  const ctx = cancelLinkContext(str(b.token, 64));
  if (!ctx) throw httpError(404, 'This link is no longer valid');
  if (ctx.appt.status === 'cancelled') throw httpError(409, 'That appointment was cancelled');
  if (ctx.appt.status === 'completed') throw httpError(409, 'That visit has already happened');
  if (ctx.past) throw httpError(409, 'That appointment has already started');
  if (!ctx.appt.confirmed_at) {
    // Both, and only for a booking still waiting. 'confirmed' is the status the
    // calendar already knows how to draw; confirmed_at is what says a PERSON
    // said so rather than the owner ticking a box on their behalf.
    db.prepare(
      `UPDATE appointments
          SET confirmed_at = datetime('now'),
              status = CASE WHEN status = 'booked' THEN 'confirmed' ELSE status END
        WHERE id = ?`
    ).run(ctx.appt.id);
  }
  return { ...cancelPayload(cancelLinkContext(str(b.token, 64))), ok: true };
}, { auth: false });

route('GET', '/api/public/review', async ({ query }) => {
  const token = str(query.get('token'), 64);
  if (!token) throw httpError(400, 'Missing review link');
  const a = db.prepare(
    `SELECT a.id, a.status, a.date, c.first_name, sv.name AS service_name, s.name AS staff_name
     FROM appointments a
     LEFT JOIN clients c ON c.id = a.client_id
     LEFT JOIN services sv ON sv.id = a.service_id
     LEFT JOIN staff s ON s.id = a.staff_id
     WHERE a.review_token = ?`
  ).get(token);
  if (!a || a.status !== 'completed') throw httpError(404, 'This review link is no longer valid');
  // They opened it. Recorded once, on first sight, so "sent 40, opened 9" is a
  // fact rather than a guess — and so the 48-hour nudge can skip the people who
  // have already looked.
  db.prepare("UPDATE appointments SET review_opened_at = datetime('now') WHERE id = ? AND review_opened_at = ''").run(a.id);
  const existing = db.prepare('SELECT rating, comment FROM reviews WHERE appointment_id = ?').get(a.id);
  return {
    business_name: getSetting('business_name'),
    first_name: a.first_name || '',
    service_name: a.service_name || 'your visit',
    staff_name: a.staff_name || '',
    date: a.date,
    already_reviewed: Boolean(existing),
    existing_rating: existing?.rating || 0,
    google_review_url: getSetting('google_review_url', ''),
    brand: {
      accent: getSetting('brand_accent', '#38bdf8'),
      theme: getSetting('brand_theme', 'dark'),
      scheme: getSetting('brand_scheme', ''),
      font: getSetting('brand_font', 'modern'),
    },
  };
}, { auth: false });

route('POST', '/api/public/review', async ({ req }) => {
  const b = checkBody(await readJson(req), {
    token: s.str(64, { required: true }),
    rating: s.num({ min: 1, max: 5, required: true }),
    comment: s.str(1000),
  });
  const token = str(b.token, 64);
  if (!token) throw httpError(400, 'Missing review link');
  const rating = clampInt(b.rating, 1, 5, NaN);
  if (Number.isNaN(rating)) throw httpError(400, 'Choose a star rating');
  const a = db.prepare('SELECT id, client_id, staff_id, status FROM appointments WHERE review_token = ?').get(token);
  if (!a || a.status !== 'completed') throw httpError(404, 'This review link is no longer valid');
  if (db.prepare('SELECT 1 FROM reviews WHERE appointment_id = ?').get(a.id)) {
    throw httpError(409, 'You already left a review for this visit — thank you!');
  }
  const review = db.prepare('INSERT INTO reviews (appointment_id, client_id, staff_id, rating, comment) VALUES (?, ?, ?, ?, ?)')
    .run(a.id, a.client_id, a.staff_id, rating, str(b.comment, 1000));
  pushReview(Number(review.lastInsertRowid)).catch(() => {});
  return { ok: true, google_review_url: rating >= 4 ? getSetting('google_review_url', '') : '' };
}, { auth: false });

/**
 * They went through to Google.
 *
 * Its own tiny route rather than a redirect Kairo owns, because a redirect
 * would put Kairo in the path of the one link that has to work: an outage here
 * would silently stop every Google review the salon was about to get. The page
 * opens Google directly and tells us afterwards. If this call never lands the
 * review still happens; only the count is short, which is the right thing to
 * lose.
 */
route('POST', '/api/public/review-clicked', async ({ req }) => {
  const b = await readJson(req).catch(() => null);
  const token = str(b?.token, 64);
  if (!token) return { ok: true };
  db.prepare(
    "UPDATE appointments SET review_clicked_at = datetime('now') WHERE review_token = ? AND review_token != '' AND review_clicked_at = ''"
  ).run(token);
  return { ok: true };
}, { auth: false });

// ─────────────────────────────────────────────────────────────────────────────
// Consultation-first booking
//
// The salon talks to the client first and only then puts them in the diary.
// See docs/09-consultation-first.md. Everything below is inert on a salon that
// has not turned consult_mode on, except the owner routes — an owner may send
// a booking link occasionally without running their whole business this way,
// and refusing that would be a rule with nothing behind it.
// ─────────────────────────────────────────────────────────────────────────────

/** How much of an invite the OWNER is allowed to see. Everything. */
function ownerInvite(inv) {
  if (!inv) return null;
  const ids = String(inv.service_ids || '').split(',').map(Number).filter(Boolean);
  const services = ids.length
    ? db.prepare(`SELECT id, name, price_cents, duration_min FROM services WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids)
    : [];
  const staff = db.prepare('SELECT id, name FROM staff WHERE id = ?').get(inv.staff_id);
  return {
    id: inv.id, token: inv.token, status: inv.status,
    date: inv.date, start_min: inv.start_min, end_min: inv.end_min,
    price_cents: inv.price_cents, note: inv.note,
    services: ids.map((id) => services.find((x) => x.id === id)).filter(Boolean),
    staff_name: staff?.name || '', staff_id: inv.staff_id,
    client_name: inv.client_name, client_email: inv.client_email, client_phone: inv.client_phone,
    pay_mode: inv.pay_mode, pay_link: inv.pay_link, appointment_id: inv.appointment_id,
    link_opened_at: inv.link_opened_at,
    created_at: inv.created_at, expires_at: inv.expires_at,
    claimed_at: inv.claimed_at, paid_at: inv.paid_at, confirmed_at: inv.confirmed_at,
    url: invites.linkFor(inv.token, publicUrl()),
  };
}

/**
 * Free slots, for the owner composing an invite.
 *
 * Its own authenticated route rather than a reach into the public feed, for two
 * reasons: consultation-first closes that feed, and the whole point of this
 * mode is that the owner still needs to see the week even when nobody else may.
 */
route('GET', '/api/invites/slots', async ({ query }) => {
  const date = query.get('date');
  const today = bizToday();
  if (!isDateStr(date) || date < today) throw httpError(400, 'Choose an upcoming date');
  if (date > addDaysStr(today, bookingHorizonDays())) throw httpError(400, 'That date is too far ahead');
  const idsParam = (query.get('service_ids') || '').split(',').map((v) => Number(v)).filter(Boolean);
  const ids = idsParam.length ? idsParam : [Number(query.get('service_id'))].filter(Boolean);
  let duration = 0;
  for (const id of ids) {
    const svc = db.prepare('SELECT duration_min FROM services WHERE id = ? AND active = 1').get(id);
    if (!svc) throw httpError(400, 'Choose a service');
    duration += svc.duration_min;
  }
  if (!duration) throw httpError(400, 'Choose a service');
  const staffParam = query.get('staff_id');
  const staffList = staffParam && staffParam !== 'any'
    ? db.prepare('SELECT id, name FROM staff WHERE id = ? AND active = 1').all(Number(staffParam))
    : db.prepare('SELECT id, name FROM staff WHERE active = 1 ORDER BY id').all();
  const slotMap = new Map();
  for (const m of staffList) {
    for (const t of freeSlotsFor(m.id, date, duration)) if (!slotMap.has(t)) slotMap.set(t, m.id);
  }
  return {
    duration_min: duration,
    slots: [...slotMap.entries()].sort((a, b) => a[0] - b[0]).map(([start_min, staff_id]) => ({ start_min, staff_id })),
  };
});

route('GET', '/api/invites', async () => ({
  invites: invites.live().map(ownerInvite),
  consult_mode: invites.consultMode(),
  pay_route: invites.payRoute({ configured: paymentsConfigured() }),
  payment_link: getSetting('pos_payment_link', ''),
  expiry_hours: invites.expiryHours(),
}));

/**
 * Send somebody a booking link.
 *
 * Every check the public booking route makes about the slot is made here too —
 * open day, not in the past, inside the horizon, actually free. An invite that
 * promises a slot the salon cannot honour is worse than no invite, because the
 * client has already been told.
 */
route('POST', '/api/invites', async ({ req }) => {
  const b = checkBody(await readJson(req), {
    service_ids: s.arr(s.num(), 20), service_id: s.num(),
    staff_id: s.num({ required: true }),
    date: s.str(10, { required: true }),
    start_min: s.num({ min: 0, max: 1439, required: true }),
    note: s.str(1000),
    client_id: s.num(),
    client_name: s.str(200), client_email: s.str(200), client_phone: s.str(50),
    price_cents: s.num({ min: 0, max: 100000000 }),
    pay_link: s.str(500),
  });
  const svc = resolveServices(b, { required: true });
  const minutes = svc.totalDuration;
  const { date: today, min: nowMin } = bizNow();
  if (!isDateStr(b.date) || b.date < today) throw httpError(400, 'Choose an upcoming date');
  if (!invites.withinHorizon(b.date, today, bookingHorizonDays())) {
    throw httpError(400, `Booking links only reach ${bookingHorizonDays()} days ahead`);
  }
  const start = clampInt(b.start_min, 0, 1439, NaN);
  if (Number.isNaN(start)) throw httpError(400, 'Choose a time');
  if (b.date === today && start <= nowMin) throw httpError(400, 'That time has already passed');
  if (!isOpenDay(b.date)) throw httpError(409, "You're closed that day");

  const staffId = Number(b.staff_id) || 0;
  const staff = db.prepare('SELECT id, name FROM staff WHERE id = ? AND active = 1').get(staffId);
  if (!staff) throw httpError(400, 'Choose who is doing it');
  // freeSlotsFor already counts live invites as busy, so this refuses a second
  // link for a slot the first one is holding.
  if (!freeSlotsFor(staffId, b.date, minutes).includes(start)) {
    throw httpError(409, 'That time is not free — pick another slot');
  }

  let clientId = Number(b.client_id) || 0;
  let name = str(b.client_name, 200);
  let email = str(b.client_email, 200).toLowerCase();
  let phone = str(b.client_phone, 50);
  if (clientId) {
    const c = db.prepare('SELECT * FROM clients WHERE id = ?').get(clientId);
    if (!c) throw httpError(400, 'That client no longer exists');
    // The record wins over anything typed alongside it: an invite that shows
    // one name and books another is how the wrong person gets the slot.
    name = [c.first_name, c.last_name].filter(Boolean).join(' ');
    email = c.email || '';
    phone = c.phone || '';
  } else {
    clientId = 0;
  }

  const total = svc.services.reduce((sum, x) => sum + (x.price_cents || 0), 0);
  // The owner may override the price — a consultation is exactly where a
  // quoted price stops matching the menu.
  const price = b.price_cents === undefined || b.price_cents === null
    ? total : Math.max(0, Math.round(Number(b.price_cents) || 0));

  // A payment link for THIS quote. Only http(s) is accepted: anything else in
  // a field that becomes a button on a stranger's phone is a way to hand a
  // client a javascript: or data: URL under the salon's name.
  const payLink = str(b.pay_link, 500);
  if (payLink && !/^https:\/\/[^\s]+$/i.test(payLink)) {
    throw httpError(400, 'A payment link must be a full https:// web address');
  }

  const inv = invites.create({
    staffId, serviceIds: svc.ids, date: b.date, startMin: start, endMin: start + minutes,
    priceCents: price, note: str(b.note, 1000), clientId: clientId || null,
    clientName: name, clientEmail: email, clientPhone: phone,
    payLink,
    payMode: invites.payRoute({ configured: paymentsConfigured(), inviteLink: payLink }),
  });
  return { invite: ownerInvite(inv) };
});

/**
 * The owner confirms the money arrived.
 *
 * The only route to a booking under `link`, because a payment link tells Kairo
 * nothing. This is where the appointment is finally created.
 */
route('POST', '/api/invites/:id/confirm', async ({ params }) => {
  const inv = invites.byId(params.id);
  if (!inv) throw httpError(404, 'That booking link no longer exists');
  if (inv.status === 'confirmed') {
    return { invite: ownerInvite(inv), already: true };
  }
  if (!invites.isLive(inv)) throw httpError(409, `That booking link is ${inv.status}`);
  if (!inv.claimed_at) throw httpError(409, 'Nobody has opened that link yet');
  const out = await confirmInvite(inv, { by: 'owner' });
  return out;
});

route('DELETE', '/api/invites/:id', async ({ params }) => {
  const inv = invites.byId(params.id);
  if (!inv) throw httpError(404, 'That booking link no longer exists');
  if (inv.status === 'confirmed') throw httpError(409, 'That one is already booked — cancel the appointment instead');
  invites.close(inv.id, 'cancelled');
  return { ok: true };
});

/**
 * Turn an accepted invite into a real appointment.
 *
 * Shared by the owner's confirm and by a hosted checkout coming back paid, so
 * a booking made either way is identical in every table afterwards — same
 * client resolution, same messages, same owner alert.
 */
async function confirmInvite(inv, { by = 'owner' } = {}) {
  const ids = String(inv.service_ids || '').split(',').map(Number).filter(Boolean);
  const services = ids
    .map((id) => db.prepare('SELECT * FROM services WHERE id = ?').get(id))
    .filter(Boolean);
  if (!services.length) throw httpError(409, 'The services on that link no longer exist');

  const { date: today, min: nowMin } = bizNow();
  if (invites.slotPassed(inv, { today, nowMin })) {
    invites.close(inv.id, 'cancelled');
    throw httpError(409, 'That slot has already passed');
  }
  // Somebody may have been booked over the top of it with force. Checked at
  // the last moment rather than trusted from when the link was sent.
  const clash = findConflict(inv.staff_id, inv.date, inv.start_min, inv.end_min);
  if (clash) throw httpError(409, 'That time has been booked since the link went out');

  const name = String(inv.client_name || '').trim();
  const first = name.split(/\s+/)[0] || 'Client';
  const last = name.split(/\s+/).slice(1).join(' ');
  const email = String(inv.client_email || '').toLowerCase();
  const phone = String(inv.client_phone || '');

  let client = inv.client_id ? db.prepare('SELECT * FROM clients WHERE id = ?').get(inv.client_id) : null;
  if (!client && email) client = db.prepare('SELECT * FROM clients WHERE email = ?').get(email);
  if (!client && phone) client = db.prepare('SELECT * FROM clients WHERE phone = ? AND first_name = ?').get(phone, first);
  if (!client) {
    const info = db.prepare('INSERT INTO clients (first_name, last_name, email, phone) VALUES (?, ?, ?, ?)')
      .run(first, last, email, phone);
    client = { id: Number(info.lastInsertRowid) };
  } else if ((!client.email && email) || (!client.phone && phone)) {
    // They gave us a detail we did not have. Filled in, never overwritten:
    // the salon's own record of a client beats one line typed into a link.
    db.prepare('UPDATE clients SET email = COALESCE(NULLIF(email, \'\'), ?), phone = COALESCE(NULLIF(phone, \'\'), ?) WHERE id = ?')
      .run(email, phone, client.id);
  }

  const noteParts = [inv.note && `From consultation: ${inv.note}`].filter(Boolean);
  const info = db.prepare(
    `INSERT INTO appointments (client_id, staff_id, service_id, date, start_min, end_min, status, notes, source)
     VALUES (?, ?, ?, ?, ?, ?, 'booked', ?, 'online')`
  ).run(client.id, inv.staff_id, services[0].id, inv.date, inv.start_min, inv.end_min,
    noteParts.join(' ').slice(0, 1000));
  const apptId = Number(info.lastInsertRowid);
  setApptServices(apptId, services.map((x) => x.id));

  // Money already collected is recorded against the booking, so the till does
  // not ask for it a second time when the client is standing there.
  //
  // Both routes count, and they are not equally certain. A hosted checkout was
  // verified with the provider. A payment link was asserted by the owner, who
  // looked at their own account and said so — which is the best evidence that
  // exists for a payment Kairo can't see, and is better recorded as the
  // owner's word (pay_provider 'manual') than not recorded at all and charged
  // twice.
  if (inv.status === 'paid' && inv.price_cents > 0) {
    db.prepare("UPDATE appointments SET deposit_cents = ?, deposit_status = 'paid', stripe_session_id = ?, pay_provider = ? WHERE id = ?")
      .run(inv.price_cents, inv.pay_ref || '', inv.pay_provider || 'manual', apptId);
  }

  invites.markConfirmed(inv.id, apptId);
  queueAppointmentMessages(apptId);
  processQueue().catch(() => {});
  if (by !== 'owner') notifyOwnerOfBooking(apptId).catch(() => {});

  const appt = db.prepare(`${APPT_SELECT} WHERE a.id = ?`).get(apptId);
  return {
    invite: ownerInvite(invites.byId(inv.id)),
    appointment_id: apptId,
    reference: `BK-${String(apptId).padStart(5, '0')}`,
    date: appt.date, start_min: appt.start_min, end_min: appt.end_min,
    service: appt.services_summary || appt.service_name, staff: appt.staff_name,
  };
}

/**
 * What the CLIENT is allowed to see, which is far less.
 *
 * The link is handed to one person in a private conversation, but a link
 * travels: forwarded, screenshotted, pasted into a group chat. So it shows the
 * appointment somebody is being offered and nothing about the salon's other
 * clients — no ids, no history, no record that this person is known here. The
 * name is echoed back only once they have typed it themselves.
 */
function publicInvite(inv) {
  const ids = String(inv.service_ids || '').split(',').map(Number).filter(Boolean);
  const services = ids.length
    ? db.prepare(`SELECT id, name, duration_min FROM services WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids)
    : [];
  const staff = db.prepare('SELECT name FROM staff WHERE id = ?').get(inv.staff_id);
  const route = inv.pay_mode || invites.payRoute({ configured: paymentsConfigured() });
  return {
    status: inv.status,
    date: inv.date, start_min: inv.start_min, end_min: inv.end_min,
    price_cents: inv.price_cents,
    currency: getSetting('currency', '$'),
    note: inv.note,
    services: ids.map((id) => services.find((x) => x.id === id)).filter(Boolean)
      .map((x) => ({ name: x.name, duration_min: x.duration_min })),
    staff_name: staff?.name || '',
    // Contact details are echoed back ONLY once this person typed them here
    // themselves. When the owner composed the invite against an existing client
    // record, those details are the salon's, not this page's: a link forwarded
    // into a group chat would otherwise hand out a real client's email and
    // mobile. The server still uses the owner's copy to match the record when
    // the booking is finally made — it just never travels to the browser.
    client_name: inv.claimed_at ? inv.client_name : '',
    client_email: inv.claimed_at ? inv.client_email : '',
    client_phone: inv.claimed_at ? inv.client_phone : '',
    expires_at: inv.expires_at,
    pay: {
      route,
      // This invite's own link, else the salon's. Sent only when that is
      // genuinely the route — there is no reason for it to travel with an
      // invite that is not using it.
      link: route === 'link' ? invites.linkOn(inv) : '',
      label: route === 'checkout' ? paymentInfo().label : '',
      // The gate on "I have paid". False until they have actually opened the
      // payment page, so the button cannot be tapped by somebody who never went.
      opened: Boolean(inv.link_opened_at),
      confirm_by: invites.confirmBy(),
    },
    business: {
      name: getSetting('business_name', ''),
      phone: getSetting('business_phone', ''),
      email: getSetting('business_email', ''),
    },
    brand: brandPayload(),
  };
}

/** Read an invite. Wrong or dead tokens all answer the same way. */
route('GET', '/api/public/invite', async ({ query }) => {
  const inv = invites.byToken(str(query.get('token'), 128));
  if (!inv) throw httpError(404, 'That booking link is not valid');
  const { date: today, min: nowMin } = bizNow();
  if (invites.slotPassed(inv, { today, nowMin }) && invites.isLive(inv)) {
    invites.close(inv.id, 'cancelled');
    return { invite: publicInvite(invites.byId(inv.id)), gone: 'passed' };
  }
  return { invite: publicInvite(inv) };
}, { auth: false });

/** "This is me." Records who, holds the slot, books nothing. */
route('POST', '/api/public/invite/claim', async ({ req }) => {
  const b = checkBody(await readJson(req), {
    token: s.str(128, { required: true }),
    name: s.str(200, { required: true }),
    email: s.str(200), phone: s.str(50),
  });
  const inv = invites.byToken(str(b.token, 128));
  if (!inv) throw httpError(404, 'That booking link is not valid');
  if (!invites.isLive(inv)) throw httpError(409, `That booking link is ${inv.status}`);
  const name = str(b.name, 200).trim();
  const email = str(b.email, 200).trim().toLowerCase();
  const phone = str(b.phone, 50).trim();
  if (!name) throw httpError(400, 'Please tell us your name');
  // One way to reach them, or the confirmation and the reminder have nowhere
  // to go and the salon is back to remembering on its own.
  if (!email && !phone) throw httpError(400, 'An email or a phone number is needed so we can confirm it');
  if (email && !looksLikeEmail(email)) throw httpError(400, 'That email address does not look right');
  const updated = invites.claim(inv.id, { name, email, phone });
  return { invite: publicInvite(updated) };
}, { auth: false });

/**
 * Start a hosted checkout for an invite.
 *
 * Only under the `checkout` route. Under `link` the salon's own payment link is
 * on the page already and Kairo is not in the middle of it.
 */
route('POST', '/api/public/invite/checkout', async ({ req }) => {
  const b = checkBody(await readJson(req), {
    token: s.str(128, { required: true }), origin: s.str(300),
  });
  const inv = invites.byToken(str(b.token, 128));
  if (!inv) throw httpError(404, 'That booking link is not valid');
  if (!invites.isLive(inv)) throw httpError(409, `That booking link is ${inv.status}`);
  if (!inv.claimed_at) throw httpError(409, 'Please put your details in first');
  if (invites.payRoute({ configured: paymentsConfigured() }) !== 'checkout') {
    throw httpError(409, 'This booking link does not take payment here');
  }
  if (inv.price_cents <= 0) throw httpError(409, 'There is nothing to pay on this one');
  const ids = String(inv.service_ids || '').split(',').map(Number).filter(Boolean);
  const services = ids.map((id) => db.prepare('SELECT name, price_cents FROM services WHERE id = ?').get(id)).filter(Boolean);
  // One line named after what they are actually buying. The invite's price
  // wins over the menu, because a consultation is where a quote is agreed.
  const items = [{ name: services.map((x) => x.name).join(' + ') || 'Appointment', cents: inv.price_cents }];
  const origin = str(b.origin, 300) || publicUrl() || `http://localhost:${process.env.PORT || 4820}`;
  const session = await createPayCheckout({
    appointmentId: `inv-${inv.id}`, items, origin, idemToken: inv.token.slice(0, 32),
    // Back to THIS invite, not to /book. The booking page has no idea what an
    // invite is: sending them there would take the money and leave the client
    // looking at a slot picker with no booking made.
    returnPath: `/invite/${encodeURIComponent(inv.token)}`,
  });
  db.prepare('UPDATE booking_invites SET pay_ref = ?, pay_provider = ? WHERE id = ?')
    .run(session.session_id, session.provider || payProvider(), inv.id);
  return { url: session.url };
}, { auth: false });

/**
 * Back from a hosted checkout. Asked of the provider, never taken on trust.
 *
 * A client who types "?paid=1" into the address bar has told us nothing, and a
 * booking confirmed on the strength of a query string is one the salon cannot
 * collect on.
 */
route('POST', '/api/public/invite/paid', async ({ req }) => {
  const b = checkBody(await readJson(req), {
    token: s.str(128, { required: true }), session_id: s.str(300),
  });
  const inv = invites.byToken(str(b.token, 128));
  if (!inv) throw httpError(404, 'That booking link is not valid');
  if (inv.status === 'confirmed') return { invite: publicInvite(inv), booked: true };
  if (!invites.isLive(inv)) throw httpError(409, `That booking link is ${inv.status}`);
  if (!inv.claimed_at) throw httpError(409, 'Please put your details in first');

  const ref = str(b.session_id, 300) || inv.pay_ref;
  if (!ref || ref !== inv.pay_ref) throw httpError(400, 'That payment does not belong to this booking');
  const check = await verifyPayment(ref, inv.pay_provider);
  if (!check.paid) throw httpError(402, 'That payment has not come through yet');
  invites.markPaid(inv.id, { ref, provider: inv.pay_provider });
  const out = await confirmInvite(invites.byId(inv.id), { by: 'client' });
  return { ...out, booked: true, invite: publicInvite(invites.byId(inv.id)) };
}, { auth: false });

/**
 * They tapped the Pay button.
 *
 * Its own call rather than trusting the page, because this is the gate on
 * "I have paid": a button disabled in the browser is a suggestion, not a rule.
 * Somebody who never opened the payment page cannot say they paid through it.
 *
 * It proves they went, not that they paid — nothing can prove the second under
 * a payment link. But it rules out the tap-through: a client who lands on the
 * page, ignores the payment and ticks the box to get their slot confirmed.
 */
route('POST', '/api/public/invite/opened', async ({ req }) => {
  const b = checkBody(await readJson(req), { token: s.str(128, { required: true }) });
  const inv = invites.byToken(str(b.token, 128));
  if (!inv) throw httpError(404, 'That booking link is not valid');
  if (!invites.isLive(inv)) throw httpError(409, `That booking link is ${inv.status}`);
  if (!inv.claimed_at) throw httpError(409, 'Please put your details in first');
  const updated = invites.markOpened(inv.id);
  return { invite: publicInvite(updated), link: invites.linkOn(updated) };
}, { auth: false });

/**
 * "I have paid" — the `link` route, where Kairo genuinely cannot know.
 *
 * A Stripe Payment Link or a PayPal.me address reports nothing back: no
 * webhook, no session, no receipt. So this records a claim, not a fact. The
 * slot stays held, the owner is told on their phone, and the booking exists
 * once they confirm the money landed. The page says exactly that, because a
 * client who leaves thinking they are booked when they are not is the worst
 * outcome available here.
 */
route('POST', '/api/public/invite/declare-paid', async ({ req }) => {
  const b = checkBody(await readJson(req), { token: s.str(128, { required: true }) });
  const inv = invites.byToken(str(b.token, 128));
  if (!inv) throw httpError(404, 'That booking link is not valid');
  if (inv.status === 'confirmed') return { invite: publicInvite(inv), booked: true };
  if (!invites.isLive(inv)) throw httpError(409, `That booking link is ${inv.status}`);
  if (!inv.claimed_at) throw httpError(409, 'Please put your details in first');
  if (invites.payRoute({ configured: paymentsConfigured(), inviteLink: inv.pay_link }) === 'checkout') {
    throw httpError(409, 'Please pay through the card form on this page');
  }
  // The gate. Enforced here and not only in the page, because the page is the
  // one part of this a client can edit.
  if (!inv.link_opened_at) {
    throw httpError(409, 'Please open the payment link first, then come back and confirm');
  }
  invites.markPaid(inv.id, { ref: '', provider: 'manual' });

  // Who turns this into a booking. Under 'auto' the client's word is enough
  // once they have been through the payment page, and their confirmation goes
  // out immediately — which is what most salons want and what makes the link
  // feel like a booking rather than a form. Under 'owner' the salon looks at
  // its own account first. Neither can verify the payment.
  if (invites.confirmBy() === 'auto') {
    const out = await confirmInvite(invites.byId(inv.id), { by: 'client' });
    return { ...out, booked: true, invite: publicInvite(invites.byId(inv.id)) };
  }
  // Straight to the owner's phone. This is the step that needs a human, and an
  // owner who does not find out has left a client waiting on a confirmation
  // that is never coming.
  pushInviteAwaitingCheck(inv.id).catch(() => {});
  return { invite: publicInvite(invites.byId(inv.id)), awaiting: true };
}, { auth: false });

/** No payment at all — accepting is the whole of it. */
route('POST', '/api/public/invite/accept', async ({ req }) => {
  const b = checkBody(await readJson(req), { token: s.str(128, { required: true }) });
  const inv = invites.byToken(str(b.token, 128));
  if (!inv) throw httpError(404, 'That booking link is not valid');
  if (inv.status === 'confirmed') return { invite: publicInvite(inv), booked: true };
  if (!invites.isLive(inv)) throw httpError(409, `That booking link is ${inv.status}`);
  if (!inv.claimed_at) throw httpError(409, 'Please put your details in first');
  if (invites.payRoute({ configured: paymentsConfigured() }) !== 'none') {
    throw httpError(409, 'This booking needs paying for first');
  }
  const out = await confirmInvite(inv, { by: 'client' });
  return { ...out, booked: true, invite: publicInvite(invites.byId(inv.id)) };
}, { auth: false });

/** They are not going ahead. Releases the slot immediately. */
route('POST', '/api/public/invite/decline', async ({ req }) => {
  const b = checkBody(await readJson(req), { token: s.str(128, { required: true }) });
  const inv = invites.byToken(str(b.token, 128));
  if (!inv) throw httpError(404, 'That booking link is not valid');
  if (inv.status === 'confirmed') throw httpError(409, 'That one is already booked — ring us to cancel it');
  invites.close(inv.id, 'declined');
  return { ok: true };
}, { auth: false });

// ─────────────────────────────────────────────────────────────────────────────
// Special requests
//
// "Can you do Tuesday at seven?" when Tuesday at seven is not on the page.
// Not the waitlist — that matches a freed slot automatically, and only for a
// day the salon already offers. This asks for anything, and the reply is the
// product. See docs/11-special-requests.md.
// ─────────────────────────────────────────────────────────────────────────────

const enquiriesEnabled = () => getSetting('enquiries_enabled', '1') === '1';

/**
 * Somebody could not find a time and said so.
 *
 * Deliberately writes NO client record. A waitlist entry has to create one —
 * it is a standing instruction to message that person later. This is one
 * message; making a client out of it would fill the salon's list with people
 * who asked about a Sunday once, and quietly opt them into whatever the list
 * is used for. The owner turns it into a client by booking them.
 */
route('POST', '/api/public/enquiry', async ({ req }) => {
  if (!enquiriesEnabled()) throw httpError(404, 'This salon is not taking requests here');
  if (getSetting('booking_enabled', '1') !== '1') throw httpError(404, 'Online booking is disabled');
  const b = checkBody(await readJson(req), {
    name: s.str(120, { required: true }),
    email: s.str(200),
    phone: s.str(50),
    // Wider than a date on purpose. The field is <input type="date">, but a
    // browser without support for it — an older phone, some in-app webviews —
    // renders a plain text box, and the customer types "next Tuesday". That is
    // useful, and losing their whole request over it would turn away the exact
    // person this feature exists to keep.
    want_date: s.str(40),
    when_text: s.str(200),
    service_id: s.num({ min: 1 }),
    message: s.str(1500, { required: true }),
    turnstile_token: s.str(2048),
  });
  // Same gate the booking form has. This is free text landing in front of the
  // owner, which makes it the softest target on the page.
  const human = await verifyTurnstile(b.turnstile_token, clientIp(req));
  if (!human.ok) throw httpError(400, human.detail);

  const name = str(b.name, 120);
  const email = str(b.email, 200).toLowerCase();
  const phone = str(b.phone, 50);
  const message = str(b.message, 1500);
  if (!name) throw httpError(400, 'Please tell us your name');
  if (!message) throw httpError(400, 'Please tell us what you are after');
  // Without one of these the owner reads a request they cannot answer, which
  // is worse than not receiving it: they know somebody wanted something and
  // cannot find out who.
  if (!email && !phone) throw httpError(400, 'Please leave an email or a phone number so we can reply');
  if (email && !looksLikeEmail(email)) throw httpError(400, 'That email address does not look right');
  // A real date goes in the date column. Anything else they typed there is
  // kept as words rather than thrown away: "next Tuesday" is more use to the
  // owner than an empty field.
  const typedDate = str(b.want_date, 40);
  const wantDate = isDateStr(typedDate) ? typedDate : '';
  const whenText = str(
    [!wantDate && typedDate ? typedDate : '', str(b.when_text, 200)].filter(Boolean).join(' · '),
    200,
  );

  // Matched to a client if we already know them, so the owner sees "this is
  // Ruby, she's been in eleven times" rather than a stranger's name. Looked
  // up only — never created.
  let clientId = null;
  if (email) clientId = db.prepare('SELECT id FROM clients WHERE lower(email) = ?').get(email)?.id ?? null;
  if (!clientId && phone) clientId = db.prepare('SELECT id FROM clients WHERE phone = ?').get(phone)?.id ?? null;

  const svc = Number(b.service_id) || 0;
  const serviceId = svc && db.prepare('SELECT id FROM services WHERE id = ? AND active = 1').get(svc) ? svc : null;

  const info = db.prepare(
    `INSERT INTO enquiries (client_id, name, email, phone, want_date, when_text, service_id, message)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(clientId, name, email, phone, wantDate, whenText, serviceId, message);

  pushEnquiry(Number(info.lastInsertRowid)).catch(() => {});
  return {
    ok: true,
    detail: "Thanks — that's with us. We'll get back to you as soon as we can.",
  };
}, { auth: false });

/** "Ruby asked about Sunday." The alert that makes this worth having. */
async function pushEnquiry(id) {
  if (!wantsPush('enquiry')) return { sent: 0, skipped: 'not wanted' };
  const e = db.prepare('SELECT * FROM enquiries WHERE id = ?').get(id);
  if (!e) return { sent: 0, skipped: 'no enquiry' };
  const when = e.want_date || e.when_text;
  return pushToOwner({
    title: 'Special request',
    body: `${e.name}${when ? ` — ${when}` : ''}: ${String(e.message).slice(0, 120)}`,
    threadId: 'enquiries',
    collapseId: `enquiry-${e.id}`,
    data: { kind: 'enquiry', enquiry_id: e.id },
  });
}

/** The owner's list. Newest first, unanswered first. */
route('GET', '/api/enquiries', async ({ query }) => {
  const all = String(query.get('all') || '') === '1';
  const rows = db.prepare(
    `SELECT e.*, sv.name AS service_name,
            c.first_name, c.last_name,
            (SELECT COUNT(*) FROM appointments a
              WHERE a.client_id = c.id AND a.status NOT IN ('cancelled')) AS visits
       FROM enquiries e
       LEFT JOIN services sv ON sv.id = e.service_id
       LEFT JOIN clients c ON c.id = e.client_id
      ${all ? '' : "WHERE e.status = 'new'"}
      ORDER BY CASE e.status WHEN 'new' THEN 0 ELSE 1 END, e.id DESC
      LIMIT 200`
  ).all();
  return {
    enquiries: rows.map((r) => ({
      id: r.id, name: r.name, email: r.email, phone: r.phone,
      want_date: r.want_date, when_text: r.when_text,
      service_name: r.service_name || '', message: r.message,
      status: r.status, created_at: r.created_at, done_at: r.done_at,
      // Whether the salon already knows them, and how well. The difference
      // between "a stranger asked" and "your Tuesday regular asked".
      known: r.client_id ? { id: r.client_id, visits: r.visits || 0 } : null,
    })),
    open_count: db.prepare("SELECT COUNT(*) AS n FROM enquiries WHERE status = 'new'").get().n,
    enabled: enquiriesEnabled(),
  };
});

/** Dealt with. Reversible, because "done" is a judgement and judgements slip. */
route('POST', '/api/enquiries/:id/done', async ({ req, params }) => {
  const b = await readJson(req).catch(() => ({}));
  const reopen = b && b.reopen === true;
  const row = db.prepare('SELECT id FROM enquiries WHERE id = ?').get(params.id);
  if (!row) throw httpError(404, 'That request no longer exists');
  if (reopen) {
    db.prepare("UPDATE enquiries SET status = 'new', done_at = '' WHERE id = ?").run(params.id);
  } else {
    db.prepare("UPDATE enquiries SET status = 'done', done_at = datetime('now') WHERE id = ?").run(params.id);
  }
  return { ok: true, status: reopen ? 'new' : 'done' };
});

route('DELETE', '/api/enquiries/:id', async ({ params }) => {
  db.prepare('DELETE FROM enquiries WHERE id = ?').run(params.id);
  return { ok: true };
});
