#!/usr/bin/env node
// A test that cannot fail is not a test.
//
// This deliberately breaks Kairo — one defect at a time, in a throwaway copy
// of the repo — and requires the suite that guards that behaviour to FAIL.
// A mutation that survives means the suite is not actually checking what it
// claims to, and this script exits non-zero so CI goes red.
//
//   npm run test:falsify            # every mutation
//   node test/falsify.mjs auth-gate # one, by name
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// name → { file, find, replace, suites }. `find` must occur exactly once.
const MUTATIONS = {
  'auth-gate': {
    file: 'src/api.js', suites: ['auth'],
    find: "if (!user) return sendJson(res, 401, { error: 'Not signed in' });",
    replace: "if (false) return sendJson(res, 401, { error: 'Not signed in' });",
  },
  'session-version-ignored': {
    file: 'src/api.js', suites: ['auth'],
    find: 'if (row && row.token_version === sess.version) user = row;',
    replace: 'if (row) user = row;',
  },
  'cookie-not-httponly': {
    file: 'src/auth.js', suites: ['auth'],
    find: 'return `Path=/; HttpOnly; SameSite=Lax${secure ? \'; Secure\' : \'\'}`;',
    replace: 'return `Path=/; SameSite=Lax${secure ? \'; Secure\' : \'\'}`;',
  },
  // ── Consultation-first booking ────────────────────────────────────────────
  // The four ways this feature could quietly betray the owner who asked for it.
  'invite-slot-not-held': {
    file: 'src/api.js', suites: ['invites'],
    find: '  busy.push(...invites.heldSlotsFor(staffId, date));',
    replace: '',
  },
  'invite-books-without-payment': {
    file: 'src/api.js', suites: ['invites'],
    find: "  invites.markPaid(inv.id, { ref: '', provider: 'manual' });",
    replace: "  invites.markPaid(inv.id, { ref: '', provider: 'manual' });\n  await confirmInvite(invites.byId(inv.id), { by: 'client' });",
  },
  'consult-mode-only-hides-the-page': {
    file: 'src/api.js', suites: ['invites'],
    find: "  if (invites.consultMode()) throw httpError(404, 'This salon books by consultation');\n  const b = checkBody(await readJson(req), {\n    service_id: s.num(), service_ids: s.arr(s.num(), 20), staff_id: s.num(), location_id: s.num(),",
    replace: "  const b = checkBody(await readJson(req), {\n    service_id: s.num(), service_ids: s.arr(s.num(), 20), staff_id: s.num(), location_id: s.num(),",
  },
  'dead-invite-still-usable': {
    file: 'src/invites.js', suites: ['invites'],
    find: "export function isLive(inv) {\n  return Boolean(inv) && !FINAL_STATUSES.includes(inv.status);\n}",
    replace: "export function isLive(inv) {\n  return Boolean(inv);\n}",
  },
  'invite-link-falls-through-to-the-app': {
    file: 'server.js', suites: ['invites'],
    find: "  if (rel.startsWith('/invite/')) rel = '/invite.html'; // consultation-first booking link",
    replace: '',
  },
  'expired-invites-never-released': {
    file: 'src/invites.js', suites: ['invites'],
    find: "        AND expires_at != '' AND expires_at <= ?`",
    replace: "        AND expires_at != '' AND expires_at > ?`",
  },
  'invite-can-double-book-a-held-slot': {
    file: 'src/api.js', suites: ['invites'],
    find: 'if (!freeSlotsFor(staffId, b.date, minutes).includes(start)) {',
    replace: 'if (false) {',
  },
  'invite-page-leaks-client-contacts': {
    file: 'src/api.js', suites: ['invites'],
    find: "    client_name: inv.claimed_at ? inv.client_name : '',",
    replace: '    client_name: inv.client_name,',
  },
  'invite-checkout-returns-to-book': {
    file: 'src/api.js', suites: ['payments'],
    find: "    returnPath: `/invite/${encodeURIComponent(inv.token)}`,",
    replace: '',
  },
  'confirmed-payment-not-recorded': {
    file: 'src/api.js', suites: ['invites'],
    find: "  if (inv.status === 'paid' && inv.price_cents > 0) {",
    replace: "  if (false) {",
  },
  'paid-tick-without-opening-the-link': {
    file: 'src/api.js', suites: ['invites'],
    find: "  if (!inv.link_opened_at) {\n    throw httpError(409, 'Please open the payment link first, then come back and confirm');\n  }",
    replace: '',
  },
  'invite-link-ignored-for-the-salon-wide-one': {
    file: 'src/invites.js', suites: ['invites'],
    find: "  const link = String(inviteLink || getSetting('pos_payment_link', '') || '').trim();",
    replace: "  const link = String(getSetting('pos_payment_link', '') || '').trim();",
  },
  'any-url-becomes-a-pay-button': {
    file: 'src/api.js', suites: ['invites'],
    find: "  if (payLink && !/^https:\\/\\/[^\\s]+$/i.test(payLink)) {",
    replace: '  if (false) {',
  },
  'public-page-shows-the-wrong-payment-link': {
    file: 'src/invites.js', suites: ['invites'],
    find: "  return String(inv?.pay_link || getSetting('pos_payment_link', '') || '').trim();",
    replace: "  return String(getSetting('pos_payment_link', '') || '').trim();",
  },
  'push-preferences-ignored': {
    file: 'src/api.js', suites: ['owner-push'],
    find: "  return getSetting(key, '1') === '1';",
    replace: '  return true;',
  },
  'app-told-the-wrong-notification-settings': {
    file: 'src/api.js', suites: ['owner-push'],
    find: "      daily_summary: getSetting('push_daily_summary', '0') === '1',",
    replace: '      daily_summary: true,',
  },
  'summary-hour-not-clamped': {
    file: 'src/api.js', suites: ['owner-push'],
    find: "      summary_hour: clampInt(getSetting('push_summary_hour', '7'), 0, 23, 7),",
    replace: "      summary_hour: Number(getSetting('push_summary_hour', '7')),",
  },
  // ── Special requests ──────────────────────────────────────────────────────
  'enquiries-off-only-hides-the-panel': {
    file: 'src/api.js', suites: ['enquiries'],
    find: "  if (!enquiriesEnabled()) throw httpError(404, 'This salon is not taking requests here');",
    replace: '',
  },
  'enquiry-makes-a-client-of-everyone-who-asks': {
    file: 'src/api.js', suites: ['enquiries'],
    find: '  let clientId = null;\n  if (email) clientId = db.prepare(\'SELECT id FROM clients WHERE lower(email) = ?\').get(email)?.id ?? null;',
    replace: "  let clientId = null;\n  if (email) clientId = Number(db.prepare('INSERT INTO clients (first_name, email) VALUES (?, ?)').run(name, email).lastInsertRowid);",
  },
  'enquiry-accepts-nobody-to-reply-to': {
    file: 'src/api.js', suites: ['enquiries'],
    find: "  if (!email && !phone) throw httpError(400, 'Please leave an email or a phone number so we can reply');",
    replace: '',
  },
  'enquiry-loses-a-date-typed-in-words': {
    file: 'src/api.js', suites: ['enquiries'],
    find: "    [!wantDate && typedDate ? typedDate : '', str(b.when_text, 200)].filter(Boolean).join(' · '),",
    replace: "    [str(b.when_text, 200)].filter(Boolean).join(' · '),",
  },
  'enquiry-alert-cannot-be-turned-off': {
    file: 'src/api.js', suites: ['enquiries'],
    find: "      enquiry: getSetting('push_enquiry', '1') === '1',",
    replace: '      enquiry: true,',
  },
  // ── Signing in at login.kairobookings.com ─────────────────────────────────
  'sign-in-pass-works-twice': {
    file: 'src/central-login.js', suites: ['central-login'],
    find: "  const row = db.prepare('DELETE FROM login_handoffs WHERE token_hash = ? RETURNING *').get(sha256(t));",
    replace: "  const row = db.prepare('SELECT * FROM login_handoffs WHERE token_hash = ?').get(sha256(t));",
  },
  'sign-in-pass-never-expires': {
    file: 'src/central-login.js', suites: ['central-login'],
    find: '  if (row.expires_at <= sqlTime(now)) return null;',
    replace: '',
  },
  'sign-in-pass-stored-in-plain': {
    file: 'src/central-login.js', suites: ['central-login'],
    find: '    ).run(sha256(token), match.userId, sqlTime(now + HANDOFF_TTL_MS),',
    replace: '    ).run(token, match.userId, sqlTime(now + HANDOFF_TTL_MS),',
  },
  'front-door-decided-after-the-salon': {
    file: 'server.js', suites: ['central-login'],
    find: '  if (MULTI && isLoginHost(host)) { await handleLoginHost(req, res, url); return; }\n  const tenant = resolveHost(host);',
    replace: '  const tenant = resolveHost(host);\n  if (!tenant && MULTI && isLoginHost(host)) { await handleLoginHost(req, res, url); return; }',
  },
  'locked-email-still-signs-in': {
    file: 'src/central-login.js', suites: ['central-login'],
    find: '  if (!f || f.lockedUntil <= now) return 0;',
    replace: '  return 0;',
  },
  'two-businesses-guessed-not-asked': {
    file: 'src/login-host.js', suites: ['central-login'],
    find: '  if (matches.length > 1 && !slug) {',
    replace: '  if (false) {',
  },
  'wrong-password-says-the-account-exists': {
    file: 'src/central-login.js', suites: ['central-login'],
    find: '      if (!verifyPassword(pass, user.salt, user.pass_hash)) return;',
    replace: "      if (!verifyPassword(pass, user.salt, user.pass_hash)) { matches.push({ wrongPasswordOnly: true, slug, tenant, userId: user.id, business: slug }); return; }",
  },
  'impostor-salon-offered-as-a-target': {
    file: 'src/central-login.js', suites: ['central-login'],
    find: '    if (`${slug}.${BASE_DOMAIN}` === loginHost()) continue;',
    replace: '',
  },
  'front-door-serves-the-owner-app': {
    file: 'src/login-host.js', suites: ['central-login'],
    find: "  const a = ASSETS.get(pathname);\n  if (!a) {",
    // The front door's own files live in frontdoor/, so the mutation has to
    // name public/ itself to reach the owner app — which is what it models.
    replace: "  const a = ASSETS.get(pathname) || { dir: PUBLIC_DIR, file: pathname.replace(/^\\//, ''), type: 'text/javascript', cache: 'no-cache' };\n  if (!a) {",
  },
  'sign-in-picker-shows-the-form-too': {
    file: 'frontdoor/index.html', suites: ['central-login'],
    find: '    [hidden] { display: none !important; }',
    replace: '',
  },
  // The iPhone app opens on the front door, and App Review rejects an app that
  // leads to where the thing it signs in to is sold.
  'app-shows-get-started': {
    file: 'frontdoor/index.html', suites: ['central-login'],
    find: '<p class="signup site-only">New to Kairo?',
    replace: '<p class="signup">New to Kairo?',
  },
  'app-front-door-never-marks-itself': {
    file: 'frontdoor/login.js', suites: ['central-login'],
    find: "  if (window.kairoNative) document.documentElement.classList.add('kairo-app');\n",
    replace: '',
  },
  // Without the marker, an app whose saved address stops naming a salon shows
  // "No salon at this address" on every launch with no way out — the App
  // Review rejection of 28 September 2026.
  'no-salon-page-does-not-tell-the-app': {
    file: 'server.js', suites: ['central-login'],
    find: "  res.setHeader('X-Kairo-No-Salon', '1');\n",
    replace: '',
  },
  'no-salon-page-is-a-dead-end': {
    file: 'server.js', suites: ['central-login'],
    find: "  const front = /^[a-z0-9.-]+$/.test(loginHost()) ? `https://${loginHost()}/` : '';",
    replace: "  const front = '';",
  },
  'demo-calendar-empty-after-a-fortnight': {
    file: 'src/db.js', suites: ['tenants'],
    find: '    for (let d = 14; d <= 42; d++) {',
    replace: '    for (let d = 14; d <= 13; d++) {',
  },
  // Kai, the agent. Each is a way the owner could lose control of their own
  // salon to a sentence — or to a sentence somebody else wrote into a note.
  'kai-deletes-without-confirm': {
    file: 'src/kai-catalogue.js', suites: ['kai-agent'],
    find: "  { method: 'DELETE' },\n",
    replace: '',
  },
  'kai-can-reach-the-account-routes': {
    file: 'src/kai-catalogue.js', suites: ['kai-agent'],
    find: "/^\\/api\\/account\\/(delete|refund|profile)/, ",
    replace: '',
  },
  'kai-sees-secrets': {
    file: 'src/api.js', suites: ['kai-agent'],
    find: "    if (isSecretSetting(k) || /^(salt|pass_hash|token_version)$/.test(k)) { if (x) out[k] = '(hidden)'; continue; }\n",
    replace: '',
  },
  'kai-sets-keys': {
    file: 'src/api.js', suites: ['kai-agent'],
    find: "      if (secret.length) return { error:",
    replace: "      if (false) return { error:",
  },
  'kai-keeps-a-confirm-open-after-the-owner-moves-on': {
    file: 'src/kai-agent.js', suites: ['kai-agent'],
    find: "      content.push(...chat.pending.results, ...declined(chat.pending.uses));",
    replace: "      content.push(...chat.pending.results);",
  },
  'kai-chats-readable-by-anyone': {
    file: 'src/kai-agent.js', suites: ['kai-agent'],
    find: "  const row = db.prepare('SELECT * FROM kai_chats WHERE id = ? AND user_id = ?').get(id, userId);",
    replace: "  const row = db.prepare('SELECT * FROM kai_chats WHERE id = ? OR user_id = ?').get(id, userId);",
  },
  'kai-talks-to-anthropic-without-consent': {
    file: 'src/api.js', suites: ['kai-agent'],
    find: "  if (!kaiConsented(user)) {\n    throw Object.assign(httpError(428,",
    replace: "  if (false) {\n    throw Object.assign(httpError(428,",
  },
  'kai-has-no-daily-cap': {
    file: 'src/api.js', suites: ['kai-agent'],
    find: '  if (used >= KAI_DAILY_LIMIT()) {',
    replace: '  if (false) {',
  },
  'clicksend-password-in-settings-list': {
    file: 'src/db.js', suites: ['kai-agent'],
    find: "  'clicksend_login_password',",
    replace: '',
  },
  'app-banner-on-the-booking-page': {
    file: 'server.js', suites: ['app-store'],
    find: "    res.end(rel === '/index.html' ? withAppBanner(data) : data);",
    replace: "    res.end(ext === '.html' ? withAppBanner(String(data).replace('</head>', '<!--app-store--></head>')) : data);",
  },
  'app-store-takes-any-listing': {
    file: 'src/app-store.js', suites: ['app-store'],
    find: "      const hit = (body.results || []).find((r) => r.bundleId === BUNDLE_ID);",
    replace: "      const hit = (body.results || [])[0];",
  },
  'signup-forgets-the-page-that-sold-it': {
    file: 'platform/signup.js', suites: ['signup'],
    find: "  ).run(ownerId, slug, businessName, abnDigits, clean(input.tz, 60) || 'Australia/Melbourne', phone, trial ? 0 : planTotal(plan), trial ? 'trial' : plan.id, hash, salt, clean(ip, 60), token, source);",
    replace: "  ).run(ownerId, slug, businessName, abnDigits, clean(input.tz, 60) || 'Australia/Melbourne', phone, trial ? 0 : planTotal(plan), trial ? 'trial' : plan.id, hash, salt, clean(ip, 60), token, '');",
  },
  'signup-source-taken-unchecked': {
    file: 'platform/signup.js', suites: ['signup'],
    find: "  let source = /^[a-z0-9][a-z0-9-]{0,59}$/.test(String(input.source ?? '')) ? String(input.source) : '';",
    replace: "  let source = String(input.source ?? '').slice(0, 60);",
  },
  'update-offered-to-an-app-ahead-of-the-store': {
    file: 'public/js/native.js', suites: ['app-store'],
    find: "  return Boolean(mine && VERSION_RE.test(String(storeVersion || '')) && isNewer(storeVersion, mine));",
    replace: "  return Boolean(mine && VERSION_RE.test(String(storeVersion || '')) && storeVersion !== mine);",
  },
  'versions-compared-as-text': {
    file: 'public/js/native.js', suites: ['app-store'],
    find: "  for (let i = 0; i < Math.max(x.length, y.length); i += 1) {",
    replace: "  return String(a) > String(b);\n  for (let i = 0; i < Math.max(x.length, y.length); i += 1) {",
  },
  'old-builds-taken-as-the-oldest': {
    file: 'public/js/native.js', suites: ['app-store'],
    find: "const BRIDGE_APP = { 1: '1.0.0', 2: '1.0.2', 3: '1.0.3' };",
    replace: "const BRIDGE_APP = { 1: '1.0.0', 2: '1.0.0', 3: '1.0.0' };",
  },
  'store-version-taken-unchecked': {
    file: 'src/app-store.js', suites: ['app-store'],
    find: "        return { id: String(hit.trackId), version: VERSION_RE.test(String(hit.version)) ? String(hit.version) : '' };",
    replace: "        return { id: String(hit.trackId), version: String(hit.version ?? '') };",
  },
  'store-version-not-told-to-the-app': {
    file: 'src/api.js', suites: ['app-store'],
    find: "  app_store_version: appStoreVersion(),\n",
    replace: '',
  },
  'app-store-id-unchecked': {
    file: 'src/app-store.js', suites: ['app-store'],
    find: "  if (/^\\d{6,12}$/.test(pinned)) return pinned;",
    replace: "  if (pinned) return pinned;",
  },
  'kai-sends-test-messages-unasked': {
    file: 'src/kai-catalogue.js', suites: ['kai-agent'],
    find: "  { method: 'POST', path: /^\\/api\\/messages\\/test$/ },\n",
    replace: '',
  },
  'kai-ignores-the-salon-switch': {
    file: 'src/api.js', suites: ['kai-agent'],
    find: "const kaiSalonAllows = () => getSetting('kai_enabled', '1') !== '0';",
    replace: 'const kaiSalonAllows = () => true;',
  },
  'operator-removes-a-live-salon': {
    file: 'platform/signup.js', suites: ['signup'],
    find: "  // A refunded or deleted salon reads as absent here, exactly like one never built.\n  if (tenant) {",
    replace: "  if (false) {",
  },
  'operator-removes-paid-money': {
    file: 'platform/signup.js', suites: ['signup'],
    find: '  if (UNSETTLED.has(b.state)) {',
    replace: '  if (false) {',
  },
  'welcome-email-says-connect-email': {
    file: 'platform/notify.js', suites: ['welcome-email'],
    find: "  const emailLine = sending === 'none'",
    replace: "  const emailLine = true",
  },
  'clicksend-gets-numbers-as-typed': {
    file: 'src/notify.js', suites: ['connect'],
    find: '  const message = { body, to: auNumber(to) };',
    replace: '  const message = { body, to };',
  },
  'double-booking-allowed': {
    file: 'src/api.js', suites: ['public-booking'],
    find: 'if (!freeSlotsFor(staffId, b.date, duration, slotOpts).includes(start)) {',
    replace: 'if (false) {',
  },
  // They pick a time, you approve (docs/15-approve-bookings.md).
  'request-time-not-held': {
    file: 'src/api.js', suites: ['booking-requests'],
    find: '  busy.push(...requests.heldSlotsFor(staffId, date, { exceptId: exceptRequestId }));',
    replace: '',
  },
  'request-books-straight-in': {
    file: 'src/api.js', suites: ['booking-requests'],
    find: 'return placeOnlineBooking(b, { asRequest: requests.approveMode() });',
    replace: 'return placeOnlineBooking(b, { asRequest: false });',
  },
  'service-photo-any-bytes': {
    file: 'src/api.js', suites: ['service-photos'],
    find: "if (!bytes.length || !magic.every((b, i) => bytes[i] === b)) throw httpError(400, \"That file doesn't look like a photo\");",
    replace: '',
  },
  'booking-message-unescaped': {
    file: 'src/email-html.js', suites: ['booking-message'],
    find: "${esc(String(n.text).trim()).replace(/\\r?\\n/g, '<br>')}",
    replace: "${String(n.text).trim().replace(/\\r?\\n/g, '<br>')}",
  },
  'booking-message-dropped': {
    file: 'src/api.js', suites: ['booking-message'],
    find: "message: a.b.client_message || '' });",
    replace: "message: '' });",
  },
  'terms-tick-not-enforced': {
    file: 'src/api.js', suites: ['booking-terms'],
    find: "if (terms?.required && !fromRequest && b.agreed_terms !== true) {",
    replace: "if (false) {",
  },
  // A past visit must keep the name and price it had on the day.
  'history-reads-todays-menu': {
    file: 'src/api.js', suites: ['client-history'],
    find: "name: r.svc_name || r.now_name || 'A service that has since been deleted',",
    replace: "name: r.now_name || r.svc_name || 'A service that has since been deleted',",
  },
  'history-counts-cancellations-as-visits': {
    file: 'src/api.js', suites: ['client-history'],
    find: "const attended = visits.filter((v) => v.state === 'completed' || v.state === 'unmarked');",
    replace: "const attended = visits;",
  },
  'unknown-fields-accepted': {
    file: 'src/validate.js', suites: ['public-booking', 'settings'],
    find: 'if (!(key in schema)) throw httpError(400, `Unexpected field: ${path}${key}`);',
    replace: '',
  },
  'rate-limit-never-fires': {
    file: 'src/ratelimit.js', suites: ['ratelimit'],
    find: 'if (w.count > policy.limit) {',
    replace: 'if (false) {',
  },
  'secrets-unmasked': {
    file: 'src/db.js', suites: ['settings', 'security'],
    find: 'if (SECRET_SETTINGS.has(r.key)) {',
    replace: 'if (false) {',
  },
  'csp-missing': {
    file: 'server.js', suites: ['boot'],
    find: "res.setHeader('Content-Security-Policy', cspFor(url.pathname));",
    replace: '',
  },
  'ics-without-token': {
    file: 'src/api.js', suites: ['security'],
    find: "if (!recordTokenValid('ics', params.id, query.get('t'), getSetting('session_secret'))) {",
    replace: 'if (false) {',
  },
  'cancel-window-ignored': {
    file: 'src/api.js', suites: ['cancel'],
    find: 'if (ctx.tooLate) {',
    replace: 'if (false) {',
  },
  'origin-lock-never-blocks': {
    file: 'src/origin.js', suites: ['origin-lock'],
    find: "block: m === 'enforce',",
    replace: 'block: false,',
  },
  'admin-email-case-kept': {
    file: 'src/db.js', suites: ['backup-and-boot'],
    find: "String(process.env.KAIRO_ADMIN_EMAIL || 'admin@kairo.local').trim().toLowerCase(),",
    replace: "String(process.env.KAIRO_ADMIN_EMAIL || 'admin@kairo.local'),",
  },
  'move-drops-client': {
    file: 'src/api.js', suites: ['messages'],
    find: "const clientId = ('client_id' in a.b || a.b.new_client) ? a.clientId : before.client_id;",
    replace: 'const clientId = a.clientId;',
  },
  'forwarded-host-trusted-without-the-secret': {
    file: 'src/tenant.js', suites: ['tenants'],
    find: "  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return headers.host;",
    replace: '',
  },
  'front-door-on-without-a-secret': {
    file: 'src/tenant.js', suites: ['tenants'],
    find: '  if (!want || !real) return headers.host;',
    replace: '  if (!real) return headers.host;',
  },
  // An address that names nobody must get nobody. Falling back to "some"
  // tenant is how one salon ends up served another salon's client list. The
  // parse moved into slugForHost on 13 September; the property did not.
  'host-routing-picks-first-tenant': {
    file: 'src/tenant.js', suites: ['tenants'],
    find: '  const slug = slugForHost(hostHeader);\n  return slug ? getTenant(slug) : null;',
    replace: '  const slug = slugForHost(hostHeader);\n  return getTenant(slug || listTenantSlugs()[0]);',
  },
  'read-only-not-enforced': {
    file: 'server.js', suites: ['tenants'],
    find: "if (isReadOnly() && req.method !== 'GET' && req.method !== 'HEAD'",
    replace: "if (false && req.method !== 'GET' && req.method !== 'HEAD'",
  },
  'muted-still-sends': {
    file: 'src/notify.js', suites: ['tenants'],
    find: 'if (isMuted()) {',
    replace: 'if (false) {',
  },
  'rate-limit-shared-across-salons': {
    file: 'src/api.js', suites: ['tenants'],
    find: 'const over = rateHit(bucket, slug ? `${slug}:${ip}` : ip);',
    replace: 'const over = rateHit(bucket, ip);',
  },
  'verifier-ignores-row-counts': {
    file: 'scripts/migrate-tenant.mjs', suites: ['migrate'],
    find: "  for (const t of a.tables) check(`rows: ${t}`, a.counts[t], b.counts[t]);",
    replace: '',
  },
  // --across-versions is the one place that is allowed to turn a red check
  // green, so each of its guards gets its own mutation. A survivor here means
  // the move could wave a real difference through at one in the morning.
  'across-versions-explains-everything': {
    file: 'scripts/migrate-tenant.mjs', suites: ['migrate'],
    find: '  return rows.map((r) => {\n    if (r.pass) return r;',
    replace: "  return rows.map((r) => {\n    if (r.pass) return r;\n    return { ...r, pass: true, benign: 'version change' };",
  },
  'across-versions-allows-a-removed-table': {
    file: 'scripts/migrate-tenant.mjs', suites: ['migrate'],
    find: '      if (removedTables.length === 0 && addedTables.length > 0 && addedTablesEmpty) {',
    replace: '      if (addedTables.length > 0 && addedTablesEmpty) {',
  },
  'across-versions-allows-a-populated-new-table': {
    file: 'scripts/migrate-tenant.mjs', suites: ['migrate'],
    find: '  const addedTablesEmpty = addedTables.every((t) => b.counts[t] === 0);',
    replace: '  const addedTablesEmpty = true;',
  },
  'across-versions-allows-a-removed-setting': {
    file: 'scripts/migrate-tenant.mjs', suites: ['migrate'],
    find: '  const settingsAdditive = removedKeys.length === 0 && addedKeysDefault;',
    replace: '  const settingsAdditive = addedKeysDefault;',
  },
  'across-versions-allows-a-non-default-setting': {
    file: 'scripts/migrate-tenant.mjs', suites: ['migrate'],
    find: "const isDefault = (v) => v === '' || v === '0';",
    replace: 'const isDefault = () => true;',
  },
  'across-versions-stamp-value-unchecked': {
    file: 'scripts/migrate-tenant.mjs', suites: ['migrate'],
    find: '    if (m && SELF_UPDATING.has(m[1]) && looksLikeStamp(r.a) && looksLikeStamp(r.b)) {',
    replace: '    if (m && SELF_UPDATING.has(m[1])) {',
  },
  // The purchase funnel's silent failure: a code that never sent, reported as
  // sent. Three guards, three mutations.
  'resend-claims-success-when-it-failed': {
    file: 'platform/signup.js', suites: ['signup'],
    find: '  if (!r.ok) {',
    replace: '  if (false) {',
  },
  'undeliverable-code-tells-nobody': {
    file: 'platform/signup.js', suites: ['signup'],
    find: "    openTask(b.id, `code:${kind}:undeliverable`, `A ${kind} code could not be sent: ${r.detail}`);",
    replace: '',
  },
  'policies-only-answer-with-dot-html': {
    file: 'platform/server.js', suites: ['signup'],
    find: "    if (POLICY_PAGES.has(p.slice(1))) return serveStatic(res, `${p.slice(1)}.html`);",
    replace: '',
  },
  'provisioning-assumes-gst-registered': {
    file: 'platform/signup.js', suites: ['signup'],
    find: "        tax_rate: '0',",
    replace: "        tax_rate: '10',",
  },
  // The cutover script must fall back to the judged comparison. Without it,
  // every real cross-version move stops at step 3 — which is what happened on
  // the first move, and why four rows got diffed by hand at one in the morning.
  'cutover-stops-on-any-version-difference': {
    file: 'scripts/move-tenant.mjs', suites: ['move-tenant'],
    find: "  v = verify(['--across-versions']);",
    replace: '',
  },
  'cutover-skips-the-strict-comparison': {
    file: 'scripts/move-tenant.mjs', suites: ['move-tenant'],
    find: 'let v = verify();',
    replace: "let v = verify(['--across-versions']);",
  },
  // Updating a shard safely. Each of these was the real behaviour until
  // 13 September, and the first one ended the process for every salon at once.
  'one-salons-bad-database-takes-the-shard-down': {
    file: 'src/tenant.js', suites: ['shard-updates'],
    find: '  } catch (err) {',
    replace: '  } catch (err) { throw err;',
  },
  'a-request-that-throws-ends-the-process': {
    file: 'server.js', suites: ['shard-updates'],
    find: '    console.error(`request ${req.method} ${req.url}:`, err?.stack || err?.message || err);',
    replace: '    throw err;',
  },
  'a-broken-salon-is-told-it-does-not-exist': {
    file: 'server.js', suites: ['shard-updates'],
    find: '    if (MULTI && tenantFault(slugForHost(host))) { salonUnavailable(res, url.pathname); return; }',
    replace: '',
  },
  'readiness-only-reports-salons-something-already-opened': {
    file: 'server.js', suites: ['shard-updates'],
    find: '  if (MULTI) for (const slug of listTenantSlugs()) getTenant(slug);',
    replace: '',
  },
  'readiness-always-says-ok': {
    file: 'server.js', suites: ['shard-updates'],
    find: '    ok: degraded.length === 0,',
    replace: '    ok: true,',
  },
  'readiness-never-reports-a-shard-serving-nobody': {
    file: 'server.js', suites: ['shard-updates'],
    find: '  sendJson(res, serving > 0 || salons === 0 ? 200 : 503, {',
    replace: '  sendJson(res, 200, {',
  },
  // Reaching the new tenant before its address points at the shard. The old
  // way — a <slug>-preview alias in tenant.json domains — passed its tests and
  // could never work in production, because the domains index is only
  // consulted for a host OUTSIDE the base domain and the alias was inside it.
  'cutover-compares-without-forwarding-the-real-hostname': {
    file: 'scripts/move-tenant.mjs', suites: ['move-tenant'],
    find: "  ...(via ? [] : ['--forward-secret', secret])],",
    replace: '  ],',
  },
  'cutover-sends-the-salon-before-knowing-it-can-check-it': {
    file: 'scripts/move-tenant.mjs', suites: ['move-tenant'],
    find: 'if (!via && !secret) {',
    replace: 'if (false) {',
  },
  // Whether a salon still has an off-site copy. Every salon on a shard shares
  // one disk, so this is the only thing between a lost disk and a lost
  // business — and it is the kind of thing that fails in silence.
  'backup-check-calls-a-stopped-schedule-healthy': {
    file: 'scripts/backup-check.mjs', suites: ['backup-check'],
    find: '  if (ageDays > every * 2) {',
    replace: '  if (false) {',
  },
  'backup-check-ignores-a-failed-attempt': {
    file: 'scripts/backup-check.mjs', suites: ['backup-check'],
    find: "  if (b.last_ok === false) return { fault: true, why: `last attempt FAILED — ${b.last_detail || 'no reason recorded'}` };",
    replace: '',
  },
  'backup-check-accepts-having-nowhere-to-send-it': {
    file: 'scripts/backup-check.mjs', suites: ['backup-check'],
    find: "  if (!b.to_set) return { fault: true, why: 'no recipient — the backup has nowhere to go' };",
    replace: '',
  },
  'backup-status-never-reaches-the-control-api': {
    file: 'src/platform.js', suites: ['backup-check'],
    find: '      return { ...rest, last_detail: withoutAddresses, to_set: Boolean(to) };',
    replace: '      return undefined;',
  },
  'backup-status-republishes-the-owners-address': {
    file: 'src/platform.js', suites: ['backup-check'],
    find: "      const withoutAddresses = String(rest.last_detail || '').replace(/[^\\s@]+@[^\\s@]+\\.[^\\s@,)]+/g, '(the owner)');",
    replace: '      const withoutAddresses = rest.last_detail;',
  },
  // How often a backup happens, and what happens when one fails. The live
  // shard was retrying the demo salon's failed backup every 60 seconds,
  // forever, because a failure never advanced the schedule marker.
  'failed-backup-retries-every-minute-forever': {
    file: 'src/backup.js', suites: ['backup-and-boot'],
    find: "    setSetting('backup_retry_after', ok ? '' : new Date(Date.now() + RETRY_AFTER_MS).toISOString());",
    replace: '',
  },
  'backup-ignores-its-own-backoff': {
    file: 'src/backup.js', suites: ['backup-and-boot'],
    find: '  if (now < retryAfter) return false;',
    replace: '',
  },
  'an-unusable-backup-frequency-is-stored-anyway': {
    file: 'src/api.js', suites: ['backup-and-boot'],
    find: '      if (!Object.hasOwn(FREQUENCIES, val)) {',
    replace: '      if (false) {',
  },
  'kai-promises-a-frequency-that-does-not-exist': {
    file: 'src/kai-actions.js', suites: ['kai'],
    find: "    const freq = /^(every second month|every two months|bi-?monthly)$/.test(said) ? 'bimonthly'",
    replace: "    const freq = /^(never-matches-anything)$/.test(said) ? 'bimonthly'",
  },
  'never-leaves-the-tick-box-saying-backups-are-on': {
    file: 'src/api.js', suites: ['backup-and-boot'],
    find: "      if (val === 'off') setSetting('backup_email_enabled', '0');",
    replace: '',
  },
  'switching-backups-on-leaves-them-scheduled-for-never': {
    file: 'src/api.js', suites: ['backup-and-boot'],
    find: "      if (on && getSetting('backup_frequency', 'weekly') === 'off' && !Object.hasOwn(body, 'backup_frequency')) {",
    replace: '      if (false) {',
  },
  // A half-set pair is OFF — emailSender() requires both — but it looks
  // configured to anyone reading a dashboard. Reporting it as on is how a
  // salon goes weeks sending nothing while every screen says it is fine.
  'boot-banner-calls-half-set-shared-sending-on': {
    file: 'server.js', suites: ['shared-sender'],
    find: "    if (sharedKey && sharedFrom) console.log(`    Shared sender: on, from ${sharedFrom}`);",
    replace: "    if (sharedKey || sharedFrom) console.log(`    Shared sender: on, from ${sharedFrom}`);",
  },
  // ── The platform's own SMS ───────────────────────────────────────────────
  // Reverting to trusting the envelope is the regression this guards. A
  // ClickSend account with no credit answers SUCCESS and sends nothing, so a
  // signup tells a customer a code is coming to a handset that will never get
  // one. Proven against the live account on 18 September.
  'platform-sms-trusts-the-envelope-again': {
    file: 'platform/notify.js', suites: ['platform-sms'],
    find: '    if (res.ok && data?.response_code === \'SUCCESS\' && queued) return { ok: true, detail: \'sent\' };',
    replace: '    if (res.ok && data?.response_code === \'SUCCESS\') return { ok: true, detail: \'sent\' };',
  },
  // An empty message list is the zero-credit signature. Accepting it is the
  // same bug wearing a different hat.
  'platform-sms-accepts-an-empty-queue': {
    file: 'platform/notify.js', suites: ['platform-sms'],
    find: '      && msgs.every((m) => String(m?.status ?? \'SUCCESS\').toUpperCase() === \'SUCCESS\');',
    replace: '      && true;',
  },
  // Reverting to `|| 'Kairo'` makes an explicitly-empty sender fall back to the
  // alpha tag — an unregistered one, which ClickSend then quietly rewrites. The
  // outcome happens to be right and the intent is lost.
  'empty-sender-falls-back-to-the-unregistered-alpha-tag': {
    file: 'platform/notify.js', suites: ['platform-sms'],
    find: "const CS_FROM = () => (process.env.CLICKSEND_FROM === undefined ? 'Kairo' : String(process.env.CLICKSEND_FROM).trim());",
    replace: "const CS_FROM = () => String(process.env.CLICKSEND_FROM || 'Kairo').trim();",
  },
  // ── Motion ───────────────────────────────────────────────────────────────
  // Somebody tidying the reduced-motion guard will reach for `animation: none`,
  // because it reads as obviously correct. It strands every to-only keyframe at
  // its hidden starting frame — the launch sequence never appears and the app
  // looks broken to the one person who asked for less movement.
  'reduced-motion-removes-animations-instead-of-finishing-them': {
    file: 'public/css/app.css', suites: ['motion'],
    find: '    animation-duration: 0.01ms !important;',
    replace: '    animation: none !important;',
  },
  // An infinite pulse with a 0.01ms duration does not stop; it loops
  // imperceptibly fast and burns a phone battery doing it.
  'reduced-motion-lets-infinite-animations-keep-looping': {
    file: 'public/css/app.css', suites: ['motion'],
    find: '    animation-iteration-count: 1 !important;',
    replace: '    animation-fill-mode: both !important;',
  },
  // ── The whole business model, end to end ────────────────────────────────
  // journey.test.js walks a stranger from the shop front to a paid invoice.
  // These four break one link each, because a six-act story that cannot fail
  // is a very long way of asserting nothing.

  // A client hits Reply on their confirmation — "can I move to 3pm?" — and on
  // the shared sender the From address is Kairo's. Without the reply-to that
  // message reaches US and the salon never learns it was asked. A lost client,
  // silently, which is the worst shape a bug can have.
  'confirmation-reply-goes-to-kairo-not-the-salon': {
    file: 'src/notify.js', suites: ['journey'],
    find: '      ...(replyTo ? { reply_to: replyTo } : {}),',
    replace: '      ...(false ? { reply_to: replyTo } : {}),',
  },
  // The invoice must be the price of the service that was booked. Billing a
  // different number than the one on the menu is the single most damaging
  // thing this software could do quietly.
  'invoice-bills-a-different-price-than-the-menu': {
    file: 'src/api.js', suites: ['journey'],
    find: '    for (const svc of services) lineItem.run(invId, svc.name, svc.price_cents || 0);',
    replace: '    for (const svc of services) lineItem.run(invId, svc.name, 0);',
  },
  // The platform keeps the owner's password hash only long enough to create
  // her salon with it. Holding it afterwards is a credential Kairo has no
  // reason to have and every reason not to.
  'platform-keeps-the-owners-password-after-provisioning': {
    file: 'platform/signup.js', suites: ['journey', 'signup'],
    find: `db.prepare("UPDATE businesses SET pass_hash = '', salt = '', last_error = '', ready_at = datetime('now') WHERE id = ?").run(b.id);`,
    replace: `db.prepare("UPDATE businesses SET last_error = '', ready_at = datetime('now') WHERE id = ?").run(b.id);`,
  },
  // The reviewer's sign-in. Their own launch doc calls a broken demo login the
  // most common avoidable rejection there is, so the check that guards it has
  // to be able to fail.
  'review-check-accepts-a-rejected-password': {
    file: 'scripts/review-login-check.mjs', suites: ['review-login'],
    find: "  } else if (r.status === 401) {",
    replace: "  } else if (false) {",
  },
  // Signing in is not the same as having something to review. A reviewer who
  // lands on a blank calendar with no clients is guideline 4.2, and every other
  // assertion in this script passes in that state.
  'review-check-passes-an-empty-salon': {
    file: 'scripts/review-login-check.mjs', suites: ['review-login'],
    find: "      if (r.json?.has_demo_data) ok(`there is sample data to look at ${dim('calendar, clients, invoices')}`);",
    replace: "      if (true) ok(`there is sample data to look at ${dim('calendar, clients, invoices')}`);",
  },
  // The seller is the party to the contract. A blank is caught by the launch
  // check; two pages naming two DIFFERENT sellers is the failure that looks
  // like nothing at all, so the name lives in platform/seller.js and the pages
  // are read back against it.
  'terms-names-a-different-seller': {
    file: 'platform/public/terms.html', suites: ['signup'],
    find: 'sold by <b>Shamalka Kiridena</b>',
    replace: 'sold by <b>Kairo Pty Ltd</b>',
  },
  // "Kairo Bookings" is a trading name with no ABN behind it, so ASIC has not
  // registered it and it is not an entity that can sell anything. Naming it in
  // a contract names nobody — which is exactly as weak as the blank was.
  'terms-names-an-unregistered-entity': {
    file: 'platform/public/terms.html', suites: ['signup'],
    find: 'sold by <b>Shamalka Kiridena</b>',
    replace: 'sold by <b>Kairo Bookings</b>',
  },
  // The Privacy Policy has to say who holds the data, not just what is held —
  // it is the page Apple's reviewer opens and the page a salon's own client
  // ends up on when they ask where their details went.
  'privacy-stops-saying-who-holds-the-data': {
    file: 'platform/public/privacy.html', suites: ['signup'],
    find: 'Kairo is operated by <b>Shamalka Kiridena</b>, Australia.',
    replace: 'Kairo is operated by our team.',
  },
  // Apple's reviewer opens the Support and Privacy URLs and clicks what is on
  // them, and those two addresses cannot be edited once the app is submitted.
  'a-policy-page-links-somewhere-dead': {
    file: 'platform/public/support.html', suites: ['signup'],
    find: 'see the <a href="/refunds">Refund Policy</a>',
    replace: 'see the <a href="/refund-policy">Refund Policy</a>',
  },
  // The cutover unmute. A salon left muted serves perfectly and sends nothing
  // — no confirmations, no reminders — and no screen says so, so the only
  // thing standing between that and a silent salon is this script actually
  // asking the shard afterwards rather than trusting its own PATCH.
  'unmute-trusts-the-patch-instead-of-asking-again': {
    file: 'scripts/shard-mute.mjs', suites: ['shard-mute'],
    find: 't = await state();\nif (t.muted !== want) {',
    replace: 'if (t.muted !== want) {',
  },
  'unmute-waves-through-a-salon-that-cannot-send-at-all': {
    file: 'scripts/shard-mute.mjs', suites: ['shard-mute'],
    find: "  if (t.email_sending === 'none') {",
    replace: '  if (false) {',
  },
  'unmute-reassures-with-undefined-on-a-shard-that-cannot-answer': {
    file: 'scripts/shard-mute.mjs', suites: ['shard-mute'],
    find: '  if (!t.email_sending) {',
    replace: '  if (false) {',
  },
  'reporting-the-state-quietly-changes-it': {
    file: 'scripts/shard-mute.mjs', suites: ['shard-mute'],
    find: "if (!on && !off) { console.log(''); process.exit(0); }",
    replace: '',
  },
  // Shared sending. The two ways this quietly ruins a salon: moving one that
  // has its own account onto Kairo's, and dropping the reply-to so a client's
  // "can I move to 3pm?" lands in Kairo's inbox instead of theirs.
  'shared-sender-overrides-their-own': {
    file: 'src/db.js', suites: ['shared-sender'],
    find: "  if (own && ownFrom) return { key: own, from: ownFrom, shared: false };",
    replace: '',
  },
  'shared-send-drops-the-reply-to': {
    file: 'src/notify.js', suites: ['shared-sender'],
    find: '      ...(replyTo ? { reply_to: replyTo } : {}),',
    replace: '',
  },
  'shared-send-uses-kairos-name-not-theirs': {
    file: 'src/notify.js', suites: ['shared-sender'],
    find: "      from: fromHeader(fromName, from),",
    replace: '      from,',
  },
  // Give feedback. It must reach Kairo, answerable, from Kairo's own account,
  // and an owner must never be thanked for words that went nowhere.
  'feedback-spends-the-salons-own-email-account': {
    file: 'src/feedback.js', suites: ['feedback'],
    find: 'sender: kairoSender() || emailSender()',
    replace: 'sender: emailSender()',
  },
  'feedback-cannot-be-replied-to': {
    file: 'src/feedback.js', suites: ['feedback'],
    find: "fromName: 'Kairo feedback', replyTo: from,",
    replace: "fromName: 'Kairo feedback', replyTo: '',",
  },
  'feedback-thanks-them-when-it-did-not-send': {
    file: 'src/feedback.js', suites: ['feedback'],
    find: 'return { ok: r.ok, detail: r.detail };',
    replace: 'return { ok: true, detail: r.detail };',
  },
  'feedback-refused-from-a-paused-salon': {
    file: 'server.js', suites: ['feedback'],
    find: '(auth\\/(login|logout)|feedback)$/',
    replace: '(auth\\/(login|logout))$/',
  },
  'feedback-can-empty-the-shared-email-allowance': {
    file: 'src/api.js', suites: ['feedback'],
    find: "if (rateHit('feedback_day', currentTenant().slug || 'single')) {",
    replace: 'if (false) {',
  },
  'checklist-still-blocks-when-sending-works': {
    file: 'src/checklist.js', suites: ['shared-sender'],
    find: '    required: !sendingWorks,',
    replace: '    required: true,',
  },
  // The operator queue is only useful if what lands in it needs a person. A
  // task opened for every salon regardless is noise, and an operator who learns
  // to scroll past noise misses the one that matters.
  'email-task-opens-for-everyone': {
    file: 'platform/signup.js', suites: ['signup'],
    find: "  if (sending === 'none') {",
    replace: '  if (true) {',
  },
  'shard-never-reports-how-it-sends': {
    file: 'src/platform.js', suites: ['control-api'],
    find: '    email_sending: emailSending(),',
    replace: '',
  },
  'control-api-signature-ignored': {
    file: 'src/platform.js', suites: ['control-api'],
    find: "  if (!m) return 'missing or malformed signature';",
    replace: '  if (!m) return null;',
  },
  'self-export-open-to-anyone': {
    file: 'src/platform.js', suites: ['control-api'],
    find: "  const bad = verify(req, pathname, raw);\n  if (bad) { sendJson(res, 401, { error: `Unauthorised: ${bad}` }); return true; }",
    replace: '',
  },
  'import-overwrites-existing': {
    file: 'src/platform.js', suites: ['control-api'],
    find: "    if (getTenant(slug) || fs.existsSync(path.join(TENANTS_DIR, slug))) throw httpError(409, `A salon already uses \"${slug}\" — import never overwrites`);",
    replace: '',
  },
  'import-skips-integrity-check': {
    file: 'src/platform.js', suites: ['control-api'],
    find: "        if (ic?.integrity_check !== 'ok') throw httpError(400, `snapshot failed its integrity check: ${JSON.stringify(ic)}`);",
    replace: '',
  },
  'control-api-replay-window-open': {
    file: 'src/platform.js', suites: ['control-api'],
    find: "  if (!Number.isFinite(t) || Math.abs(Date.now() - t) > MAX_AGE_MS) return 'signature timestamp is outside the accepted window';",
    replace: "  if (!Number.isFinite(t)) return 'no timestamp';",
  },
  'webhook-signature-ignored': {
    file: 'platform/stripe.js', suites: ['signup'],
    find: "  if (!secret) return { ok: false, reason: 'no STRIPE_WEBHOOK_SECRET set' };",
    replace: '  return { ok: true };',
  },
  'screening-never-flags': {
    file: 'platform/signup.js', suites: ['signup'],
    find: '  return flags;\n}',
    replace: '  return [];\n}',
  },
  'owner-credential-kept-after-provisioning': {
    file: 'platform/signup.js', suites: ['signup'],
    find: "  db.prepare(\"UPDATE businesses SET pass_hash = '', salt = '', last_error = '', ready_at = datetime('now') WHERE id = ?\").run(b.id);",
    replace: "  db.prepare(\"UPDATE businesses SET last_error = '', ready_at = datetime('now') WHERE id = ?\").run(b.id);",
  },
  'expired-signup-keeps-its-address': {
    file: 'platform/signup.js', suites: ['signup'],
    find: "  if (db.prepare(\"SELECT id FROM businesses WHERE slug = ? AND state NOT IN ('expired', 'trial_deleted')\").get(slug)) return { ok: false, reason: 'That address is taken.' };",
    replace: "  if (db.prepare('SELECT id FROM businesses WHERE slug = ?').get(slug)) return { ok: false, reason: 'That address is taken.' };",
  },
  'dns-written-but-not-checked': {
    file: 'platform/connect.js', suites: ['connect'],
    find: "      const clash = dns.find((r) => !r.ok);\n      if (clash) throw new Error(`${clash.type} ${clash.name} already exists with a different value — someone must look at it`);\n      await cf.ensureDmarc(zone);",
    replace: '      await cf.ensureDmarc(zone);',
  },
  'second-dmarc-record-allowed': {
    file: 'platform/cloudflare.js', suites: ['connect'],
    find: "  const existing = (await listRecords(zone)).find((r) => r.type === 'TXT' && String(r.name).toLowerCase() === name);\n  if (existing) return { name, action: 'already there — a second record would void DMARC for every salon', ok: true };",
    replace: '',
  },
  'sending-key-not-scoped': {
    file: 'platform/resend.js', suites: ['connect'],
    find: "  call(key, 'POST', '/api-keys', { name, permission: 'sending_access', domain_id: domainId });",
    replace: "  call(key, 'POST', '/api-keys', { name, permission: 'full_access' });",
  },
  'setup-key-left-behind': {
    file: 'platform/connect.js', suites: ['connect'],
    find: "      if (mine) { await resend.deleteKey(setupKey, mine.id); record(businessId, 'email:cleanup', 'setup key deleted from their account'); }",
    replace: '      if (mine) record(businessId, \'email:cleanup\', \'left alone\');',
  },
  'unverified-domain-accepted': {
    file: 'platform/connect.js', suites: ['connect'],
    find: "    if (status !== 'verified') {",
    replace: '    if (false) {',
  },
  'refund-window-not-enforced': {
    file: 'platform/signup.js', suites: ['connect'],
    find: '  if (left <= 0) {',
    replace: '  if (false) {',
  },
  'checklist-never-hides': {
    file: 'src/checklist.js', suites: ['connect'],
    find: '    show: !items.every((i) => i.done),',
    replace: '    show: true,',
  },
  'own-number-code-not-checked': {
    file: 'src/notify.js', suites: ['connect'],
    find: "    if (!r.ok) return { ok: false, detail: `ClickSend: ${r.data?.response_msg || r.data?.error_message || `that code was not accepted`}` };",
    replace: '    if (false) return { ok: false, detail: \'x\' };',
  },
  'pre-update-backup-skipped': {
    file: 'src/db.js', suites: ['backup-and-boot'],
    find: 'if (priorVersion && priorVersion !== VERSION) backupBeforeUpdate(priorVersion);',
    replace: '',
  },

  // ── "Forgot password?" ──────────────────────────────────────────────────
  'reset-link-sent-to-an-unconfirmed-address': {
    // The one rule that makes this safe: several accounts sit under an email
    // the owner does not read, and a link there is a key to the business.
    file: 'src/password-reset.js', suites: ['password-reset'],
    find: "  if (!user.email_verified) return { sent: false, why: 'unconfirmed' };\n",
    replace: '',
  },
  'front-door-resets-an-unconfirmed-address': {
    file: 'src/password-reset.js', suites: ['password-reset'],
    find: "'SELECT id FROM users WHERE lower(email) = ? AND email_verified = 1'",
    replace: "'SELECT id FROM users WHERE lower(email) = ?'",
  },
  'reset-link-works-twice': {
    file: 'src/password-reset.js', suites: ['password-reset'],
    find: "  const row = db.prepare('DELETE FROM password_resets WHERE token_hash = ? RETURNING *').get(sha256(t));\n  if (!row) return null;\n  db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(row.user_id);",
    replace: "  const row = db.prepare('SELECT * FROM password_resets WHERE token_hash = ?').get(sha256(t));\n  if (!row) return null;",
  },
  'reset-link-never-expires': {
    file: 'src/password-reset.js', suites: ['password-reset'],
    find: '  if (!row || row.expires_at <= sqlTime(now)) return null;\n  return db.prepare',
    replace: '  if (!row) return null;\n  return db.prepare',
  },
  'reset-link-stored-in-plain': {
    file: 'src/password-reset.js', suites: ['password-reset'],
    find: '.run(sha256(token), userId, sqlTime(now + RESET_TTL_MS), String(ip).slice(0, 64));',
    replace: '.run(token, userId, sqlTime(now + RESET_TTL_MS), String(ip).slice(0, 64));',
  },
  'one-inbox-can-be-flooded': {
    file: 'src/password-reset.js', suites: ['password-reset'],
    find: '  if (times.length && now - times[times.length - 1] < GAP_MS) { sent.set(key, times); return false; }\n',
    replace: '',
  },
  'reset-leaves-old-sessions-signed-in': {
    file: 'src/api.js', suites: ['password-reset'],
    find: '  const newVersion = (user.token_version || 0) + 1;',
    replace: '  const newVersion = (user.token_version || 0);',
  },
  'forgot-says-whether-it-sent': {
    file: 'src/api.js', suites: ['password-reset'],
    find: '  return { ok: true, message: FORGOT_REPLY };\n}, { auth: false });',
    replace: "  return { ok: true, message: db.prepare('SELECT 1 FROM users WHERE lower(email) = ? AND email_verified = 1').get(email) ? FORGOT_REPLY : 'No confirmed account' };\n}, { auth: false });",
  },
  'reset-leaves-the-front-door-locked': {
    file: 'src/api.js', suites: ['password-reset'],
    find: '  clearFailures(String(user.email).toLowerCase());\n',
    replace: '',
  },
  'email-changed-without-the-password': {
    // Changing the email is as good as changing the password once resets
    // exist: whoever controls the new inbox can reset their way in.
    file: 'src/api.js', suites: ['password-reset'],
    find: "  if (changed && !verifyPassword(String(b.current_password || ''), row.salt, row.pass_hash)) {",
    replace: '  if (false) {',
  },
  'old-inbox-link-outlives-an-email-change': {
    file: 'src/api.js', suites: ['password-reset'],
    find: '    // A reset link already sitting in the OLD inbox must not outlive the move.\n    forgetResets(user.id);\n',
    replace: '',
  },
  'live-salon-can-wipe-itself-to-demo-data': {
    file: 'src/api.js', suites: ['password-reset'],
    find: "  if (MULTI && currentTenant().slug !== 'demo') throw httpError(403, 'Demo reset is only available on the demo workspace — this protects your live data.');\n",
    replace: '',
  },

  // ── slice 6: the app ─────────────────────────────────────────────────────
  'closing-the-account-has-no-button': {
    // The state this was actually in: the route worked, the tests passed, and
    // no owner could reach it. Apple requires the deletion to be IN the app.
    file: 'public/js/pages/account.js', suites: ['app'],
    find: "        const r = await api.post('/api/account/delete', {",
    replace: "        const r = await api.post('/api/account/close-it', {",
  },
  'any-device-token-accepted': {
    file: 'src/api.js', suites: ['app'],
    find: "if (!/^[0-9a-fA-F]{32,200}$/.test(token)) throw httpError(400, 'That is not a device token');",
    replace: '',
  },
  'device-token-case-splits-phones': {
    file: 'src/api.js', suites: ['app'],
    find: 'const row = registerDevice(user.id, token.toLowerCase(), {',
    replace: 'const row = registerDevice(user.id, token, {',
  },
  'apns-signature-der': {
    file: 'src/push.js', suites: ['app'],
    find: "    dsaEncoding: 'ieee-p1363',",
    replace: '',
  },
  'provider-token-minted-every-send': {
    file: 'src/push.js', suites: ['app'],
    find: 'if (cached.token && cached.kid === kid && now - cached.at < TOKEN_TTL_MS) return cached.token;',
    replace: '',
  },
  'dead-device-kept-forever': {
    file: 'src/push.js', suites: ['app'],
    find: '  if (out.status === 410 || DEAD.has(out.reason)) {',
    replace: '  if (false) {',
  },
  'delete-without-the-password': {
    file: 'src/api.js', suites: ['app'],
    find: "  if (!row || !verifyPassword(str(b.password, 200), row.salt, row.pass_hash)) {\n    throw httpError(403, 'That password is not right');\n  }",
    replace: '',
  },
  'delete-leaves-everyone-signed-in': {
    file: 'src/api.js', suites: ['app'],
    find: "  db.prepare('UPDATE users SET token_version = token_version + 1').run();",
    replace: '',
  },
  'workspace-quotes-a-price': {
    file: 'src/db.js', suites: ['app'],
    find: "  plan_price_cents: '0',",
    replace: "  plan_price_cents: '41000',",
  },
  'universal-link-swallows-the-domain': {
    file: 'server.js', suites: ['app'],
    find: "details: [{ appID: appId, paths: ['/book', '/book/*', '/r/*'] }],",
    replace: "details: [{ appID: appId, paths: ['*'] }],",
  },
  // ── Kai ────────────────────────────────────────────────────────────────
  //
  // Kai is the only place in Kairo that changes a setting from a sentence, so
  // the mutations that matter are the ones that make it act when it should not.
  'kai-question-is-a-command': {
    file: 'src/kai-actions.js', suites: ['kai'],
    find: 'if (!asked || (ASKING.test(asked) && !NEGATED_ORDER.test(asked))) {',
    replace: 'if (!asked) {',
  },
  'kai-guesses-between-readings': {
    file: 'src/kai-actions.js', suites: ['kai'],
    find: '  if (plans[0].score - plans[1].score >= 8) return { plan: plans[0], options: [] };',
    replace: '  return { plan: plans[0], options: [] };',
  },
  'kai-undo-restores-nothing': {
    file: 'src/kai-actions.js', suites: ['kai'],
    find: '  for (const step of [...steps].reverse()) {',
    replace: '  for (const step of []) {',
  },
  'kai-undo-restores-everything': {
    // The prior value of only the keys a change WROTE goes back. Restoring a
    // blob of settings would quietly undo whatever somebody else changed in
    // another tab in between.
    file: 'src/kai-actions.js', suites: ['kai'],
    find: '      for (const [k, v] of Object.entries(step.before)) setSetting(k, v);',
    replace: '      for (const [k, v] of Object.entries(step.before)) setSetting(k, v);\n      setSetting(\'business_name\', \'Glow Bar\');',
  },
  'kai-looking-is-trading': {
    // "Open my calendar on Saturday" must not start opening the salon on
    // Saturdays. One word apart from "open on Saturday", opposite meanings.
    file: 'src/kai-actions.js', suites: ['kai'],
    find: '    if (VIEWING.test(ctx.raw)) return [];',
    replace: '    if (false) return [];',
  },
  'kai-navigates-away-from-an-answer': {
    file: 'src/kai-nav.js', suites: ['kai'],
    find: '  const bare = said.size > 0 && [...said].every((w) => vocab.has(w)) && !asking;',
    replace: '  const bare = true;',
  },
  'kai-drops-the-day': {
    file: 'src/kai-nav.js', suites: ['kai'],
    find: '  const href = best.dated && date ? `${best.href}?date=${date}` : best.href;',
    replace: '  const href = best.href;',
  },
  'kai-settings-cards-unreachable': {
    file: 'src/kai-nav.js', suites: ['kai'],
    find: '      href: `#/settings?open=${s.id}`,',
    replace: "      href: '#/settings',",
  },
  'kai-books-without-being-asked': {
    // The line the whole assistant is built to stay on the safe side of: a
    // booking texts a real person and there is no undo for that.
    file: 'src/kai-booking.js', suites: ['kai'],
    find: '  return people.slice(0, 3).map(build);',
    replace: '  return [build(people[0])];',
  },
  'kai-booking-eats-a-setting': {
    file: 'src/kai-booking.js', suites: ['kai'],
    find: '  if (!raw || !BOOKS.test(raw) || NOT_A_BOOKING.test(raw)) return [];',
    replace: '  if (!raw || !BOOKS.test(raw)) return [];',
  },
  'kai-booking-loses-the-client': {
    // Deleting the line outright leaves a dangling `else` and the suite fails
    // to parse, which is a mutation the tests "catch" without testing
    // anything. This one has to be valid code that behaves wrongly.
    file: 'src/kai-booking.js', suites: ['kai'],
    find: "    if (client) params.set('client', String(client.id));",
    replace: '    if (false) params.set(\'client\', String(client.id));',
  },
  'kai-booking-hides-the-clash': {
    file: 'src/kai-booking.js', suites: ['kai'],
    find: '    warnings: warnFor(client),',
    replace: '    warnings: [],',
  },
  'kai-booking-checks-the-whole-shop': {
    // A clash has to be about one stylist's diary. Across the whole salon it
    // fires on almost every booking and names somebody else's client, which
    // reads as though THEY are the person being booked.
    file: 'src/kai-booking.js', suites: ['kai'],
    find: "        WHERE a.date = ? AND a.staff_id = ? AND a.status NOT IN ('cancelled', 'no_show')`",
    replace: "        WHERE a.date = ? AND (a.staff_id = ? OR 1) AND a.status NOT IN ('cancelled', 'no_show')`",
  },
  'kai-booking-picks-a-different-stylist-than-the-form': {
    // The form selects the first of the team when nobody is named. Kai has to
    // check that same diary, or it warns about a column nobody is looking at.
    file: 'src/kai-booking.js', suites: ['kai'],
    find: '  const who = staff[0] || team[0] || null;',
    replace: '  const who = staff[0] || team[team.length - 1] || null;',
  },
  'growth-plan-stops-checking-itself': {
    // The plan's whole claim: a step is done because the setting is on, not
    // because somebody ticked a box to feel productive.
    file: 'src/growth-plan.js', suites: ['growth'],
    find: '      isDone = auto ? !!s.done() : !!ticks[s.id];',
    replace: '      isDone = !!ticks[s.id];',
  },
  'growth-ideas-drop-their-reason': {
    // "Post a before-and-after" is advice. "Braids earned you $2,000, more
    // than anything else" is a reason, and an owner acts on the second.
    file: 'src/growth-content.js', suites: ['growth'],
    find: '  return [...out, ...evergreen].sort((a, b) => b.score - a.score);',
    replace: "  return [...out, ...evergreen].map((i) => ({ ...i, reason: '' })).sort((a, b) => b.score - a.score);",
  },
  'kai-growth-read-after-navigation': {
    // "How do I get more clients" answered by opening the Clients list, which
    // is the one response nobody asking that question wants.
    file: 'src/api.js', suites: ['growth'],
    find: '    const path = kaiGrowth(q);',
    replace: '    const path = kaiNav(q, { today: bizToday() }) ? null : kaiGrowth(q);',
  },
  'kai-voice-eats-a-date': {
    // A hyphen is not an en dash. With one in the range rule, a patch-test
    // record reads out as "2026 to 08 to 29".
    file: 'src/kai-voice.js', suites: ['growth'],
    find: "    .replace(/(\\d(?::\\d\\d)?\\s*(?:am|pm)?)\\s*[–—]\\s*(\\d)/gi, '$1 to $2')",
    replace: "    .replace(/(\\d(?::\\d\\d)?\\s*(?:am|pm)?)\\s*[–—-]\\s*(\\d)/gi, '$1 to $2')",
  },
  'demo-removal-ignores-the-flag': {
    // Scoped to the flag, never "delete everything and hope they had not
    // started". An owner who added real clients while looking around keeps them.
    file: 'src/db.js', suites: ['demo-data'],
    find: 'export function clearDemoData() {\n  db.exec(`',
    replace: 'export function clearDemoData() {\n  if (true) { clearBusinessData(); return; }\n  db.exec(`',
  },
  'demo-rows-go-unflagged': {
    // An unflagged seed row is invisible to the label AND to the delete.
    file: 'src/db.js', suites: ['demo-data'],
    find: "  for (const t of ['clients', 'appointments', 'services', 'staff', 'products']) {\n    db.prepare(`UPDATE ${t} SET is_demo = 1`).run();",
    replace: "  for (const t of ['appointments', 'services', 'staff', 'products']) {\n    db.prepare(`UPDATE ${t} SET is_demo = 1`).run();",
  },
  'demo-clients-become-messageable': {
    // A salon that switches an automation on before clearing the demo would
    // spend its first send on people who do not exist.
    file: 'src/automations.js', suites: ['demo-data'],
    find: "WHERE marketing_opt_out = 1 OR is_demo = 1",
    replace: "WHERE marketing_opt_out = 1",
  },
  'payment-charges-only-one-service': {
    // A haircut and a beard trim is ONE payment for the combined total. This
    // mutation charges for the haircut and lets the customer walk on the rest.
    file: 'src/api.js', suites: ['payments'],
    find: '      const items = svc.services.map((x) => ({ name: x.name, cents: x.price_cents }));',
    replace: '      const items = svc.services.slice(0, 1).map((x) => ({ name: x.name, cents: x.price_cents }));',
  },
  'payment-ignores-pay-in-person': {
    // Choosing to pay at the counter must not open a checkout.
    file: 'src/payments.js', suites: ['payments'],
    find: "  if (mode === 'choice') return payChoice === 'now';",
    replace: "  if (mode === 'choice') return true;",
  },
  'payment-offers-a-card-it-cannot-take': {
    // A booking page that offers a card the business has not connected.
    file: 'src/payments.js', suites: ['payments'],
    find: "  if (mode !== 'none' && !paymentsConfigured()) return 'none';",
    replace: "  if (false) return 'none';",
  },
  'payment-trusts-the-return-url': {
    // "?paid=success" is a claim by whoever typed it.
    file: 'src/api.js', suites: ['payments'],
    find: "    const check = await verifyPayPayment(ref, appt.pay_provider || '');\n    paid = check.paid;",
    replace: "    const check = await verifyPayPayment(ref, appt.pay_provider || '');\n    paid = true;",
  },
  'setup-ignores-keep-the-samples': {
    // The welcome screen asks. Overriding the answer is not an option, it is a
    // question with the reply thrown away.
    file: 'src/api.js', suites: ['demo-data'],
    find: '  if (!b.keep_samples) clearDemoData();',
    replace: '  clearDemoData();',
  },
  'setup-default-flips-to-keeping': {
    // Clearing is the safe default: a real business must never end up running
    // on somebody else's fake salon by saying nothing.
    file: 'src/api.js', suites: ['demo-data'],
    find: '  if (!b.keep_samples) clearDemoData();',
    replace: '  if (b.keep_samples === false) clearDemoData();',
  },
  'guarantee-is-invented-locally': {
    // A countdown drawn by a screen that knows nothing about any payment is a
    // promise about somebody's money.
    file: 'src/api.js', suites: ['connect'],
    find: "    return { available: false, reason: 'not_platform' };",
    replace: "    return { available: true, days_left: 14, refunded: false, window_days: 14 };",
  },
  'logout-everywhere-only-signs-out-here': {
    // The whole point is the OTHER device — the phone in the taxi. Without the
    // token_version bump it is an ordinary sign-out wearing a bigger label.
    file: 'src/api.js', suites: ['connect'],
    find: "  db.prepare('UPDATE users SET token_version = token_version + 1 WHERE id = ?').run(user.id);",
    replace: '  // (bump removed)',
  },
  'refund-reports-success-it-did-not-get': {
    // An owner told "refunded" who was not finds out from their bank statement.
    file: 'src/api.js', suites: ['connect'],
    find: "    throw httpError(r.status === 404 ? 404 : 502, out?.error || 'The refund could not be completed. Nothing has changed.');",
    replace: '    return { refunded: true };',
  },
  'page-hours-lose-the-per-day-override': {
    // The page would show the salon's default hours on a day it opens late,
    // which sends somebody to a locked door.
    file: 'src/api.js', suites: ['booking-page'],
    find: '      open_min: closed ? null : (rule?.open_min ?? baseOpen),',
    replace: '      open_min: closed ? null : baseOpen,',
  },
  'page-section-turns-itself-on-empty': {
    // An empty Location tab reads as a broken page.
    file: 'src/api.js', suites: ['booking-page'],
    find: "    location: on('page_show_location', hasAddress ? '1' : '0'),",
    replace: "    location: on('page_show_location', '1'),",
  },
  'contact-tab-opens-on-nothing': {
    // Every salon on the shared sender has a sending domain, so counting it as
    // a way to be contacted gives every phone-less business a Contact tab
    // pointing at an empty box. This is what was live on Horahaircutz.
    file: 'src/api.js', suites: ['booking-page'],
    find: "    contact: Boolean(getSetting('business_phone', '')),",
    replace: "    contact: Boolean(getSetting('business_phone', '') || getSetting('business_email', '') || getSetting('notif_from_email', '')),",
  },
  'page-reads-a-field-nobody-sends': {
    // The original defect, restored: a Contact line reading b.business_email,
    // which /api/public/info does not send and never did. A missing key is
    // `undefined` rather than an error, so it fails in silence.
    file: 'public/js/book.js', suites: ['booking-page'],
    find: '          <a class="bk-line" href="tel:${esc(tel)}">${icon(\'phone\', 16)}',
    replace: '          ${b.business_email ? `<a class="bk-line" href="mailto:${esc(b.business_email)}">${icon(\'mail\', 16)}<span>${esc(b.business_email)}</span></a>` : \'\'}\n          <a class="bk-line" href="tel:${esc(tel)}">${icon(\'phone\', 16)}',
  },
  'page-draws-its-own-idea-of-whats-live': {
    // Three places each with an opinion of the same question, which is how the
    // Settings tick and the page it describes came apart.
    file: 'public/js/book.js', suites: ['booking-page'],
    find: '  const live = new Set(p.live || []);',
    replace: "  const live = new Set(['about', 'contact', 'location', 'reviews'].filter((id) => p[id]));",
  },
  'reviews-publish-themselves': {
    // An upgrade that lands overnight and puts a salon's rating on its booking
    // page by morning, without anybody choosing that.
    file: 'src/api.js', suites: ['booking-page'],
    find: "    reviews: on('page_show_reviews', '0'),",
    replace: "    reviews: on('page_show_reviews', '1'),",
  },
  'unpublished-rating-still-in-the-json': {
    // "Off" meaning only "not drawn": the rating the owner chose not to publish
    // sits in the page's own JSON for anyone who opens the network tab.
    file: 'src/api.js', suites: ['booking-page'],
    find: '    reviews: sections.reviews\n      ? publicReviewSummary()\n      : { count: 0, average: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } },',
    replace: '    reviews: publicReviewSummary(),',
  },
  'settings-boxes-read-the-stored-keys': {
    // The state this was in: every box drawn unticked over a page that was
    // showing five sections, and a save that then switched them all off.
    file: 'public/js/pages/settings.js', suites: ['booking-page'],
    find: "  const live = await livePageSections(s);",
    replace: "  const live = { about: s.page_show_about === '1', contact: s.page_show_contact === '1', location: s.page_show_location === '1', map: s.page_show_map === '1', hours: s.page_show_hours === '1', reviews: s.page_show_reviews === '1' };",
  },
  'stars-lose-their-fill-colour': {
    // The real bug, put back: a loose `span` rule under .bk-rev-score wins the
    // specificity fight against .bk-stars-on, and a 4.6 renders as five
    // identical grey stars while every number behind it stays correct.
    file: 'public/css/app.css', suites: ['booking-page'],
    find: '.bk-rev-n { display: block; font-size: 12.5px; color: var(--text-2); margin-top: 6px; }',
    replace: '.bk-rev-score span { display: block; font-size: 12.5px; color: var(--text-2); margin-top: 6px; }',
  },
  'rating-drops-the-bad-reviews': {
    // An average computed from the reviews a business liked is not an average.
    file: 'src/api.js', suites: ['booking-page'],
    find: "      'SELECT rating, COUNT(*) AS n FROM reviews GROUP BY rating'",
    replace: "      'SELECT rating, COUNT(*) AS n FROM reviews WHERE rating >= 4 GROUP BY rating'",
  },
  'kai-voice-edits-the-receipt': {
    // The personality is a prefix and nothing else: `warm` must always end
    // with `said`, character for character.
    file: 'src/kai-voice.js', suites: ['kai'],
    find: '  return opener ? `${opener} ${fact}` : fact;',
    replace: '  return opener ? `${opener} ${fact.toLowerCase()}` : fact;',
  },
  // ── Signup: the email code alone ──────────────────────────────────────────
  'checkout-without-email-code': {
    // No code, no payment page: a stranger must not reach Stripe on somebody
    // else's address.
    file: 'platform/signup.js', suites: ['signup'],
    // Quoted with the line after it: startTrial has the same check.
    find: "  if (!owner.email_verified) throw err(400, 'Confirm your email first');\n  if (['paid',",
    replace: "  if (['paid',",
  },
  'last-payment-charged-short': {
    // Ending a day early makes Stripe bill the last period by the day.
    file: 'platform/stripe.js', suites: ['trial', 'signup'],
    find: 'addMonthsUnix(anchor, payments));',
    replace: 'addMonthsUnix(anchor, payments)) - 86400;',
  },
  'signup-texts-a-code-again': {
    file: 'platform/signup.js', suites: ['signup'],
    find: "  record(businessId, 'code:email', e.ok ? 'sent' : e.detail);\n  return { email: e };",
    replace: "  record(businessId, 'code:email', e.ok ? 'sent' : e.detail);\n  newCode(ownerId, 'phone');\n  return { email: e };",
  },
  // ── The owner's phone ──────────────────────────────────────────────────────
  'a-move-reads-as-a-cancellation': {
    // "Ava cancelled" then "New booking" for one move: two alerts, one of them wrong.
    file: 'src/api.js', suites: ['owner-phone'],
    find: "reason: 'Moved to a new time', notifyClient: false, ownerAlert: false });",
    replace: "reason: 'Moved to a new time', notifyClient: false });",
  },
  'client-cancellation-never-reaches-the-phone': {
    file: 'src/api.js', suites: ['owner-phone'],
    find: "    if (ownerAlert && by === 'client') notifyOwnerOfCancellation(id).catch(() => {});",
    replace: '',
  },
  'client-cancellation-emailed-as-well': {
    // The phone got it; an email on top is the duplicate the app replaces.
    file: 'src/api.js', suites: ['owner-phone'],
    find: "notifyOwner: ownerAlert && by !== 'client' });",
    replace: 'notifyOwner: true });',
  },
  'payment-never-reaches-the-phone': {
    file: 'src/api.js', suites: ['payments'],
    find: "  if (!a || !(cents > 0)) return { sent: 0, skipped: 'nothing paid' };",
    replace: "  return { sent: 0, skipped: 'nothing paid' };",
  },
  'review-never-reaches-the-phone': {
    file: 'src/api.js', suites: ['owner-phone'],
    find: '  pushReview(Number(review.lastInsertRowid)).catch(() => {});',
    replace: '',
  },
  'texts-stop-in-silence': {
    file: 'src/notify.js', suites: ['owner-phone'],
    find: "  if (status === 'failed' && msg.channel === 'sms') textsStopped(result.detail).catch(() => {});",
    replace: '',
  },
  'texts-stopped-every-time': {
    file: 'src/notify.js', suites: ['owner-phone'],
    find: "  if (Date.now() - last < TEXTS_STOPPED_EVERY_MS) return { sent: 0, skipped: 'already told today' };",
    replace: '',
  },
  'another-apps-token-kept-forever': {
    file: 'src/push.js', suites: ['owner-phone'],
    find: "const DEAD = new Set(['BadDeviceToken', 'Unregistered', 'DeviceTokenNotForTopic']);",
    replace: "const DEAD = new Set(['BadDeviceToken', 'Unregistered']);",
  },
  'a-refusal-never-clears': {
    file: 'src/push.js', suites: ['owner-phone'],
    find: "SET last_push_at = datetime('now'), last_error = '', last_error_at = '' WHERE id = ?",
    replace: "SET last_push_at = datetime('now') WHERE id = ?",
  },
  'test-button-hides-apples-answer': {
    file: 'src/api.js', suites: ['owner-phone'],
    find: '      : explainRefusal(out.results.find((r) => !r.ok)));',
    replace: "      : 'Apple did not accept it');",
  },
  'phone-list-leaks-the-token': {
    file: 'src/api.js', suites: ['owner-phone'],
    find: '  devices: describeDevices(user.id).map((d) => ({\n    id: d.id,',
    replace: '  devices: devicesFor(user.id).map((d) => ({\n    token: d.token, id: d.id,',
  },
  // ── Refund and delete ─────────────────────────────────────────────────────
  'refund-without-are-you-sure': {
    // One tap must never refund and delete a business.
    file: 'src/api.js', suites: ['refund-delete'],
    find: "  if (b.confirm !== 'refund-and-delete') {",
    replace: '  if (false) {',
  },
  'refund-without-the-emailed-code': {
    // A ticked box is not proof. Whoever is at the screen must read the owner's email.
    file: 'src/api.js', suites: ['refund-delete'],
    find: '  const code = takeRefundCode(user.id, b.code);\n  if (!code.ok) {',
    replace: '  const code = takeRefundCode(user.id, b.code);\n  if (false) {',
  },
  'refund-code-endless-guesses': {
    file: 'src/refund-code.js', suites: ['refund-delete'],
    find: '    const left = row.tries_left - 1;',
    replace: '    const left = row.tries_left;',
  },
  'refund-code-never-expires': {
    file: 'src/refund-code.js', suites: ['refund-delete'],
    find: "  if (row.expires_at <= now) return { ok: false, why: 'expired' };",
    replace: '',
  },
  'refund-code-stored-plain': {
    // A plain hash of six digits is a million-row lookup away from the code.
    file: 'src/refund-code.js', suites: ['refund-delete'],
    find: "const hash = (userId, code) => crypto\n  .createHmac('sha256', String(getSetting('session_secret', '') || 'kairo'))\n  .update(`refund:${userId}:${code}`).digest('hex');",
    replace: "const hash = (userId, code) => crypto.createHash('sha256').update(String(code)).digest('hex');",
  },
  'refund-code-resent-without-limit': {
    // Pressing "send" a hundred times must not put a hundred emails in an inbox.
    file: 'src/api.js', suites: ['refund-delete'],
    find: '  const wait = refundCodeWait(owner.id);\n  if (wait) {',
    replace: '  const wait = refundCodeWait(owner.id);\n  if (false) {',
  },
  'refund-code-spent-on-a-failed-refund': {
    // The billing service said no; the owner's code must not go with it.
    file: 'src/api.js', suites: ['connect'],
    find: "  if (!r.ok) {\n    putBackRefundCode(code.taken);",
    replace: '  if (!r.ok) {',
  },
  'refund-deletes-data-it-never-sent': {
    // The copy could not be emailed; deleting anyway leaves the owner with nothing.
    file: 'platform/signup.js', suites: ['connect'],
    find: '  if (hadSalon && off && copy.ok) {',
    replace: '  if (hadSalon && off) {',
  },
  'purge-reaches-a-live-salon': {
    file: 'src/tenant.js', suites: ['refund-delete'],
    find: "  if (config.deleted !== true) return { purged: false, refused: 'still on' };",
    replace: '',
  },
  'purge-ignores-the-grace-period': {
    file: 'src/tenant.js', suites: ['refund-delete'],
    find: '  if (!Number.isFinite(off) || Date.now() - off < graceDays * 86400000) {',
    replace: '  if (false) {',
  },
  'parting-copy-runs-formulas': {
    // Names typed by the public on the booking page, opened in Excel.
    file: 'src/parting-copy.js', suites: ['refund-delete'],
    find: "const cell = (v) => (typeof v === 'string' && /^([=+@\\t\\r]|-\\D)/.test(v) ? `'${v}` : v);",
    replace: 'const cell = (v) => v;',
  },
  'owed-copy-unreachable-after-switch-off': {
    // The refund has switched the salon off; the copy it could not email is
    // still owed, so the operator's "Send their data" must still reach it.
    file: 'src/platform.js', suites: ['refund-delete'],
    find: "    const t = getTenant(slug, { includeDeleted: true });\n    if (!t) throw httpError(404, 'No such salon');",
    replace: "    const t = getTenant(slug);\n    if (!t) throw httpError(404, 'No such salon');",
  },
  'parting-copy-not-attached': {
    file: 'src/parting-copy.js', suites: ['refund-delete'],
    find: "  const r = await sendEmail(to, `Your ${biz} data from Kairo`, text, '', { attachments });",
    replace: "  const r = await sendEmail(to, `Your ${biz} data from Kairo`, text, '');",
  },
  // ── The videos, the tour and the look ─────────────────────────────────────
  // An iPhone plays nothing without byte ranges; the tour must reach every page;
  // emoji must not creep back into what owners and clients read.
  'video-no-ranges': {
    file: 'server.js', suites: ['videos'],
    find: "  if (req && ['.mp4', '.webm'].includes(path.extname(filePath).toLowerCase())) { serveVideo(req, res, filePath); return; }",
    replace: '',
  },
  'tour-skips-products': {
    file: 'public/js/tour.js', suites: ['videos'],
    find: "  { sel: nav('products'),",
    replace: "  { sel: '#no-such-thing',",
  },
  'emoji-in-the-wizard': {
    file: 'public/js/wizard.js', suites: ['videos'],
    find: "<span aria-hidden=\"true\">${icon('bulb', 15)}</span>",
    replace: "<span aria-hidden=\"true\">\u{1F4A1}</span>",
  },
  // ── Paying: the checkout's branding and the receipts ──────────────────────
  'checkout-unbranded': {
    file: 'src/stripe.js', suites: ['stripe-branding'],
    find: "    return await stripeRequest('/checkout/sessions', { ...params, ...checkoutBranding() }, idempotencyKey, BRANDING_VERSION);",
    replace: "    return await stripeRequest('/checkout/sessions', params, idempotencyKey, BRANDING_VERSION);",
  },
  'branding-failure-loses-checkout': {
    file: 'src/stripe.js', suites: ['stripe-branding'],
    find: '    if (err.status !== 400) throw err;\n    console.warn(`Stripe would not take the checkout branding',
    replace: '    throw err;\n    console.warn(`Stripe would not take the checkout branding',
  },
  'receipt-not-itemised': {
    file: 'src/notify.js', suites: ['stripe-branding'],
    find: '    const receipt = extra.invoiceId ? invoiceReceipt(extra.invoiceId, extra.amountCents, extra.method) : null;',
    replace: '    const receipt = null;',
  },
  'kairo-receipt-never-sent': {
    file: 'platform/signup.js', suites: ['journey'],
    find: '  const receipt = sendReceipt(b.id, paymentIntent, amountTotal || b.price_cents);',
    replace: '  const receipt = Promise.resolve();',
  },
  'kai-cannot-hear': {
    file: 'server.js', suites: ['boot'],
    find: "  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=(), payment=()');",
    replace: "  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');",
  },
  // ── GST inside the price ──────────────────────────────────────────────────
  // A client quoted $150 pays $150. Each of these would bill them $165 again,
  // or quietly reprice an invoice that was already paid.
  'gst-added-on-top': {
    file: 'src/invoice-math.js', suites: ['billing'],
    find: '    inv.total_cents = taxable;\n',
    replace: '    inv.total_cents = taxable + inv.tax_cents;\n',
  },
  'new-invoices-add-gst': {
    file: 'src/api.js', suites: ['billing'],
    find: "const pricesIncludeTax = () => (getSetting('prices_include_tax', '1') === '0' ? 0 : 1);",
    replace: 'const pricesIncludeTax = () => 0;',
  },
  'old-invoices-repriced': {
    file: 'src/invoice-math.js', suites: ['billing'],
    find: '  if (inv.tax_inclusive) {',
    replace: '  if (true) {',
  },
  'gst-cannot-be-added': {
    file: 'src/api.js', suites: ['billing'],
    find: "const pricesIncludeTax = () => (getSetting('prices_include_tax', '1') === '0' ? 0 : 1);",
    replace: 'const pricesIncludeTax = () => 1;',
  },
  'counter-sale-adds-gst': {
    file: 'src/api.js', suites: ['billing'],
    find: 'tax_rate: taxRate, tax_inclusive: inclusive, paid_cents: 0 }).total_cents);',
    replace: 'tax_rate: taxRate, tax_inclusive: 0, paid_cents: 0 }).total_cents);',
  },
  'owing-adds-gst': {
    file: 'src/api.js', suites: ['billing'],
    find: '* (CASE WHEN i.tax_inclusive = 1 THEN 1 ELSE 1 + i.tax_rate / 100 END)) AS INTEGER)',
    replace: '* (1 + i.tax_rate / 100)) AS INTEGER)',
  },
  // ── The narrated videos ───────────────────────────────────────────────────
  'pressed-video-without-captions': {
    file: 'public/js/video.js', suites: ['videos'],
    find: '${sources(v.src)}${captions(v.src, { on: true })}</video>',
    replace: '${sources(v.src)}</video>',
  },
  'stale-video-address': {
    file: 'public/js/video.js', suites: ['videos'],
    find: "export const REV = 'ebcc1885';",
    replace: "export const REV = '3a1f09c2';",
  },
  'welcome-video-autoplays-loud': {
    file: 'public/js/wizard.js', suites: ['videos'],
    find: '<video poster="${VIDEOS.welcome.poster}" muted playsinline preload="metadata"',
    replace: '<video poster="${VIDEOS.welcome.poster}" playsinline preload="metadata"',
  },
  'receipt-hides-included-gst': {
    file: 'src/notify.js', suites: ['billing', 'stripe-branding'],
    find: "      ...(t.tax_cents ? [[`Includes ${taxLabel(t.tax_rate)}`, money(t.tax_cents)]] : []),\n",
    replace: '',
  },
  // ── Editing a booking on the calendar ─────────────────────────────────────
  'added-service-asks-double-booking': {
    file: 'src/api.js', suites: ['appointment-edit'],
    find: '  if (conflict && !a.b.force && !sameSlot) {',
    replace: '  if (conflict && !a.b.force) {',
  },
  'added-service-left-off-the-bill': {
    file: 'src/api.js', suites: ['appointment-edit'],
    find: '    else add.run(inv.id, svc.name, svc.price_cents || 0);',
    replace: '    else {}',
  },
  'send-reminder-sends-nothing': {
    file: 'src/notify.js', suites: ['appointment-edit'],
    find: "    ins.run(a.id, a.client_id, channel, 'reminder', to, copy.subject, copy.body, channel === 'email' ? copy.html : '', now);\n    sent++;",
    replace: '    sent++;',
  },
  // ── Google Calendar, both ways (src/gcal.js) ─────────────────────────────
  'gcal-busy-not-stored': {
    file: 'src/gcal.js', suites: ['gcal'],
    find: '    for (const b of blocks) ins.run(staffId, b.date, b.start, b.end, BUSY_REASON);',
    replace: '    void ins;',
  },
  'gcal-free-events-block': {
    file: 'src/gcal.js', suites: ['gcal'],
    find: "    if (val(ev, 'TRANSP').toUpperCase() === 'TRANSPARENT') continue; // marked \"Free\"",
    replace: '',
  },
  'gcal-fetches-any-host': {
    file: 'src/gcal.js', suites: ['gcal'],
    find: '  if (!ALLOWED_HOST(host)) return bad;',
    replace: '',
  },
  'gcal-feed-ignores-switch': {
    file: 'src/gcal.js', suites: ['gcal'],
    find: '     WHERE sc.feed_on = 1 AND sc.feed_token = ?`',
    replace: '     WHERE sc.feed_token = ?`',
  },
  'gcal-imported-blocks-editable': {
    file: 'src/api.js', suites: ['gcal'],
    find: "  if (b?.source === 'gcal') {",
    replace: '  if (false) {',
  },
  // ── Performance (src/stats.js) ───────────────────────────────────────────
  'stats-rebooked-any-time': {
    file: 'src/stats.js', suites: ['stats'],
    find: "x.date > v.date && x.booked_on <= v.date)) rebooked++;",
    replace: 'x.date > v.date)) rebooked++;',
  },
  'stats-blocks-ignored': {
    file: 'src/stats.js', suites: ['stats'],
    find: '          if (e > start) { open -= e - start; cur = e; }',
    replace: '          void start;',
  },
  'stats-open-to-staff': {
    file: 'src/api.js', suites: ['stats'],
    find: "route('GET', '/api/stats', async ({ query, user }) => {\n  ownerOnly(user);",
    replace: "route('GET', '/api/stats', async ({ query, user }) => {\n  void user;",
  },
  // ── The free trial (src/trial.js, platform/signup.js) ────────────────────
  'trial-locks-nothing': {
    file: 'src/trial.js', suites: ['trial'],
    find: '  if (!isTrial()) return;\n  const lock = LOCKS[feature]',
    replace: '  if (true) return;\n  const lock = LOCKS[feature]',
  },
  'trial-owner-sets-plan': {
    file: 'src/api.js', suites: ['trial'],
    find: "  for (const k of ['plan_status', 'trial_ends_at', 'trial_deletes_at']) {\n    if (k in body) throw httpError(400, `Unexpected field: ${k}`);\n  }",
    replace: '',
  },
  'trial-purges-paid-salon': {
    file: 'src/platform.js', suites: ['trial'],
    find: "      if (t && withTenant(t, () => getSetting('plan_status', '')) !== 'trial') {",
    replace: '      if (false) {',
  },
  'trial-pauses-paid': {
    file: 'platform/signup.js', suites: ['trial'],
    find: `    for (const b of db.prepare("SELECT * FROM businesses WHERE state = 'trial_ended' AND paid_at = ''").all()) {`,
    replace: `    for (const b of db.prepare("SELECT * FROM businesses WHERE state IN ('trial_ended', 'ready') AND trial_deletes_at != ''").all()) {`,
  },
  'trial-second-per-email': {
    file: 'platform/signup.js', suites: ['trial'],
    find: `  if (ownerId && db.prepare("SELECT 1 FROM businesses WHERE owner_id = ? AND trial_ends_at != ''").get(ownerId)) {`,
    replace: '  if (false) {',
  },
  'stats-report-to-anyone': {
    file: 'src/platform.js', suites: ['stats'],
    find: "      if (asked && !allowed.has(asked)) throw httpError(400,",
    replace: "      if (false) throw httpError(400,",
  },
  // ── Kai's week, the marketing assistant (src/marketing.js) ───────────────
  'kai-discount-ignores-cap': {
    file: 'src/marketing.js', suites: ['marketing'],
    find: '  const percent = Math.min(10, cap);',
    replace: '  const percent = 10;',
  },
  'kai-winback-messages-opted-out': {
    file: 'src/campaigns.js', suites: ['marketing'],
    find: '  for (const c0 of candidates) {\n    if (off.has(c0.id)) continue;',
    replace: '  for (const c0 of candidates) {',
  },
  'kai-perk-forgotten-at-booking': {
    file: 'src/api.js', suites: ['marketing'],
    find: '  const perk = perkFor(credited);',
    replace: "  const perk = '';",
  },
  'kai-rewrite-invents-numbers': {
    file: 'src/kai-agent.js', suites: ['marketing'],
    find: '  if (added.length) {',
    replace: '  if (false) {',
  },
  'kai-allowance-never-runs-out': {
    file: 'src/kai-agent.js', suites: ['marketing'],
    find: '  if (a.left <= 0) {',
    replace: '  if (false) {',
  },
  'kai-week-shown-to-staff': {
    file: 'src/api.js', suites: ['marketing'],
    find: "route('GET', '/api/marketing/week', async ({ user }) => {\n  ownerOnly(user);",
    replace: "route('GET', '/api/marketing/week', async ({ user }) => {",
  },
};

const only = process.argv.slice(2);
const all = only.length ? only : Object.keys(MUTATIONS);
for (const n of all) if (!MUTATIONS[n]) { console.error(`unknown mutation: ${n}`); process.exit(2); }
// FALSIFY_SHARD=2/4 runs every fourth mutation starting at the second, so CI
// can split the work across parallel jobs. Each shard still checks that every
// mutation matches the code (below), so a stale one fails all of them.
const shard = /^(\d+)\/(\d+)$/.exec(process.env.FALSIFY_SHARD || '');
const names = shard ? all.filter((_, i) => i % Number(shard[2]) === Number(shard[1]) - 1) : all;
if (shard && !(Number(shard[1]) >= 1 && Number(shard[1]) <= Number(shard[2]))) { console.error(`bad FALSIFY_SHARD: ${process.env.FALSIFY_SHARD}`); process.exit(2); }

const SKIP = new Set(['.git', 'data', 'node_modules', 'docs', 'scratchpad', 'audit']);
function copyRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kairo-falsify-'));
  fs.cpSync(ROOT, dir, { recursive: true, filter: (src) => !SKIP.has(path.basename(src)) || src === ROOT });
  return dir;
}

/**
 * Check every mutation still matches the code, BEFORE running any of them.
 *
 * A `find` string goes stale the moment somebody edits the line it quotes, and
 * until this existed that threw from inside the loop — killing the run at
 * whatever position the stale entry happened to sit in, so every mutation after
 * it silently never ran. The job went red, which looks like a caught bug and is
 * actually a coverage hole: on 16 September one stale entry at position 92 of
 * 121 meant a third of the gate had not run, and the red cross said nothing
 * about that.
 *
 * So: all of them are checked up front, ALL the stale ones are named at once
 * rather than one per run, and nothing is executed until they are fixed.
 */
const stale = [];
for (const name of all) {
  const m = MUTATIONS[name];
  const src = fs.readFileSync(path.join(ROOT, m.file), 'utf8');
  const count = src.split(m.find).length - 1;
  if (count !== 1) stale.push(`  ${name}: found ${count} matches in ${m.file}`);
}
if (stale.length) {
  console.error(`\n${stale.length} mutation${stale.length === 1 ? ' no longer matches' : 's no longer match'} the code.`);
  console.error('The code moved; update the mutation, or delete it if what it guarded is gone.\n');
  console.error(stale.join('\n'));
  console.error('\nNothing was run — a partial mutation run is not a gate.\n');
  process.exit(1);
}

let survived = 0;
const rows = [];
for (const name of names) {
  const m = MUTATIONS[name];
  const dir = copyRepo();
  try {
    const file = path.join(dir, m.file);
    const src = fs.readFileSync(file, 'utf8');
    const count = src.split(m.find).length - 1;
    if (count !== 1) throw new Error(`"${name}": expected exactly one occurrence in ${m.file}, found ${count} — the code moved; update the mutation`);
    fs.writeFileSync(file, src.replace(m.find, m.replace));
    const suites = m.suites.map((s) => path.join('test', `${s}.test.js`));
    const t0 = Date.now();
    const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--test', ...suites], {
      cwd: dir, encoding: 'utf8', timeout: 180_000, env: { ...process.env },
    });
    const failed = r.status !== 0;
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    rows.push([name, failed ? 'caught' : 'SURVIVED', `${secs}s`, m.suites.join(', ')]);
    if (!failed) {
      survived++;
      console.error(`\n--- mutation "${name}" survived: ${m.suites.join(', ')} still pass. Output:\n${r.stdout.slice(-2000)}`);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const w = Math.max(...rows.map((r) => r[0].length));
console.log('');
for (const [n, verdict, secs, suites] of rows) console.log(`  ${n.padEnd(w)}  ${verdict.padEnd(8)}  ${secs.padStart(6)}  ${suites}`);
console.log(`\n${rows.length - survived}/${rows.length} mutations caught.${survived ? ` ${survived} SURVIVED — a test that cannot fail is not a test.` : ''}\n`);
process.exit(survived ? 1 : 0);
