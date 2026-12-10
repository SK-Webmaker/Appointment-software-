// A website enquiry reaches the owner's phone, with email as the backup.
//
// The site it was built for used to only open an Instagram chat with the
// message on the clipboard. A client who never pasted it sent nothing, and
// the owner never knew. These tests boot the real platform against stand-ins
// for ClickSend and Resend and check what each one was asked to deliver.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startPlatform } from './helpers/kairo.js';

let stub, platform, sms = [], mail = [], smsReply;
const ORIGIN = 'https://salon.example';

before(async () => {
  stub = http.createServer((req, res) => {
    let b = '';
    req.on('data', (c) => { b += c; });
    req.on('end', () => {
      const body = JSON.parse(b || '{}');
      if (req.url.endsWith('/sms/send')) {
        sms.push(body);
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(JSON.stringify(smsReply));
      }
      mail.push(body);
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end('{"id":"x"}');
    });
  });
  await new Promise((r) => stub.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${stub.address().port}`;
  platform = await startPlatform({
    shardUrl: 'http://127.0.0.1:9', platformKey: 'k',
    env: {
      CLICKSEND_API_BASE: base, CLICKSEND_USERNAME: 'u', CLICKSEND_API_KEY: 'k', CLICKSEND_FROM: '',
      RESEND_API_BASE: base, RESEND_API_KEY: 're_test', PLATFORM_FROM_EMAIL: 'Kairo <hi@kairo.test>',
      KAIRO_SITE_ENQUIRY: JSON.stringify({ salon: { name: 'Ana', sms: '+61400000001', email: 'ana@salon.example', origins: [ORIGIN] }, emailonly: { name: 'Bo', email: 'owner@salon.example', origins: [ORIGIN] } }),
    },
  });
});
after(async () => { await platform?.stop?.(); await new Promise((r) => stub.close(r)); });

const post = (body, origin = ORIGIN, site = 'salon') => fetch(`${platform.base}/api/site-enquiry/${site}`, {
  method: 'POST', headers: { 'content-type': 'text/plain', origin }, body: JSON.stringify(body),
});
const good = { name: 'Priya', phone: '0412 345 678', email: 'priya@example.com', message: 'Hi Ana! I’d love a balayage. Saturdays suit me.' };

test('an enquiry is texted to the owner and emailed as a backup', async () => {
  sms = []; mail = [];
  smsReply = { response_code: 'SUCCESS', data: { messages: [{ status: 'SUCCESS' }] } };
  const r = await post(good);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), ORIGIN);
  assert.deepEqual(await r.json(), { ok: true, sms: true, email: true });
  assert.equal(sms.length, 1);
  const m = sms[0].messages[0];
  assert.equal(m.to, '+61400000001');
  assert.match(m.body, /Priya/);
  assert.match(m.body, /0412 345 678/);
  assert.match(m.body, /balayage/);
  assert.equal(mail.length, 1);
  assert.deepEqual(mail[0].to, ['ana@salon.example']);
  assert.match(mail[0].text, /balayage/);
});

test('if the text fails, the email still gets through and the client is told it sent', async () => {
  sms = []; mail = [];
  smsReply = { response_code: 'SUCCESS', data: { messages: [] } };
  const r = await post(good);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, sms: false, email: true });
});

test('a browser preflight from the site is answered', async () => {
  const r = await fetch(`${platform.base}/api/site-enquiry/salon`, { method: 'OPTIONS', headers: { origin: ORIGIN, 'access-control-request-method': 'POST' } });
  assert.equal(r.status, 204);
  assert.equal(r.headers.get('access-control-allow-origin'), ORIGIN);
});

test('another origin, or an unknown site, sends nothing', async () => {
  sms = []; mail = [];
  assert.equal((await post(good, 'https://elsewhere.example')).status, 404);
  assert.equal((await post(good, ORIGIN, 'nobody')).status, 404);
  assert.equal(sms.length + mail.length, 0);
});

test('missing name or mobile is refused with a reason; the bot field is dropped silently', async () => {
  sms = []; mail = [];
  const a = await post({ ...good, phone: '', email: '' });
  assert.equal(a.status, 400);
  assert.match((await a.json()).error, /mobile or email/);
  assert.equal((await post({ ...good, phone: '12' })).status, 400);
  assert.equal((await post({ ...good, name: '' })).status, 400);
  const bot = await post({ ...good, website: 'http://spam' });
  assert.equal(bot.status, 200);
  assert.equal(sms.length + mail.length, 0);
});

test('email only: a site with no mobile set emails the owner, Reply-To the client', async () => {
  sms = []; mail = [];
  const r = await fetch(`${platform.base}/api/site-enquiry/emailonly`, {
    method: 'POST', headers: { 'content-type': 'text/plain', origin: ORIGIN },
    body: JSON.stringify({ name: 'Mia', contact: 'mia@example.com', message: 'Keen on nanoplasty in January.' }),
  });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, sms: false, email: true });
  assert.equal(sms.length, 0);
  assert.deepEqual(mail[0].to, ['owner@salon.example']);
  assert.equal(mail[0].reply_to, 'mia@example.com');
  assert.match(mail[0].text, /nanoplasty/);
});
