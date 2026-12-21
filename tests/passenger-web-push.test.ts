import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { generateVAPIDKeys } from 'web-push';
import { getPublicPushKey, sendBookingPush, validateBrowserPushSubscription, validateExpoPushToken } from '../server/passenger-web-push.js';

const browserKey = generateVAPIDKeys().publicKey;
const subscription = {
  endpoint: 'https://web.push.apple.com/sample-device-token',
  keys: { p256dh: browserKey, auth: randomBytes(16).toString('base64url') },
};

test('passenger delivery accepts browser subscription keys on mobile push service origins only', () => {
  for (const endpoint of [subscription.endpoint, 'https://fcm.googleapis.com/fcm/send/abc:token',
    'https://fcm.googleapis.com/wp/token', 'https://updates.push.services.mozilla.com/wpush/v2/token']) {
    const raw = { ...subscription, endpoint, expirationTime: null, extra: true };
    assert.deepEqual(validateBrowserPushSubscription(raw), { endpoint, keys: subscription.keys });
  }
  for (const endpoint of ['https://example.org/push/xyz', 'http://web.push.apple.com/token',
    'https://web.push.apple.com:444/token', 'https://web.push.apple.com.example.org/token',
    'https://somepush.apple.com/token', 'https://fcm.googleapis.com/other/path',
    'https://web.push.apple.com@localhost/token', 'https://user@web.push.apple.com/token',
    'https://web.push.apple.com/token#fragment', 'https://127.0.0.1/token', subscription.endpoint + ' ']) {
    assert.equal(validateBrowserPushSubscription({ ...subscription, endpoint }), null);
  }
  // Length and encoding alone are insufficient: the uncompressed point must lie on P-256.
  const invalidPoint = Buffer.alloc(65);
  invalidPoint[0] = 4;
  for (const keys of [null, {}, { ...subscription.keys, p256dh: invalidPoint.toString('base64url') },
    { ...subscription.keys, p256dh: 'short' }, { ...subscription.keys, auth: subscription.keys.auth + '=' }]) {
    assert.equal(validateBrowserPushSubscription({ ...subscription, keys }), null);
  }
});

test('passenger VAPID configuration matches public and private keys; provider results preserve retryable subscriptions', async t => {
  const oldPublic = process.env.PASSENGER_VAPID_PUBLIC_KEY;
  const oldPrivate = process.env.PASSENGER_VAPID_PRIVATE_KEY;
  t.after(() => {
    if (oldPublic === undefined) delete process.env.PASSENGER_VAPID_PUBLIC_KEY;
    else process.env.PASSENGER_VAPID_PUBLIC_KEY = oldPublic;
    if (oldPrivate === undefined) delete process.env.PASSENGER_VAPID_PRIVATE_KEY;
    else process.env.PASSENGER_VAPID_PRIVATE_KEY = oldPrivate;
  });
  let status = 201;
  const fetch = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, subscription.endpoint);
    assert.equal(init.method, 'POST');
    assert.equal(init.redirect, 'manual');
    const headers = new Headers(init.headers);
    assert.equal(headers.get('content-encoding'), 'aes128gcm');
    assert.match(headers.get('authorization') ?? '', /^vapid t=/);
    assert.ok(init.body instanceof Uint8Array);
    assert.ok(init.body.length > 86);
    if (!status) throw new Error('Push service unavailable');
    return new Response(null, { status });
  });
  const decision = { bookingId: 42, decision: 'confirmed' as const };
  const pair = generateVAPIDKeys();
  delete process.env.PASSENGER_VAPID_PRIVATE_KEY;
  process.env.PASSENGER_VAPID_PUBLIC_KEY = pair.publicKey;
  assert.equal(getPublicPushKey(), null);
  assert.equal(await sendBookingPush(subscription, decision), 'retry');
  process.env.PASSENGER_VAPID_PRIVATE_KEY = generateVAPIDKeys().privateKey;
  assert.equal(getPublicPushKey(), null);
  process.env.PASSENGER_VAPID_PRIVATE_KEY = pair.privateKey;
  assert.equal(getPublicPushKey(), pair.publicKey);
  assert.equal(await sendBookingPush({ ...subscription, endpoint: 'https://example.org/token' }, decision), 'invalid');
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(await sendBookingPush(subscription, decision), 'sent');
  for (status of [404, 410]) assert.equal(await sendBookingPush(subscription, decision), 'gone');
  for (status of [0, 307, 401, 403, 429, 503]) assert.equal(await sendBookingPush(subscription, decision), 'retry');
});

test('native Expo push validates token format and delivers booking decisions via Expo Push API', async t => {
  const validToken = 'ExponentPushToken[abcdefghijklmnop123456]';
  assert.equal(validateExpoPushToken(validToken), validToken);
  assert.equal(validateExpoPushToken('ExpoPushToken[1234567890abcdef_.-]'), 'ExpoPushToken[1234567890abcdef_.-]');
  for (const bad of [null, '', 'ExponentPushToken[short]', 'https://fcm.googleapis.com/fcm/send/abc', 'ExponentPushToken[bad space]']) {
    assert.equal(validateExpoPushToken(bad), null);
  }

  let responseFactory: () => Response = () => new Response(JSON.stringify({ data: { status: 'ok', id: 'ticket-1' } }), { status: 200 });
  const fetch = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://exp.host/--/api/v2/push/send');
    assert.equal(init.method, 'POST');
    const parsed = JSON.parse(String(init.body));
    assert.equal(parsed.to, validToken);
    assert.equal(parsed.channelId, 'bookings');
    assert.deepEqual(parsed.data, { bookingId: 77, decision: 'confirmed' });
    return responseFactory();
  });

  const expoSub = { endpoint: validToken, keys: { p256dh: 'expo', auth: 'expo' } };
  assert.equal(await sendBookingPush({ ...expoSub, endpoint: 'bad-token' }, { bookingId: 77, decision: 'confirmed' }), 'invalid');
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(
    await sendBookingPush(expoSub, { bookingId: 77, decision: 'confirmed' }, { date: '2026-12-22', time: '13:00', direction: 'gori-tbilisi' }),
    'sent',
  );
  const lastBody = JSON.parse(String(fetch.mock.calls.at(-1)?.arguments[1]?.body));
  assert.equal(lastBody.title, 'ჯავშანი დადასტურდა · Green Taxi');
  assert.match(lastBody.body, /№77.*გორი → თბილისი.*22\/12, 13:00/);

  responseFactory = () => new Response(JSON.stringify({ data: { status: 'error', details: { error: 'DeviceNotRegistered' } } }), { status: 200 });
  assert.equal(await sendBookingPush(expoSub, { bookingId: 77, decision: 'confirmed' }), 'gone');

  responseFactory = () => new Response(null, { status: 503 });
  assert.equal(await sendBookingPush(expoSub, { bookingId: 77, decision: 'confirmed' }), 'retry');
});
