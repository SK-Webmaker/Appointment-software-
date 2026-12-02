// A photo next to each service on the booking page, the way a lash artist
// shows what a "hybrid set" actually looks like. The owner adds it in the
// service editor; the booking page shows it beside the name.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startKairo } from './helpers/kairo.js';

// A real 8x8 JPEG.
const JPEG_B64 = '/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYwLjMxLjEwMgD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABMAAEBAAAAAAAAAAAAAAAAAAAABQEBAQAAAAAAAAAAAAAAAAAABQYQAQAAAAAAAAAAAAAAAAAAAAARAQAAAAAAAAAAAAAAAAAAAAD/wAARCAAIAAgDASIAAhEAAxEA/9oADAMBAAIRAxEAPwCkAMUL/9k=';
const JPEG = `data:image/jpeg;base64,${JPEG_B64}`;

let k, cookie;
before(async () => { k = await startKairo(); ({ cookie } = await k.login()); });
after(async () => { await k.stop(); });

const svcBody = (over = {}) => ({ name: 'Hybrid Set', category: 'Lashes', duration_min: 90, price: 150, price_type: 'fixed', ...over });

test('a photo added to a service is served to the booking page', async () => {
  const r = await k.api('POST', '/api/services', { cookie, body: svcBody({ photo: JPEG }) });
  assert.equal(r.status, 200, r.text);
  assert.ok(r.json.photo_v, 'the service knows it has a photo');
  assert.equal(r.json.data, undefined, 'the menu itself never carries the picture');

  const info = await k.api('GET', '/api/public/info');
  const s = info.json.services.find((x) => x.id === r.json.id);
  assert.equal(s.photo_v, r.json.photo_v, 'the booking page is told which photo to show');

  const img = await k.api('GET', `/api/public/service-photo/${r.json.id}?v=${s.photo_v}`, { raw: true });
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/jpeg');
  assert.match(img.headers.get('cache-control') || '', /max-age=\d+/);
  assert.equal(img.buffer.toString('base64'), JPEG_B64, 'the exact bytes uploaded');
});

test('saving a service without touching its photo keeps the photo', async () => {
  const r = await k.api('POST', '/api/services', { cookie, body: svcBody({ name: 'Classic Set', photo: JPEG }) });
  const v = r.json.photo_v;
  const u = await k.api('PUT', `/api/services/${r.json.id}`, { cookie, body: svcBody({ name: 'Classic Set', price: 120 }) });
  assert.equal(u.status, 200, u.text);
  assert.equal(u.json.photo_v, v);
  const img = await k.api('GET', `/api/public/service-photo/${r.json.id}`, { raw: true });
  assert.equal(img.status, 200);
});

test('a new photo replaces the old one with a new version, and removing it takes it off', async () => {
  const r = await k.api('POST', '/api/services', { cookie, body: svcBody({ name: 'Volume Set', photo: JPEG }) });
  const again = await k.api('PUT', `/api/services/${r.json.id}`, { cookie, body: svcBody({ name: 'Volume Set', photo: JPEG }) });
  assert.notEqual(again.json.photo_v, r.json.photo_v, 'a new version, so phones fetch the new picture');
  const gone = await k.api('PUT', `/api/services/${r.json.id}`, { cookie, body: svcBody({ name: 'Volume Set', photo: '' }) });
  assert.equal(gone.status, 200, gone.text);
  assert.equal(gone.json.photo_v, '');
  const img = await k.api('GET', `/api/public/service-photo/${r.json.id}`, { raw: true });
  assert.equal(img.status, 404);
});

test('only real photos are accepted', async () => {
  const fake = `data:image/jpeg;base64,${Buffer.from('<script>alert(1)</script>').toString('base64')}`;
  for (const photo of [fake, 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', 'https://example.com/a.jpg', 'not a photo']) {
    const r = await k.api('POST', '/api/services', { cookie, body: svcBody({ name: 'Bad', photo }) });
    assert.equal(r.status, 400, `${photo.slice(0, 30)} should be refused`);
  }
});

test('adding a photo needs a login; looking at one does not', async () => {
  const r = await k.api('POST', '/api/services', { body: svcBody({ name: 'Anon', photo: JPEG }) });
  assert.equal(r.status, 401);
});
