import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createDatabase } from '../server/database.js';
import { createApp } from '../server/index.js';
import type { PushBroadcastDeliver } from '../server/passenger-broadcast-push.js';
import type { BookingPushResult } from '../server/passenger-web-push.js';

async function fixture(deliverBroadcast?: PushBroadcastDeliver) {
  const directory = mkdtempSync(join(tmpdir(), 'greentaxi-broadcast-'));
  const db = await createDatabase({ dbPath: join(directory, 'test.sqlite'), production: false });
  const clock = new Date('2030-01-01T04:00:00Z');
  const service = await createApp({ deliverBroadcast, database: db, production: false, now: () => clock, deferPhoneMigration: false });
  const server = await new Promise<Server>(resolve => { const listener = service.app.listen(0, '127.0.0.1', () => resolve(listener)); });
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}/api`;
  let cookie = '';
  async function request(path: string, method = 'GET', data?: unknown, headers: Record<string, string> = {}, staff = true) {
    const response = await fetch(base + path, {
      method,
      headers: { ...(data === undefined ? {} : { 'Content-Type': 'application/json' }), ...(staff && cookie ? { Cookie: cookie } : {}), ...headers },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    return { status: response.status, data: await response.json() as any };
  }
  const setup = await fetch(base + '/auth/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login: 'broadcaster', name: 'ოპერატორი', password: 'broadcast-test-password' }),
  });
  assert.equal(setup.status, 201);
  cookie = setup.headers.get('set-cookie')!.split(';')[0];
  return {
    db, request,
    async close() {
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      await service.close();
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

test('push device registration, token rotation, opt-out and admin broadcast delivery work end to end', async () => {
  const batches: Array<{ tokens: readonly string[]; title: string; body: string }> = [];
  const t1 = 'ExponentPushToken[broadcastDeviceOne123456]';
  const t1Rotated = 'ExponentPushToken[broadcastDeviceOneNew789]';
  const t2Gone = 'ExponentPushToken[broadcastDeviceGone99999]';
  const t3FromBooking = 'ExponentPushToken[broadcastBookingTok44444]';

  const deliver: PushBroadcastDeliver = async (tokens, message) => {
    batches.push({ tokens: [...tokens], title: message.title, body: message.body });
    return tokens.map((token): BookingPushResult => token === t2Gone ? 'gone' : 'sent');
  };

  const f = await fixture(deliver);
  try {
    // Admin broadcast endpoints require staff authentication.
    assert.equal((await f.request('/admin/push/broadcast', 'GET', undefined, {}, false)).status, 401);
    assert.equal((await f.request('/admin/push/broadcast', 'POST', { title: 'Hi', body: 'World' }, {}, false)).status, 401);

    // Invalid token is rejected.
    assert.equal((await f.request('/public/push-devices', 'PUT', { token: 'bad-token' }, {}, false)).status, 400);

    // Register two devices and rotate the first token (device count stays 2, not 3).
    assert.equal((await f.request('/public/push-devices', 'PUT', { token: t1, platform: 'ios', locale: 'ka' }, {}, false)).status, 200);
    assert.equal((await f.request('/public/push-devices', 'PUT', { token: t1Rotated, previousToken: t1, platform: 'ios', locale: 'ka' }, {}, false)).status, 200);
    assert.equal((await f.request('/public/push-devices', 'PUT', { token: t2Gone, platform: 'android', locale: 'en' }, {}, false)).status, 200);

    // A booking native-push subscription also registers the device for broadcasts.
    const booking = await f.request('/bookings', 'POST', {
      direction: 'gori-tbilisi', requestedDate: '2030-01-02', requestedTime: '09:30', seats: 1,
      phone: '555990011', goriAddress: 'გორი, ტესტი 1',
    }, { 'Idempotency-Key': randomUUID() }, false);
    assert.equal(booking.status, 201);
    const [, bookingToken] = String(booking.data.managementUrl).split('#');
    const sub = await f.request(`/public/bookings/${booking.data.id}/native-push`, 'PUT', { token: t3FromBooking }, { Authorization: `Bearer ${bookingToken}` }, false);
    assert.equal(sub.status, 200);

    const summaryBefore = await f.request('/admin/push/broadcast');
    assert.equal(summaryBefore.status, 200);
    assert.equal(summaryBefore.data.deviceCount, 3);
    assert.equal(summaryBefore.data.recent.length, 0);

    // Validation rejects overly short title/body.
    assert.equal((await f.request('/admin/push/broadcast', 'POST', { title: 'A', body: 'ტესტი' })).status, 400);
    assert.equal((await f.request('/admin/push/broadcast', 'POST', { title: 'Green Taxi', body: 'X' })).status, 400);

    // Send a broadcast: 2 delivered, 1 stale (gone) automatically pruned.
    const sent = await f.request('/admin/push/broadcast', 'POST', {
      title: 'Green Taxi · სიახლე',
      body: 'ხვალ დილით 06:00-დან დამატებითი რეისები დაინიშნა.',
    });
    assert.equal(sent.status, 201);
    assert.equal(sent.data.broadcast.totalDevices, 3);
    assert.equal(sent.data.broadcast.sentCount, 2);
    assert.equal(sent.data.broadcast.removedCount, 1);
    assert.equal(sent.data.broadcast.failedCount, 0);
    assert.equal(sent.data.broadcast.createdByName, 'ოპერატორი');
    assert.equal(sent.data.deviceCount, 2);
    assert.equal(sent.data.recent.length, 1);
    assert.equal(batches.length, 1);
    assert.equal(batches[0].tokens.includes(t1), false);
    assert.equal(batches[0].tokens.includes(t1Rotated), true);
    assert.equal(batches[0].tokens.includes(t3FromBooking), true);

    // Explicit device opt-out removes it from future broadcasts.
    assert.equal((await f.request('/public/push-devices', 'DELETE', { token: t1Rotated }, {}, false)).status, 200);
    const afterOptOut = await f.request('/admin/push/broadcast');
    assert.equal(afterOptOut.data.deviceCount, 1);
  } finally {
    await f.close();
  }
});
