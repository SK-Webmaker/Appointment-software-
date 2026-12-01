// A business signs up and comes out the other side taking bookings.
//
// Everything real except the money and the government: a real platform, a real
// shard, a real salon created on it, a real booking made against its own
// address. Stripe and the ABR are stood in for by mocks that verify exactly
// what the real ones verify.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { startKairo, startPlatform, openDateAhead, ROOT } from './helpers/kairo.js';
import { mockStripe, mockAbr } from './helpers/mocks.js';
import { SELLER, SELLER_COUNTRY, SELLER_NAMED_IN } from '../platform/seller.js';
import { addMonthsUnix } from '../platform/stripe.js';

const KEY = 'platform-key-for-tests-0123456789';
const DOMAIN = 'kairobookings.test';
const ABN_GOOD = '51824753556';   // registered to "ABC Hair Studio Pty Ltd" in the mock
const ABN_OTHER = '51824753588';  // registered to a name that does not match
const ABN_UNKNOWN = '51824753605';// passes the checksum, unknown to the register

let shard, platform, stripe, abr, shardDir;

const PERSON = {
  business_name: 'ABC Hair Studio',
  name: 'Ada Bell',
  email: 'ada@abchair.example',
  phone: '0400111222',
  password: 'a-good-long-passphrase-26',
  tz: 'Australia/Melbourne',
};

/** Sign up, confirm the email code, pay, and wait for the salon to exist. */
let ipCounter = 0;
async function fullSignup(overrides = {}, { pay = true, ip = `203.0.113.${++ipCounter}` } = {}) {
  const r = await platform.api('POST', '/api/signup', { body: { ...PERSON, ...overrides }, headers: { 'cf-connecting-ip': ip } });
  if (r.status !== 200) return { failed: r };
  const { token } = r.json;
  await platform.api('POST', '/api/verify', { body: { token, kind: 'email', code: platform.latestCode('email') } });
  if (!pay) return { token };
  const co = await platform.api('POST', '/api/checkout', { body: { token } });
  assert.equal(co.status, 200, co.text);
  const sessionId = [...stripe.sessions.keys()].pop();
  const event = stripe.pay(sessionId);
  const { raw, header } = stripe.sign(event);
  const hook = await platform.api('POST', '/api/stripe/webhook', { body: raw, headers: { 'content-type': 'application/json', 'stripe-signature': header } });
  assert.equal(hook.status, 200, hook.text);
  return { token, sessionId, event };
}

/** Poll a count out of the platform's database until it is non-zero. */
async function waitForRow(sql, ms = 5000) {
  const deadline = Date.now() + ms;
  let n = 0;
  while (Date.now() < deadline) {
    const d = platform.platformDb();
    n = d.prepare(sql).get().n;
    d.close();
    if (n) return n;
    await new Promise((r) => setTimeout(r, 100));
  }
  return n;
}

/** The webhook answers before provisioning finishes, so wait for the state. */
async function waitFor(token, states, ms = 15000) {
  const wanted = new Set([].concat(states));
  const deadline = Date.now() + ms;
  let last = null;
  while (Date.now() < deadline) {
    last = (await platform.api('GET', `/api/status?token=${token}`)).json;
    if (wanted.has(last.state)) return last;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`state stayed "${last?.state}" — wanted ${[...wanted].join(' or ')}`);
}

before(async () => {
  stripe = await mockStripe();
  abr = await mockAbr({
    [ABN_GOOD]: { name: 'ABC HAIR STUDIO PTY LTD', status: 'Active' },
    [ABN_OTHER]: { name: 'SOMETHING ENTIRELY DIFFERENT PTY LTD', status: 'Active' },
  });
  shardDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kairo-shard-'));
  fs.mkdirSync(path.join(shardDir, 'tenants'), { recursive: true });
  shard = await startKairo({ dataDir: shardDir, env: { KAIRO_MULTI_TENANT: '1', KAIRO_BASE_DOMAIN: DOMAIN, KAIRO_PLATFORM_KEY: KEY } });
  platform = await startPlatform({
    shardUrl: shard.base,
    platformKey: KEY,
    env: {
      KAIRO_REFUND_DAYS: '14', // the no-reason window mechanism, switched on to test it
      KAIRO_BASE_DOMAIN: DOMAIN,
      STRIPE_SECRET_KEY: 'sk_test_platform',
      STRIPE_API_BASE: stripe.base,
      STRIPE_WEBHOOK_SECRET: stripe.webhookSecret,
      ABR_API_BASE: abr.base,
      ABR_GUID: 'test-guid',
      KAIRO_ONCE_CENTS: '40000',
    },
  });
});
after(async () => {
  await platform.stop();
  await shard.stop();
  await stripe.close();
  await abr.close();
  fs.rmSync(shardDir, { recursive: true, force: true });
});

test('the signup page and its policies are served, with the strict headers', async () => {
  // The bare paths matter as much as the .html ones: the App Store listing
  // names https://kairobookings.com/privacy and /support, and those two URLs
  // cannot be edited once the app is submitted.
  for (const p of ['/start', '/terms.html', '/refunds.html', '/privacy.html', '/operator',
                   '/privacy', '/terms', '/refunds', '/support']) {
    const r = await platform.api('GET', p);
    assert.equal(r.status, 200, p);
    assert.match(r.headers.get('content-security-policy') || '', /script-src 'self'/, p);
    assert.equal(r.headers.get('x-frame-options'), 'DENY', p);
  }
  const price = await platform.api('GET', '/api/price');
  assert.equal(price.json.price_cents, 40000);
  assert.equal(price.json.base_domain, DOMAIN);
});

test('every link on the policy pages goes somewhere real', async () => {
  // Apple's reviewer opens the Support and Privacy URLs and clicks what is on
  // them. A dead link there reads as an abandoned product, and the two URLs in
  // the listing cannot be edited once the app is submitted. This walks every
  // internal href on all four pages rather than trusting that they were typed
  // correctly.
  const pages = ['/support', '/privacy', '/terms', '/refunds'];
  const seen = new Set();
  for (const page of pages) {
    const r = await platform.api('GET', page);
    assert.equal(r.status, 200, page);
    const hrefs = [...r.text.matchAll(/href="([^"]+)"/g)].map((m) => m[1])
      .filter((h) => h.startsWith('/') && !h.startsWith('//'));
    assert.ok(hrefs.length >= 4, `${page} should link to its siblings, found ${hrefs.length}`);
    for (const h of hrefs) {
      if (seen.has(h)) continue;
      seen.add(h);
      const link = await platform.api('GET', h);
      assert.equal(link.status, 200, `${page} links to ${h}, which answers ${link.status}`);
    }
  }
});

test('every page that names a seller names the same one, and it is a real name', async () => {
  // The seller is the party to the contract a customer agrees to when they pay
  // A$410. Two pages naming two different sellers is worse than a blank,
  // because a blank is obvious and a contradiction is not — and the day it
  // matters is the day somebody disputes a charge and produces whichever
  // version suits them. So the name lives in platform/seller.js and every page
  // is read back against it.
  assert.ok(SELLER_NAMED_IN.length >= 2, 'at least the Terms and the Privacy Policy say who we are');
  for (const file of SELLER_NAMED_IN) {
    const page = `/${path.basename(file, '.html')}`;
    const r = await platform.api('GET', page);
    assert.equal(r.status, 200, page);
    assert.ok(r.text.includes(SELLER), `${page} does not name ${SELLER} as the seller`);
    assert.ok(r.text.includes(SELLER_COUNTRY), `${page} does not say where ${SELLER} trades`);
    // The blank this replaced, and the entity that does not exist. "Kairo
    // Bookings" cannot be the seller: a business name needs an ABN to
    // register, there is no ABN, and naming an unregistered entity in a
    // contract names nobody.
    assert.doesNotMatch(r.text, /\[legal name[^\]]*\]/i, `${page} still has the blank in it`);
    assert.doesNotMatch(r.text, /sold by[^.]*Kairo Bookings/i, `${page} names an entity that is not registered`);
  }
});

test('the support page says how to reach a person, because that is what it is for', async () => {
  const r = await platform.api('GET', '/support');
  assert.match(r.text, /support@kairobookings\.com/, 'a contact address is the whole point of the page');
  // Claims it used to make that the product does not do: backups "daily" when
  // the default is weekly, and an old booking address that "keeps working and
  // forwards" when nothing anywhere implements that.
  assert.doesNotMatch(r.text, /backed up daily/i, 'backups are weekly by default, not daily');
  assert.doesNotMatch(r.text, /keeps working and forwards/i, 'no old-address forwarding exists');
});

test('the address is suggested from the business name and checked as it is typed', async () => {
  const suggest = await platform.api('GET', `/api/slug?slug=&from=${encodeURIComponent('ABC Hair Studio')}`);
  assert.equal(suggest.json.slug, 'abchairstudio');
  assert.equal(suggest.json.ok, true);
  assert.equal(suggest.json.url, `https://abchairstudio.${DOMAIN}`);
  assert.equal((await platform.api('GET', '/api/slug?slug=www')).json.ok, false, 'reserved');
  assert.equal((await platform.api('GET', '/api/slug?slug=ab')).json.ok, false, 'too short');
  assert.equal((await platform.api('GET', '/api/slug?slug=Not%20A%20Slug')).json.ok, false);
});

test('the form refuses what it should before anybody pays anything', async () => {
  const cases = [
    [{ password: 'short' }, /at least 10/i],
    [{ password: 'password1234' }, /common|guess/i],
    [{ email: 'not-an-email' }, /email/i],
    [{ phone: 'nope' }, /mobile/i],
    [{ business_name: 'A' }, /business name/i],
    [{ abn: '12345678901' }, /ABN/i],
    [{ slug: 'admin' }, /reserved/i],
  ];
  for (const [override, pattern] of cases) {
    const r = await platform.api('POST', '/api/signup', { body: { ...PERSON, ...override, slug: override.slug || `t${Math.random().toString(36).slice(2, 9)}` } });
    assert.equal(r.status >= 400, true, JSON.stringify(override));
    assert.match(r.json.error, pattern, JSON.stringify(override));
  }
  const d = platform.platformDb();
  assert.equal(d.prepare('SELECT COUNT(*) AS n FROM businesses').get().n, 0, 'not one half-made business');
  d.close();
});

test('a code is six digits, single-use, and wrong ones are counted not accepted', async () => {
  const r = await platform.api('POST', '/api/signup', { body: { ...PERSON, slug: 'codetest', business_name: 'Code Test Salon', email: 'codes@abchair.example' }, headers: { 'cf-connecting-ip': '203.0.113.200' } });
  assert.equal(r.status, 200, r.text);
  const { token } = r.json;
  const code = platform.latestCode('email');
  assert.match(code, /^\d{6}$/);
  // Paying is refused until the email is confirmed.
  assert.equal((await platform.api('POST', '/api/checkout', { body: { token } })).status, 400);
  assert.equal((await platform.api('POST', '/api/verify', { body: { token, kind: 'email', code: '000000' } })).status === 200, code === '000000');
  const ok = await platform.api('POST', '/api/verify', { body: { token, kind: 'email', code } });
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.json.email_verified, true);
  assert.equal(ok.json.ready_to_pay, true, 'the email code is the whole of it');
  const again = await platform.api('POST', '/api/verify', { body: { token, kind: 'email', code } });
  assert.equal(again.status, 400, 'a used code cannot be used twice');
});

// The signup used to text a second code, so one empty ClickSend balance stopped
// every new customer at the door. The mobile is still taken; it is not texted.
test('the signup asks for the email code alone, and never texts one', async () => {
  const r = await platform.api('POST', '/api/signup', { body: { ...PERSON, slug: 'emailonly', business_name: 'Email Only Salon', email: 'emailonly@abchair.example' }, headers: { 'cf-connecting-ip': '203.0.113.201' } });
  assert.equal(r.status, 200, r.text);
  const { token } = r.json;
  const d = platform.platformDb();
  const kinds = d.prepare("SELECT DISTINCT c.kind FROM codes c JOIN owners o ON o.id = c.owner_id WHERE o.email = 'emailonly@abchair.example'").all().map((x) => x.kind);
  const owner = d.prepare("SELECT phone FROM owners WHERE email = 'emailonly@abchair.example'").get();
  d.close();
  assert.deepEqual(kinds, ['email'], 'no phone code is made, so none is sent');
  assert.equal(owner.phone, PERSON.phone, 'the mobile is still kept');

  const st = await platform.api('GET', `/api/status?token=${token}`);
  assert.equal(st.json.message, 'Enter the code we just emailed you.');
  assert.equal('phone_verified' in st.json, false);

  // A signup page from before, still open in someone's tab, asks for a phone
  // code. It is told to reload rather than stranded.
  for (const path of ['/api/verify', '/api/resend']) {
    const old = await platform.api('POST', path, { body: { token, kind: 'phone', code: '123456' } });
    assert.equal(old.status, 400, `${path}: ${old.text}`);
    assert.match(old.json.error, /email code.*Reload/i);
  }
  const ok = await platform.api('POST', '/api/verify', { body: { token, kind: 'email', code: platform.latestCode('email') } });
  assert.equal(ok.json.ready_to_pay, true);
  assert.equal((await platform.api('GET', `/api/status?token=${token}`)).json.state, 'verified');
});

test('nothing is provisioned until Stripe says the money moved', async () => {
  // The business verified in the previous test is at the payment step.
  assert.equal((await platform.api('POST', '/api/checkout', { body: { token: 'not-a-real-token' } })).status, 404);
  assert.equal((await shard.api('GET', '/api/public/info', { host: `codetest.${DOMAIN}` })).status, 404, 'no salon before payment');
  const d = platform.platformDb();
  const state = d.prepare("SELECT state FROM businesses WHERE slug = 'codetest'").get().state;
  d.close();
  assert.equal(state, 'verified', 'verified, and waiting to pay');
});

test('a forged or replayed webhook provisions nobody', async () => {
  const d = platform.platformDb();
  const biz = d.prepare("SELECT * FROM businesses WHERE slug = 'codetest'").get();
  d.close();
  const co = await platform.api('POST', '/api/checkout', { body: { token: biz.token } });
  assert.equal(co.status, 200, co.text);
  const sessionId = [...stripe.sessions.keys()].pop();
  const event = stripe.pay(sessionId);

  const forged = stripe.sign(event, { secret: 'whsec_wrong' });
  const bad = await platform.api('POST', '/api/stripe/webhook', { body: forged.raw, headers: { 'stripe-signature': forged.header, 'content-type': 'application/json' } });
  assert.equal(bad.status, 400);
  assert.match(bad.json.error, /Signature check failed/);

  const stale = stripe.sign(event, { at: Math.floor(Date.now() / 1000) - 3600 });
  assert.equal((await platform.api('POST', '/api/stripe/webhook', { body: stale.raw, headers: { 'stripe-signature': stale.header, 'content-type': 'application/json' } })).status, 400);

  const unsigned = await platform.api('POST', '/api/stripe/webhook', { body: JSON.stringify(event), headers: { 'content-type': 'application/json' } });
  assert.equal(unsigned.status, 400);
  assert.equal((await shard.api('GET', '/api/public/info', { host: `codetest.${DOMAIN}` })).status, 404, 'still no salon');

  // The real one works, and a second copy of it provisions nothing extra.
  const good = stripe.sign(event);
  assert.equal((await platform.api('POST', '/api/stripe/webhook', { body: good.raw, headers: { 'stripe-signature': good.header, 'content-type': 'application/json' } })).status, 200);
  const ready = await waitFor(biz.token, 'ready');
  assert.equal(ready.url, `https://codetest.${DOMAIN}`);
  const replay = stripe.sign(event);
  assert.equal((await platform.api('POST', '/api/stripe/webhook', { body: replay.raw, headers: { 'stripe-signature': replay.header, 'content-type': 'application/json' } })).status, 200);
  // The platform answers Stripe before it finishes working, on purpose — so
  // wait for the audit row rather than assuming it is already written.
  const noticed = await waitForRow("SELECT COUNT(*) AS n FROM events WHERE kind = 'webhook:duplicate'");
  assert.equal(noticed >= 1, true, 'the duplicate is noticed and recorded');
  const d2 = platform.platformDb();
  assert.equal(d2.prepare("SELECT COUNT(*) AS n FROM businesses WHERE slug = 'codetest'").get().n, 1, 'and provisions nothing extra');
  d2.close();
});

test('the whole thing, end to end: form → codes → payment → a salon taking bookings', async () => {
  const { token } = await fullSignup({ slug: 'abchair', abn: ABN_GOOD });
  const ready = await waitFor(token, 'ready');
  assert.equal(ready.state, 'ready');
  assert.equal(ready.url, `https://abchair.${DOMAIN}`);

  // It is a real salon on the shard, at its own address, with nothing in it.
  const host = `abchair.${DOMAIN}`;
  const info = await shard.api('GET', '/api/public/info', { host });
  assert.equal(info.status, 200);
  assert.equal(info.json.business_name, 'ABC Hair Studio');
  assert.equal(info.headers.get('x-kairo-tenant'), 'abchair');
  assert.equal(info.json.services.length, 0, 'their menu is theirs to fill in');

  // The owner signs in with the password they chose on the form.
  const { cookie } = await shard.login(PERSON.email, PERSON.password, { host });
  const me = await shard.api('GET', '/api/auth/me', { host, cookie });
  assert.equal(me.json.settings.business_name, 'ABC Hair Studio');
  assert.equal(me.json.settings.business_tz, 'Australia/Melbourne');
  assert.equal(me.json.settings.currency_code, 'aud');
  // 0, not 10: GST is compulsory only above $75k turnover, and a sole trader
  // under it must not be handed invoices charging tax they cannot collect.
  // The setup wizard asks; provisioning does not decide.
  assert.equal(me.json.settings.tax_rate, '0');
  assert.equal(me.json.settings.plan_price_cents, '40000');
  assert.equal(me.json.settings.sms_notifications_enabled, '0', 'nothing that costs money is on');
  assert.equal(me.json.settings.public_url_effective, `https://abchair.${DOMAIN}`);

  // Set up a service and a stylist the way the wizard does, then take a booking.
  const wiz = await shard.api('POST', '/api/setup/apply', {
    host, cookie,
    body: { team: [{ name: 'Ada', title: 'Owner' }], services: [{ name: 'Cut', category: 'Hair', duration_min: 45, price: 60, price_type: 'fixed' }] },
  });
  assert.equal(wiz.status, 200, wiz.text);
  const date = openDateAhead(3);
  const svc = (await shard.api('GET', '/api/public/info', { host })).json.services[0];
  const staff = (await shard.api('GET', '/api/public/info', { host })).json.staff[0];
  const av = await shard.api('GET', `/api/public/availability?date=${date}&staff_id=${staff.id}&service_ids=${svc.id}`, { host });
  assert.ok(av.json.slots.length > 0);
  const booking = await shard.api('POST', '/api/public/book', {
    host,
    body: { service_ids: [svc.id], staff_id: staff.id, date, start_min: av.json.slots[0].start_min, client: { first_name: 'First', email: 'first@customer.example' } },
  });
  assert.equal(booking.status, 200, booking.text);
  assert.match(booking.json.reference, /^BK-\d{5}$/);

  // And the platform's copy of the owner's credential is gone once it is used.
  const d = platform.platformDb();
  const row = d.prepare("SELECT pass_hash, salt, ready_at FROM businesses WHERE slug = 'abchair'").get();
  d.close();
  assert.equal(row.pass_hash, '', 'the password hash is cleared after provisioning');
  assert.equal(row.salt, '');
  assert.ok(row.ready_at);
});

test('a signup remembers which page of the website sent it, and only ever a page name', async () => {
  const { token } = await fullSignup({ slug: 'fromfresha', email: 'from@fresha.example', business_name: 'From Fresha Hair', source: 'fresha-price' });
  await waitFor(token, 'ready');
  const d = platform.platformDb();
  assert.equal(d.prepare("SELECT source FROM businesses WHERE slug = 'fromfresha'").get().source, 'fresha-price');
  d.close();
  assert.match(platform.log(), /signup: started fromfresha from fresha-price/);
  assert.match(platform.log(), /signup: paid fromfresha from fresha-price/, 'the sale is in the server log with its page');

  // Anything that is not a page name is no source at all.
  const r = await platform.api('POST', '/api/signup', {
    body: { ...PERSON, slug: 'oddsource', email: 'odd@source.example', business_name: 'Odd Source Hair', source: 'x" onclick=alert(1)' },
    headers: { 'cf-connecting-ip': '192.0.2.201' },
  });
  assert.equal(r.status, 200, r.text);
  const d2 = platform.platformDb();
  assert.equal(d2.prepare("SELECT source FROM businesses WHERE slug = 'oddsource'").get().source, '');
  d2.close();
  assert.match(platform.log(), /signup: started oddsource from direct/);

  // The operator sees it beside the salon.
  const op = await platform.api('POST', '/api/operator/login', { body: { password: 'operator-pass-2026!!' } });
  const cookie = /kairo_operator=[^;]+/.exec(op.headers.get('set-cookie'))[0];
  const overview = await platform.api('GET', '/api/operator/overview', { cookie });
  assert.equal(overview.json.salons.find((s) => s.slug === 'fromfresha').source, 'fresha-price');
});

test('a business name another Kairo already uses is flagged for the owner to look at', async () => {
  const { token } = await fullSignup({ slug: 'twinname', business_name: 'Code Test Salon', email: 'twin@example.com', abn: '' });
  const st = await waitFor(token, ['flagged', 'ready']);
  assert.equal(st.state, 'flagged');
  const d = platform.platformDb();
  const flags = JSON.parse(d.prepare("SELECT flags FROM businesses WHERE slug = 'twinname'").get().flags);
  d.close();
  assert.match(flags.join(' '), /already uses that business name \(codetest\)/i);
});

test('a provision that half-happened is finished by a retry, not stuck forever', async () => {
  // Stands in for "the shard created the salon, then the platform lost the
  // answer": the tenant is there, the platform still thinks it is not.
  const { token } = await fullSignup({ slug: 'halfway', business_name: 'Halfway Salon', email: 'half@way.example', abn: '' }, { pay: false });
  const d = platform.platformDb();
  const biz = d.prepare("SELECT * FROM businesses WHERE slug = 'halfway'").get();
  d.close();

  const co = await platform.api('POST', '/api/checkout', { body: { token: biz.token } });
  assert.equal(co.status, 200, co.text);
  const sessionId = [...stripe.sessions.keys()].pop();
  const ev = stripe.pay(sessionId);
  const sig = stripe.sign(ev);
  await platform.api('POST', '/api/stripe/webhook', { body: sig.raw, headers: { 'stripe-signature': sig.header, 'content-type': 'application/json' } });
  await waitFor(token, 'ready');

  // Now force the platform to run provisioning again over a tenant that is
  // already there. It must finish rather than fail on "already exists".
  const d2 = platform.platformDb();
  d2.prepare("UPDATE businesses SET state = 'paid', pass_hash = ?, salt = ? WHERE slug = 'halfway'").run(biz.pass_hash, biz.salt);
  d2.close();
  const op = await platform.api('POST', '/api/operator/login', { body: { password: 'operator-pass-2026!!' } });
  const cookie = /kairo_operator=[^;]+/.exec(op.headers.get('set-cookie'))[0];
  const retry = await platform.api('POST', `/api/operator/business/${biz.id}/retry`, { cookie, body: {} });
  assert.equal(retry.status, 200, retry.text);
  assert.equal((await waitFor(token, 'ready')).state, 'ready');
  const d3 = platform.platformDb();
  assert.ok(d3.prepare("SELECT 1 AS x FROM events WHERE business_id = ? AND kind = 'provision:already-there'").get(biz.id), 'and it says so in the trail');
  d3.close();
});

test('the same email cannot buy a second Kairo, and a taken address is refused', async () => {
  const dupEmail = await platform.api('POST', '/api/signup', { body: { ...PERSON, slug: 'another' } });
  assert.equal(dupEmail.status, 409);
  assert.match(dupEmail.json.error, /already a Kairo/);
  const dupSlug = await platform.api('POST', '/api/signup', { body: { ...PERSON, email: 'someone@else.example', slug: 'abchair' } });
  assert.equal(dupSlug.status, 409);
  assert.match(dupSlug.json.error, /taken/);
});

test('a mismatched ABN flags the signup instead of refusing it, and the owner can approve it', async () => {
  const { token } = await fullSignup({ slug: 'glowbar', business_name: 'Glow Bar', email: 'kim@glowbar.example', abn: ABN_OTHER });
  const flagged = await waitFor(token, 'flagged');
  assert.match(flagged.message, /checking a couple of details/i);
  assert.equal((await shard.api('GET', '/api/public/info', { host: `glowbar.${DOMAIN}` })).status, 404, 'nothing provisioned while flagged');

  const op = await platform.api('POST', '/api/operator/login', { body: { password: 'operator-pass-2026!!' } });
  assert.equal(op.status, 200);
  const cookie = /kairo_operator=[^;]+/.exec(op.headers.get('set-cookie'))[0];
  const queue = await platform.api('GET', '/api/operator/queue', { cookie });
  assert.equal(queue.status, 200);
  const task = queue.json.tasks.find((t) => t.slug === 'glowbar' && t.kind === 'flagged');
  assert.ok(task, 'it is in the queue');
  assert.match(task.detail, /SOMETHING ENTIRELY DIFFERENT/i, 'with the reason spelled out');

  const approve = await platform.api('POST', `/api/operator/business/${task.business_id}/approve`, { cookie, body: {} });
  assert.equal(approve.status, 200, approve.text);
  await waitFor(token, 'ready');
  assert.equal((await shard.api('GET', '/api/public/info', { host: `glowbar.${DOMAIN}` })).json.business_name, 'Glow Bar');
});

test('an ABN the register has never heard of is a flag, and an unreachable register is not', async () => {
  const { token } = await fullSignup({ slug: 'unknownabn', business_name: 'Unknown ABN Salon', email: 'u@abn.example', abn: ABN_UNKNOWN });
  const flagged = await waitFor(token, ['flagged', 'ready']);
  assert.equal(flagged.state, 'flagged');
  const d = platform.platformDb();
  const flags = JSON.parse(d.prepare("SELECT flags FROM businesses WHERE slug = 'unknownabn'").get().flags);
  d.close();
  assert.match(flags.join(' '), /could not be found/i);
});

test('no ABN at all is not a flag — plenty of salons are sole traders', async () => {
  const { token } = await fullSignup({ slug: 'noabn', business_name: 'No ABN Salon', email: 'n@abn.example', abn: '' });
  const st = await waitFor(token, 'ready');
  assert.equal(st.state, 'ready');
});

test('the operator queue needs the password, and carries the email-setup task when a salon cannot send', async () => {
  assert.equal((await platform.api('GET', '/api/operator/queue')).status, 401);
  assert.equal((await platform.api('POST', '/api/operator/login', { body: { password: 'wrong' } })).status, 401);
  const op = await platform.api('POST', '/api/operator/login', { body: { password: 'operator-pass-2026!!' } });
  const cookie = /kairo_operator=[^;]+/.exec(op.headers.get('set-cookie'))[0];
  const queue = await platform.api('GET', '/api/operator/queue', { cookie });
  const emailTasks = queue.json.tasks.filter((t) => t.kind === 'email_setup');
  assert.ok(emailTasks.length >= 3, 'one per provisioned salon — this shard has no sending account, so none of them can send');
  assert.match(emailTasks[0].detail, new RegExp(DOMAIN));
  assert.equal(queue.json.totals.ready_n >= 3, true);
  const detail = await platform.api(`GET`, `/api/operator/business/${emailTasks[0].business_id}`, { cookie });
  assert.equal(detail.status, 200);
  assert.equal(detail.json.business.pass_hash, undefined, 'the console never shows a credential');
  assert.ok(detail.json.events.length > 3, 'the audit trail is there');
});

test('a refund inside the window returns the money and stops the address', async () => {
  const op = await platform.api('POST', '/api/operator/login', { body: { password: 'operator-pass-2026!!' } });
  const cookie = /kairo_operator=[^;]+/.exec(op.headers.get('set-cookie'))[0];
  const d = platform.platformDb();
  const biz = d.prepare("SELECT id, token, stripe_payment_intent FROM businesses WHERE slug = 'noabn'").get();
  d.close();
  const before = stripe.refunds.length;
  const r = await platform.api('POST', `/api/operator/business/${biz.id}/refund`, { cookie, body: { reason: 'changed their mind' } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.refunded, true);
  assert.equal(stripe.refunds.length, before + 1, 'the money went back');
  assert.equal(stripe.refunds.at(-1).payment_intent, biz.stripe_payment_intent);
  assert.equal((await shard.api('GET', '/api/public/info', { host: `noabn.${DOMAIN}` })).status, 404, 'the address stops serving');
  assert.ok(fs.existsSync(path.join(shardDir, 'tenants', 'noabn', 'kairo.db')), 'the file is kept');
  const st = await platform.api('GET', `/api/status?token=${biz.token}`);
  assert.equal(st.json.state, 'refunded');
});

// ── the two ways to pay (owner's pricing, 16 Nov 2026) ──────────────────────
// A$400 in one payment, or A$150 a month for three months. Same Kairo, same
// fourteen days to change your mind.

test('both ways to pay are on offer: A$400 once, or three monthly payments of A$150', async () => {
  const r = await platform.api('GET', '/api/price');
  assert.equal(r.status, 200);
  assert.equal(r.json.price_cents, 40000, 'the headline price is the one-payment price');
  const plans = Object.fromEntries(r.json.plans.map((p) => [p.id, p]));
  assert.deepEqual([plans.once.cents, plans.once.payments, plans.once.total_cents], [40000, 1, 40000]);
  assert.deepEqual([plans.monthly.cents, plans.monthly.payments, plans.monthly.total_cents], [15000, 3, 45000]);
});

test('a monthly plan is cancelled the day before a fourth payment would fall, in every kind of month', () => {
  const at = (s) => Math.floor(Date.parse(s) / 1000);
  const iso = (u) => new Date(u * 1000).toISOString().slice(0, 10);
  assert.equal(iso(addMonthsUnix(at('2026-11-16T09:00:00Z'), 3)), '2027-02-16');
  assert.equal(iso(addMonthsUnix(at('2026-11-30T09:00:00Z'), 3)), '2027-02-28', 'the 30th clamps to February, like Stripe');
  assert.equal(iso(addMonthsUnix(at('2027-12-31T09:00:00Z'), 2)), '2028-02-29', 'a leap year');
  // Third payment at +2 months, cancellation before +3: always after the third.
  for (const start of ['2026-11-30T09:00:00Z', '2026-12-31T09:00:00Z', '2027-01-31T09:00:00Z']) {
    const a = at(start);
    const cancel = addMonthsUnix(a, 3) - 86400;
    assert.ok(cancel > addMonthsUnix(a, 2), `${start}: the third payment is taken before the plan ends`);
  }
});

test('pay once: one A$400 payment, and the salon is built', async () => {
  const { token, sessionId } = await fullSignup({ slug: 'payonce', business_name: 'Pay Once Salon', email: 'once@plans.example', abn: '', plan: 'once' });
  const p = stripe.sessionParams.get(sessionId);
  assert.equal(p.mode, 'payment');
  assert.equal(p['line_items[0][price_data][unit_amount]'], '40000');
  assert.equal(p['line_items[0][price_data][recurring][interval]'], undefined, 'nothing recurring');
  const st = await waitFor(token, 'ready');
  assert.equal(st.plan, 'once');
  const d = platform.platformDb();
  const b = d.prepare("SELECT plan, price_cents, stripe_payment_intent, stripe_subscription FROM businesses WHERE slug = 'payonce'").get();
  d.close();
  assert.deepEqual([b.plan, b.price_cents, b.stripe_subscription], ['once', 40000, '']);
  assert.match(b.stripe_payment_intent, /^pi_/);
});

test('pay monthly: A$150 now, three payments in all, and the plan stops itself after the third', async () => {
  const { token, sessionId } = await fullSignup({ slug: 'paymonthly', business_name: 'Pay Monthly Salon', email: 'monthly@plans.example', abn: '', plan: 'monthly' });
  const p = stripe.sessionParams.get(sessionId);
  assert.equal(p.mode, 'subscription');
  assert.equal(p['line_items[0][price_data][unit_amount]'], '15000');
  assert.equal(p['line_items[0][price_data][recurring][interval]'], 'month');
  assert.match(p['custom_text[submit][message]'], /\$150 today.*\$450 in all/);
  const st = await waitFor(token, 'ready');
  assert.equal(st.plan, 'monthly');
  const d = platform.platformDb();
  const b = d.prepare("SELECT plan, price_cents, stripe_subscription, stripe_customer FROM businesses WHERE slug = 'paymonthly'").get();
  d.close();
  assert.deepEqual([b.plan, b.price_cents], ['monthly', 45000]);
  assert.match(b.stripe_customer, /^cus_/);
  const sub = stripe.subscriptions.get(b.stripe_subscription);
  assert.ok(sub, 'the subscription is recorded against the salon');
  assert.equal(sub.cancel_at, addMonthsUnix(sub.billing_cycle_anchor, 3) - 86400, 'ends the day before a fourth payment');
  assert.equal(sub.proration_behavior, 'none', 'the last month is not credited back');
});

test('the plan can still be changed on the payment step', async () => {
  const { token } = await fullSignup({ slug: 'changeplan', business_name: 'Change Plan Salon', email: 'change@plans.example', abn: '', plan: 'once' }, { pay: false });
  const a = await platform.api('POST', '/api/checkout', { body: { token, plan: 'monthly' } });
  assert.equal(a.status, 200, a.text);
  assert.equal(stripe.sessionParams.get([...stripe.sessions.keys()].pop()).mode, 'subscription');
  assert.equal((await platform.api('GET', `/api/status?token=${token}`)).json.plan, 'monthly');
  const b = await platform.api('POST', '/api/checkout', { body: { token, plan: 'once' } });
  assert.equal(b.status, 200, b.text);
  assert.equal(stripe.sessionParams.get([...stripe.sessions.keys()].pop()).mode, 'payment', 'switching back gives a one-payment page, not a reused one');
  assert.equal((await platform.api('GET', `/api/status?token=${token}`)).json.plan, 'once');
});

test('a monthly plan refunded inside the window stops the payments and gives every one back', async () => {
  const op = await platform.api('POST', '/api/operator/login', { body: { password: 'operator-pass-2026!!' } });
  const cookie = /kairo_operator=[^;]+/.exec(op.headers.get('set-cookie'))[0];
  const d = platform.platformDb();
  const biz = d.prepare("SELECT id, token, stripe_subscription, stripe_customer FROM businesses WHERE slug = 'paymonthly'").get();
  d.close();
  stripe.chargeAgain(biz.stripe_subscription, 15000); // the second month has gone through
  const r = await platform.api('POST', `/api/operator/business/${biz.id}/refund`, { cookie, body: { reason: 'changed their mind' } });
  assert.equal(r.status, 200, r.text);
  assert.equal(stripe.subscriptions.get(biz.stripe_subscription).status, 'canceled', 'no further payments');
  const theirs = stripe.charges.filter((c) => c.customer === biz.stripe_customer);
  assert.equal(theirs.length, 2);
  assert.ok(theirs.every((c) => c.refunded), 'both payments went back');
  assert.equal((await platform.api('GET', `/api/status?token=${biz.token}`)).json.state, 'refunded');
});

test('a disputed payment suspends the salon and keeps everything', async () => {
  const d = platform.platformDb();
  const biz = d.prepare("SELECT id, slug, stripe_payment_intent FROM businesses WHERE slug = 'glowbar'").get();
  d.close();
  const ev = stripe.dispute(biz.stripe_payment_intent);
  const { raw, header } = stripe.sign(ev);
  assert.equal((await platform.api('POST', '/api/stripe/webhook', { body: raw, headers: { 'stripe-signature': header, 'content-type': 'application/json' } })).status, 200);
  const host = `glowbar.${DOMAIN}`;
  const deadline = Date.now() + 5000;
  let info = null;
  while (Date.now() < deadline) {
    info = await shard.api('GET', '/api/public/info', { host });
    if (info.json?.read_only) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.equal(info.status, 200, 'the booking page still loads');
  assert.equal(info.json.read_only, true, 'but nothing can be written');
  const op = await platform.api('POST', '/api/operator/login', { body: { password: 'operator-pass-2026!!' } });
  const cookie = /kairo_operator=[^;]+/.exec(op.headers.get('set-cookie'))[0];
  const queue = await platform.api('GET', '/api/operator/queue', { cookie });
  assert.ok(queue.json.tasks.some((t) => t.kind === 'refund_request' && t.slug === 'glowbar'));
});

test('three signups from one address in a day are flagged, not refused', async () => {
  const ip = '198.51.100.77';
  const made = [];
  for (let i = 1; i <= 3; i++) {
    made.push(await fullSignup({ slug: `burst${i}`, business_name: `Burst ${i}`, email: `burst${i}@example.com`, abn: '' }, { ip }));
  }
  assert.equal((await waitFor(made[0].token, 'ready')).state, 'ready', 'the first two go straight through');
  assert.equal((await waitFor(made[1].token, 'ready')).state, 'ready');
  const third = await waitFor(made[2].token, ['flagged', 'ready']);
  assert.equal(third.state, 'flagged');
  const d = platform.platformDb();
  const flags = JSON.parse(d.prepare("SELECT flags FROM businesses WHERE slug = 'burst3'").get().flags);
  d.close();
  assert.match(flags.join(' '), /signups from one address/i);
});

test('an unpaid signup holds its address for a week, then lets it go', async () => {
  const { token } = await fullSignup({ slug: 'ghosted', business_name: 'Ghosted Salon', email: 'g@host.example' }, { pay: false });
  assert.equal((await platform.api('GET', '/api/slug?slug=ghosted')).json.ok, false, 'held while they decide');
  const st = await platform.api('GET', `/api/status?token=${token}`);
  assert.equal(st.json.state, 'verified');
  assert.equal((await shard.api('GET', '/api/public/info', { host: `ghosted.${DOMAIN}` })).status, 404);

  // Age the row and run the same sweep the platform runs hourly.
  const d = platform.platformDb();
  d.prepare("UPDATE businesses SET created_at = datetime('now', '-8 days') WHERE slug = 'ghosted'").run();
  d.close();
  const swept = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '-e',
    "const s = await import('./platform/signup.js'); console.log(JSON.stringify({ expired: s.expireStale() }));"],
  { cwd: ROOT, encoding: 'utf8', env: { ...process.env, PLATFORM_DATA_DIR: platform.dataDir } });
  assert.equal(swept.status, 0, swept.stdout + swept.stderr);
  assert.match(swept.stdout, /"expired":1/);
  assert.equal((await platform.api('GET', '/api/slug?slug=ghosted')).json.ok, true, 'the address is free again');
  assert.equal((await platform.api('GET', `/api/status?token=${token}`)).json.state, 'expired');
});

// "Send another" was the one button in the purchase funnel with no test behind
// it, and it showed: it returned success whether or not anything was sent. On
// a platform deployed without sending credentials — which is every platform
// until somebody sets four environment variables — a customer would create
// their account, be asked for a code that was never sent, tap "send another",
// be told it had been sent, and be stuck there with their details handed over.
test('“send another” tells the truth when the code could not be sent', async () => {
  const r = await platform.api('POST', '/api/signup', {
    body: { ...PERSON, email: 'undeliverable@abchair.example', slug: 'undeliverable' },
    headers: { 'cf-connecting-ip': `203.0.113.${++ipCounter}` },
  });
  assert.equal(r.status, 200, r.text);
  const { token } = r.json;

  // This platform has no sending credentials, so the code can go nowhere.
  const again = await platform.api('POST', '/api/resend', { body: { token, kind: 'email' } });
  assert.equal(again.status, 502, `expected a refusal, got ${again.status}: ${again.text}`);
  assert.match(again.json.error, /could not send/i);
  assert.match(again.json.error, /support/i, 'it must say what to do next, not just that it failed');

  // And the operator is told, because a platform that cannot send at all is
  // not one customer's problem — it is every customer's, silently.
  const d = platform.platformDb();
  const task = d.prepare("SELECT kind, detail FROM tasks WHERE kind LIKE 'code:%:undeliverable' AND state = 'open'").get();
  d.close();
  assert.ok(task, 'an undeliverable code must open a task for the operator');
  assert.match(task.detail, /could not be sent/i);
});


// The same signup against a shard that CAN send must not create busywork.
//
// Until sending worked out of the box, every new salon arrived unable to send
// and the operator queue carried one task each — correctly. Now that a shard
// with its own account makes a salon send from the moment it exists, a task
// that still opens for everyone is noise, and an operator who learns to scroll
// past noise is how the task that matters gets missed.
test('a salon that can send from the start makes no work for the operator', async () => {
  const sendingShardDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kairo-shard-sending-'));
  fs.mkdirSync(path.join(sendingShardDir, 'tenants'), { recursive: true });
  const shard2 = await startKairo({
    dataDir: sendingShardDir,
    env: {
      KAIRO_MULTI_TENANT: '1', KAIRO_BASE_DOMAIN: DOMAIN, KAIRO_PLATFORM_KEY: KEY,
      KAIRO_SHARED_RESEND_KEY: 're_platform_account', KAIRO_SHARED_FROM: 'bookings@kairobookings.test',
    },
  });
  const platform2 = await startPlatform({
    shardUrl: shard2.base,
    platformKey: KEY,
    env: {
      KAIRO_BASE_DOMAIN: DOMAIN,
      STRIPE_API_BASE: stripe.base, STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: stripe.webhookSecret,
      ABR_API_BASE: abr.base, ABR_GUID: 'test-guid',
    },
  });
  try {
    const r = await platform2.api('POST', '/api/signup', {
      body: { ...PERSON, business_name: 'Can Send Salon', email: 'cansend@abchair.example', slug: 'cansendsalon' },
      headers: { 'cf-connecting-ip': '203.0.113.250' },
    });
    assert.equal(r.status, 200, r.text);
    const { token } = r.json;
    await platform2.api('POST', '/api/verify', { body: { token, kind: 'email', code: platform2.latestCode('email') } });
    const co = await platform2.api('POST', '/api/checkout', { body: { token } });
    assert.equal(co.status, 200, co.text);
    const sessionId = [...stripe.sessions.keys()].pop();
    const { raw, header } = stripe.sign(stripe.pay(sessionId));
    const hook = await platform2.api('POST', '/api/stripe/webhook', {
      body: raw, headers: { 'content-type': 'application/json', 'stripe-signature': header },
    });
    assert.equal(hook.status, 200, hook.text);

    // The webhook answers Stripe immediately and provisions afterwards, so the
    // database is not settled when it returns. The first version of this test
    // read straight after and found no task — which is also what a salon that
    // never provisioned looks like, so it passed for entirely the wrong reason.
    const deadline = Date.now() + 15000;
    let state = '';
    while (Date.now() < deadline) {
      state = (await platform2.api('GET', `/api/status?token=${token}`)).json?.state;
      if (state === 'ready' || state === 'flagged') break;
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.equal(state, 'ready', `the salon must provision before this test means anything (stuck at "${state}")`);

    const d = platform2.platformDb();
    // Prove it actually got there first: "no task" is also what a failed
    // provision looks like, and that would pass the assertion below for
    // entirely the wrong reason.
    const biz = d.prepare("SELECT state, slug FROM businesses WHERE slug = 'cansendsalon'").get();
    const task = d.prepare("SELECT id FROM tasks WHERE kind = 'email_setup' AND state = 'open'").get();
    const note = d.prepare("SELECT detail FROM events WHERE kind = 'email:sending' ORDER BY id DESC LIMIT 1").get();
    const trail = d.prepare("SELECT kind, detail FROM events ORDER BY id DESC LIMIT 8").all();
    d.close();
    assert.equal(biz?.state, 'ready', `the salon must have provisioned: ${JSON.stringify(trail)}\n--- platform log ---\n${platform2.log()}`);
    assert.ok(!task, 'no email-setup task may open for a salon that can already send');
    assert.ok(note, 'and the audit trail must still record how it sends');
    assert.match(note.detail, /platform account/i);
  } finally {
    await platform2.stop();
    await shard2.stop();
    fs.rmSync(sendingShardDir, { recursive: true, force: true });
  }
});

test('a test record can be removed from the books; a live salon or a paid-but-unbuilt signup cannot', async () => {
  const op = await platform.api('POST', '/api/operator/login', { body: { password: 'operator-pass-2026!!' } });
  const cookie = /kairo_operator=[^;]+/.exec(op.headers.get('set-cookie'))[0];
  const remove = (id) => platform.api('POST', `/api/operator/business/${id}/remove`, { cookie, body: {} });
  const idOf = (slug) => { const d = platform.platformDb(); const r = d.prepare('SELECT id FROM businesses WHERE slug = ?').get(slug); d.close(); return r.id; };

  const { token } = await fullSignup({ slug: 'testremove', business_name: 'Remove Me Salon', email: 'remove@test.example', abn: '' });
  assert.equal((await waitFor(token, 'ready')).state, 'ready');
  const id = idOf('testremove');

  const live = await remove(id);
  assert.equal(live.status, 409, 'a salon still serving is refused');
  assert.match(live.json.error, /live salon/);
  assert.equal((await shard.api('GET', '/api/public/info', { host: `testremove.${DOMAIN}` })).status, 200, 'and is untouched');

  // Its salon cleared away (as a refund or a deletion leaves it): now it goes.
  process.env.KAIRO_SHARD_URL = shard.base;
  process.env.KAIRO_PLATFORM_KEY = KEY;
  const shardClient = await import('../platform/shard.js');
  await shardClient.deleteTenant('testremove');
  assert.equal(await shardClient.getTenant('testremove'), null, 'the shard no longer has a salon there');
  const before = (await platform.api('GET', '/api/operator/queue', { cookie })).json;
  const ok = await remove(id);
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.json.removed, true);
  const after = (await platform.api('GET', '/api/operator/queue', { cookie })).json;
  assert.ok(!after.recent.some((b) => b.slug === 'testremove'), 'it leaves the list');
  assert.equal(after.totals.all_n, before.totals.all_n - 1, 'and the totals');
  assert.equal(after.totals.ready_n, before.totals.ready_n - 1);
  const d = platform.platformDb();
  assert.equal(d.prepare('SELECT state FROM businesses WHERE id = ?').get(id).state, 'removed', 'kept, not deleted');
  assert.ok(d.prepare("SELECT COUNT(*) AS n FROM events WHERE business_id = ? AND kind = 'operator:remove'").get(id).n, 'and the removal is on its history');
  // Paid, no salon yet: that might be a real customer's money.
  d.prepare("UPDATE businesses SET state = 'paid' WHERE slug = 'noabn'").run();
  d.close();
  const paid = await remove(idOf('noabn'));
  assert.equal(paid.status, 409);
  assert.match(paid.json.error, /money may have moved/);
  const d2 = platform.platformDb();
  d2.prepare("UPDATE businesses SET state = 'refunded' WHERE slug = 'noabn'").run();
  d2.close();

  assert.equal((await platform.api('POST', `/api/operator/business/${id}/remove`, { body: {} })).status, 401, 'and only for the operator');
});
