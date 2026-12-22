// "Give feedback": an owner's words reach Kairo's inbox, and only Kairo's.
//
// What could quietly go wrong: it goes out through the salon's own email
// account, it cannot be replied to, the owner is thanked for a message that
// never left, or one salon uses up the sender every salon shares.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startKairo } from './helpers/kairo.js';
import { mockResend } from './helpers/mocks.js';

const INBOX = 'support@kairobookings.com';
let resend;
let k;
let cookie;

const env = (extra = {}) => ({
  RESEND_API_BASE: resend.base,
  KAIRO_SHARED_RESEND_KEY: resend.fullKey,
  KAIRO_SHARED_FROM: 'bookings@kairobookings.com',
  ...extra,
});
const give = (kairo, body, opts = {}) => kairo.api('POST', '/api/feedback', { cookie: opts.cookie ?? cookie, body, ...opts });

// Everything else Kairo sends (reminders, account notices) uses the same stand-in.
const inbox = () => resend.sent.filter((m) => m.to.includes(INBOX));

before(async () => {
  resend = await mockResend();
  k = await startKairo({ env: env() });
  ({ cookie } = await k.login());
  await k.api('PUT', '/api/settings', { cookie, body: { business_name: 'Cut & Colour, Kew', business_email: 'desk@cutcolour.example' } });
  await k.api('PUT', '/api/account/profile', { cookie, body: { name: 'Mia', email: 'mia@cutcolour.example', current_password: 'admin123' } });
});
after(async () => { await k.stop(); await resend.close(); });

test('feedback lands in Kairo\'s inbox, saying who and where, and Reply reaches them', async () => {
  const n = inbox().length;
  const message = 'The calendar is great.\nCould it <b>print</b> the week?';
  const r = await give(k, { message, page: 'calendar', in_app: true });
  assert.equal(r.status, 200, r.text);
  assert.equal(inbox().length, n + 1);
  const mail = inbox().at(-1);
  assert.equal(mail.from, '"Kairo feedback" <bookings@kairobookings.com>');
  assert.equal(mail.reply_to, 'mia@cutcolour.example');
  assert.match(mail.subject, /^Feedback from Cut & Colour, Kew: The calendar is great\. Could it/);
  assert.ok(!/[\r\n]/.test(mail.subject), 'a line break has no place in a subject');
  assert.ok(mail.text.startsWith(message), 'their words come first, exactly as typed');
  for (const line of ['From: Mia (owner)', 'Page: calendar', 'Using: Kairo iPhone app', /Version: Kairo v\d/]) {
    assert.match(mail.text, line instanceof RegExp ? line : new RegExp(line.replace(/[()]/g, '\\$&')));
  }
  assert.match(mail.html, /&lt;b&gt;print&lt;\/b&gt;/, 'typed markup is shown, never run');
});

test('it is not one of the salon\'s own messages', async () => {
  const before = (await k.api('GET', '/api/messages', { cookie })).text;
  await give(k, { message: 'Not for the client log' });
  assert.equal((await k.api('GET', '/api/messages', { cookie })).text, before);
});

test('a salon with its own email account does not pay for it', async () => {
  const own = await startKairo({ env: env({ KAIRO_SHARED_RESEND_KEY: 're_full_kairos_own' }) });
  try {
    const { cookie: c } = await own.login();
    await own.api('PUT', '/api/settings', { cookie: c, body: { resend_api_key: resend.fullKey, notif_from_email: 'hello@theirown.example' } });
    assert.equal((await give(own, { message: 'Hello' }, { cookie: c })).status, 200);
    assert.equal(inbox().at(-1).key, 're_full_kairos_own');
    assert.match(inbox().at(-1).from, /bookings@kairobookings\.com/);
  } finally { await own.stop(); }
});

test('if it did not send, they are told, and told where else to write', async () => {
  resend.down = true;
  try {
    const r = await give(k, { message: 'Lost words' });
    assert.equal(r.status, 502);
    assert.match(r.json.error, /didn't send/);
    assert.ok(r.json.error.includes(INBOX));
  } finally { resend.down = false; }
});

test('nothing empty, nothing enormous, nobody signed out', async () => {
  const n = inbox().length;
  assert.equal((await give(k, { message: '   \n ' })).status, 400);
  assert.equal((await give(k, { message: 'x'.repeat(4001) })).status, 400);
  assert.equal((await give(k, { message: 'hi', page: 'clients?q=Jane' })).status, 400, 'a page name cannot carry a client');
  assert.equal((await give(k, { message: 'hi' }, { cookie: '' })).status, 401);
  assert.equal(inbox().length, n);
});

test('a paused salon can still say why', async () => {
  const paused = await startKairo({ env: env({ KAIRO_READ_ONLY: '1' }) });
  try {
    const { cookie: c } = await paused.login();
    assert.equal((await paused.api('PUT', '/api/settings', { cookie: c, body: { business_name: 'No' } })).status, 503);
    assert.equal((await give(paused, { message: 'It was the price' }, { cookie: c })).status, 200);
  } finally { await paused.stop(); }
});

test('a stuck button cannot use up the email allowance every salon shares', async () => {
  const busy = await startKairo({ env: env({ KAIRO_RATELIMIT: 'on' }) });
  try {
    const { cookie: c } = await busy.login();
    const from = (ip) => give(busy, { message: 'Again' }, { cookie: c, headers: { 'cf-connecting-ip': ip } });
    const first = [];
    for (let i = 0; i < 6; i += 1) first.push((await from('10.0.0.1')).status);
    assert.deepEqual(first, [200, 200, 200, 200, 200, 429], 'five in ten minutes from one place');
    // Moving about does not help: the day's total is the salon's.
    const n = inbox().length;
    for (let i = 0; i < 25; i += 1) await from(`10.0.1.${i}`);
    assert.equal(inbox().length - n, 15, 'twenty in a day from one salon');
  } finally { await busy.stop(); }
});
