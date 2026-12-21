import assert from 'node:assert/strict';
import { createECDH, createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import pg from 'pg';
import { createDatabase, postgresPoolOptions, type Database } from '../server/database.js';
import { createApp } from '../server/index.js';
import { drainPassengerPush } from '../server/passenger-push-queue.js';
import { sendPassengerReminders } from '../server/passenger-reminders.js';
import type { PassengerReminder } from '../server/passenger-web-push.js';
import type { sendBookingPush } from '../server/passenger-web-push.js';

const DAY = '2030-01-02';
const key = () => ({ 'Idempotency-Key': randomUUID() });
type Owner = { id: number; token: string; managementUrl: string };

async function fixture(deliverPush?: typeof sendBookingPush, deliverReminder?: (token: string, reminder: PassengerReminder) => Promise<string>) {
  const directory = mkdtempSync(join(tmpdir(), 'greentaxi-public-management-'));
  let pool: pg.Pool | undefined, schema: string | undefined, databaseUrl = '';
  if (process.env.TEST_DATABASE_URL) {
    schema = `public_management_${randomBytes(8).toString('hex')}`;
    pool = new pg.Pool(postgresPoolOptions(process.env.TEST_DATABASE_URL));
    await pool.query(`CREATE SCHEMA "${schema}"`);
    const url = new URL(process.env.TEST_DATABASE_URL);
    url.searchParams.set('options', `-c search_path=${schema}`);
    databaseUrl = url.toString();
  }
  const db = await createDatabase({ dbPath: join(directory, 'test.sqlite'), databaseUrl, production: false });
  let clock = new Date('2030-01-01T04:00:00Z');
  let transactions = 0;
  const measured: Database = { prepare: sql => db.prepare(sql), exec: sql => db.exec(sql), close: () => db.close(),
    transaction: async operation => { transactions++; return db.transaction(operation); },
  };
  const service = await createApp({ deliverPush, deliverReminder, database: measured, production: false, now: () => clock, deferPhoneMigration: false });
  const server = await new Promise<Server>(resolve => { const listener = service.app.listen(0, '127.0.0.1', () => resolve(listener)); });
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}/api`;
  let cookie = '';
  async function request(path: string, method = 'GET', data?: unknown, headers: Record<string, string> = {}, staff = true) {
    const response = await fetch(base + path, { method,
      headers: { ...(data === undefined ? {} : { 'Content-Type': 'application/json' }), ...(staff && cookie ? { Cookie: cookie } : {}), ...headers },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    return { status: response.status, data: await response.json() as any, headers: response.headers };
  }
  async function ok(path: string, method = 'GET', data?: unknown, headers: Record<string, string> = {}) {
    const response = await request(path, method, data, headers);
    assert.ok(response.status >= 200 && response.status < 300, `${method} ${path}: ${response.status} ${response.data.error ?? ''}`);
    return response.data;
  }
  const setup = await request('/auth/setup', 'POST', { login: 'public_management', name: 'Public management fixture', password: 'public-management-fixture-password' });
  assert.equal(setup.status, 201); cookie = setup.headers.get('set-cookie')!.split(';')[0];
  for (const date of [DAY, '2030-01-03']) await ok('/admin/schedule/date', 'PUT', { direction: 'gori-tbilisi', date, times: ['09:30', '13:00', '14:00'] });
  return { ...service, db, request, ok,
    setNow: (value: string) => { clock = new Date(value); },
    resetTransactions: () => { transactions = 0; }, transactionCount: () => transactions,
    async close() {
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); await service.close();
      if (pool && schema) { await pool.query(`DROP SCHEMA "${schema}" CASCADE`); await pool.end(); }
      rmSync(directory, { recursive: true, force: true });
    },
  };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;
async function isolated(operation: (f: Fixture) => Promise<void>) { const f = await fixture(); try { await operation(f); } finally { await f.close(); } }
const payload = (extra: Record<string, unknown> = {}) => ({ phone: '555982001', seats: 2, direction: 'gori-tbilisi', requestedDate: DAY, requestedTime: '09:30', goriAddress: 'გორი, მფლობელის მისამართი 8', ...extra });
async function create(f: Fixture, extra: Record<string, unknown> = {}, headers = key()): Promise<Owner> {
  const response = await f.request('/bookings', 'POST', payload(extra), headers, false); assert.equal(response.status, 201);
  const url = new URL(response.data.managementUrl, 'https://green-taxi.ge');
  assert.equal(url.origin, 'https://green-taxi.ge'); assert.equal(url.pathname, `/booking/${response.data.id}`); assert.equal(url.search, '');
  assert.match(url.hash.slice(1), /^gtbooking_[A-Za-z0-9_-]{43}$/);
  return { id: response.data.id, managementUrl: response.data.managementUrl, token: url.hash.slice(1) };
}
async function manage(f: Fixture, owner: Owner, method = 'GET') {
  return f.request(`/public/bookings/${owner.id}${method === 'POST' ? '/cancel' : ''}`, method, method === 'POST' ? {} : undefined, { Authorization: `Bearer ${owner.token}` }, false);
}
async function row(f: Fixture, owner: Owner) { return f.ok(`/admin/website-bookings/${owner.id}`); }
async function confirm(f: Fixture, owner: Owner, time = '09:30') {
  return f.ok(`/admin/bookings/${owner.id}/confirm`, 'POST', { date: DAY, time }, key());
}

test('private creation links replay exactly, store their access hash and expose only the owning booking', async () => {
  await isolated(async f => {
    const headers = key(); const owner = await create(f, { luggage: true, dog: true }, headers);
    const replay = await f.request('/bookings', 'POST', payload({ luggage: true, dog: true }), headers, false);
    assert.equal(replay.status, 201); assert.equal(replay.data.id, owner.id);
    assert.ok(replay.data.managementUrl === owner.managementUrl, 'A delivery retry keeps the same private capability');
    const access = await f.db.prepare('SELECT * FROM public_booking_access WHERE booking_id=?').get(owner.id);
    assert.equal(access!.token_hash, createHash('sha256').update(owner.token).digest('hex'));
    assert.equal(JSON.stringify(access).includes(owner.token), false);
    const receipt = await f.db.prepare("SELECT response FROM idempotency WHERE scope='public-booking' AND key=?").get(headers['Idempotency-Key']);
    // The protected original delivery receipt intentionally retains the link.
    assert.ok(JSON.parse(receipt!.response).managementUrl === owner.managementUrl);
    const snapshot = await manage(f, owner); assert.equal(snapshot.status, 200);
    assert.match(snapshot.headers.get('cache-control') ?? '', /no-store/);
    assert.deepEqual(Object.keys(snapshot.data.booking).sort(), ['id', 'phone', 'direction', 'bookingType', 'seats', 'luggage', 'dog', 'goriAddress', 'pickupStopName', 'didubeName', 'didubeAddress', 'date', 'time', 'status'].sort());
    assert.equal(snapshot.data.booking.phone, '555982001'); assert.equal(snapshot.data.booking.luggage, true);
    assert.equal(snapshot.data.cancellation.allowed, true); assert.equal(snapshot.data.cancellation.deadline, null);
    assert.equal(snapshot.data.officePhone, '597038080');
    assert.equal(JSON.stringify(snapshot.data).includes(owner.token), false);
    assert.equal((await f.request('/public/bookings?phone=555982001', 'GET', undefined, {}, false)).status, 404);
  });
});

test('missing, malformed, cross-booking and unknown capabilities neither reveal data nor acquire the global booking transaction', async () => {
  await isolated(async f => {
    const first = await create(f); const second = await create(f); assert.ok(first.token !== second.token);
    const employee = await f.ok('/admin/bookings', 'POST', payload({ name: 'Private staff booking', phone: '555982002' }));
    const before = await f.db.prepare('SELECT id,phone,status,deleted_at,updated_at FROM bookings ORDER BY id').all();
    const audits = (await f.db.prepare('SELECT COUNT(*) AS count FROM audit_log').get())!.count;
    f.resetTransactions();
    for (const [id, authorization] of [
      [first.id, undefined], [first.id, 'Bearer invalid'], [second.id, `Bearer ${first.token}`],
      [employee.id, `Bearer ${first.token}`], [99999999, `Bearer ${first.token}`],
      ['0', `Bearer ${first.token}`], ['2147483648', `Bearer ${first.token}`],
    ] as const) for (const method of ['GET', 'POST']) {
      const result = await f.request(`/public/bookings/${id}${method === 'POST' ? '/cancel' : ''}`, method, method === 'POST' ? {} : undefined,
        authorization ? { Authorization: authorization } : {}, false);
      assert.equal(result.status, 404); assert.equal(result.data.code, 'BOOKING_ACCESS_INVALID');
      assert.deepEqual(Object.keys(result.data).sort(), ['code', 'error']);
    }
    assert.equal(f.transactionCount(), 0);
    assert.deepEqual(await f.db.prepare('SELECT id,phone,status,deleted_at,updated_at FROM bookings ORDER BY id').all(), before);
    assert.equal((await f.db.prepare('SELECT COUNT(*) AS count FROM audit_log').get())!.count, audits);
  });
});

test('waiting requests can be cancelled in the last second or after their requested departure and repeated cancellation stays idempotent', async () => {
  await isolated(async f => {
    const first = await create(f); const second = await create(f);
    f.setNow('2030-01-02T05:29:59Z');
    const cancelled = await manage(f, first, 'POST'); assert.equal(cancelled.status, 200); assert.equal(cancelled.data.booking.status, 'cancelled');
    const saved = await f.db.prepare('SELECT * FROM bookings WHERE id=?').get(first.id);
    f.setNow('2030-01-03T20:00:00Z');
    assert.equal((await manage(f, second)).data.cancellation.allowed, true);
    assert.equal((await manage(f, second, 'POST')).status, 200);
    const replay = await manage(f, first, 'POST'); assert.equal(replay.status, 200); assert.equal(replay.data.booking.status, 'cancelled');
    assert.equal(replay.data.cancellation.reason, 'ALREADY_CANCELLED');
    assert.deepEqual(await f.db.prepare('SELECT * FROM bookings WHERE id=?').get(first.id), saved);
    assert.equal((await f.db.prepare("SELECT COUNT(*) AS count FROM audit_log WHERE booking_id=? AND action='public.cancel'").get(first.id))!.count, 1);
    const audit = await f.db.prepare("SELECT details FROM audit_log WHERE booking_id=? AND action='public.cancel'").get(first.id);
    assert.equal(audit!.details.includes(first.token), false);
  });
});

test('confirmed cancellation permits exactly sixty minutes and blocks fifty-nine minutes fifty-nine seconds without a write', async () => {
  await isolated(async f => {
    const exact = await create(f); const late = await create(f); await confirm(f, exact); await confirm(f, late);
    f.setNow('2030-01-02T04:30:00Z');
    const snapshot = await manage(f, exact); assert.equal(snapshot.data.cancellation.allowed, true);
    assert.equal(snapshot.data.cancellation.deadline, '2030-01-02T04:30:00.000Z');
    assert.equal((await manage(f, exact, 'POST')).status, 200);
    f.setNow('2030-01-02T04:30:01Z');
    const before = await f.db.prepare('SELECT * FROM bookings WHERE id=?').get(late.id);
    const unavailable = await manage(f, late); assert.equal(unavailable.data.cancellation.allowed, false); assert.equal(unavailable.data.cancellation.reason, 'DEPARTURE_TOO_CLOSE');
    const rejected = await manage(f, late, 'POST'); assert.equal(rejected.status, 409); assert.equal(rejected.data.code, 'DEPARTURE_TOO_CLOSE');
    assert.deepEqual(await f.db.prepare('SELECT * FROM bookings WHERE id=?').get(late.id), before);
    assert.equal((await f.db.prepare("SELECT COUNT(*) AS count FROM audit_log WHERE booking_id=? AND action='public.cancel'").get(late.id))!.count, 0);
    f.setNow('2030-01-04T04:30:00Z');
    assert.equal((await manage(f, exact, 'POST')).status, 200);
  });
});

test('management uses the current assigned date and hour after staff confirmation and movement', async () => {
  await isolated(async f => {
    const owner = await create(f); await confirm(f, owner, '14:00');
    f.setNow('2030-01-02T08:00:00Z'); // Noon; the original request at09:30 has passed.
    let snapshot = (await manage(f, owner)).data;
    assert.equal(snapshot.booking.time, '14:00'); assert.equal(snapshot.cancellation.allowed, true);
    assert.equal(snapshot.cancellation.deadline, '2030-01-02T09:00:00.000Z');
    await f.ok(`/admin/bookings/${owner.id}/move`, 'POST', { date: DAY, time: '13:00' });
    snapshot = (await manage(f, owner)).data;
    assert.equal(snapshot.booking.time, '13:00'); assert.equal(snapshot.cancellation.allowed, true);
    f.setNow('2030-01-02T08:00:01Z');
    assert.equal((await manage(f, owner, 'POST')).status, 409);
    assert.equal((await f.db.prepare('SELECT deleted_at FROM bookings WHERE id=?').get(owner.id))!.deleted_at, null);
  });
});

test('public cancellation leaves an unassigned whole-car request empty and releases a confirmed real vehicle reservation', async () => {
  await isolated(async f => {
    const pending = await create(f, { bookingType: 'whole_car', seats: 0 });
    assert.equal((await manage(f, pending, 'POST')).status, 200);
    assert.equal((await f.db.prepare('SELECT COUNT(*) AS count FROM driver_trip_assignments').get())!.count, 0);
    const assigned = await create(f, { bookingType: 'whole_car', seats: 0 });
    let request = await row(f, assigned);
    const car = (await f.ok(`/admin/trips/whole-car-options?direction=gori-tbilisi&date=${DAY}&time=09:30`)).drivers[0];
    request = await f.ok(`/admin/website-bookings/${assigned.id}`, 'PATCH', { expectedUpdatedAt: request.updatedAt, assignedVehicleKey: car.key, expectedVehicleRevision: car.revision }, key());
    await f.ok(`/admin/website-bookings/${assigned.id}/confirm`, 'POST', { expectedUpdatedAt: request.updatedAt, expectedVehicleRevision: car.revision }, key());
    const before = await f.ok(`/admin/trips/capacity?direction=gori-tbilisi&date=${DAY}&time=09:30`);
    assert.equal(before.bookedSeats, car.capacity);
    f.setNow('2030-01-02T04:30:00Z'); assert.equal((await manage(f, assigned, 'POST')).status, 200);
    const after = await f.ok(`/admin/trips/capacity?direction=gori-tbilisi&date=${DAY}&time=09:30`);
    assert.equal(after.bookedSeats, 0); assert.equal(after.drivers.find((driver: any) => driver.key === car.key)?.reservedBookingId, undefined);
    assert.equal((await f.db.prepare('SELECT COUNT(*) AS count FROM driver_trip_assignments').get())!.count, 1);
  });
});

test('public cancellation advances the version so a stale administrator cannot edit or confirm the cancelled request', async () => {
  await isolated(async f => {
    const owner = await create(f); const original = await row(f, owner);
    assert.equal((await manage(f, owner, 'POST')).status, 200);
    for (const [path, method, extra] of [[`/admin/website-bookings/${owner.id}`, 'PATCH', { phone: '555982003' }], [`/admin/website-bookings/${owner.id}/confirm`, 'POST', {}]] as const) {
      const response = await f.request(path, method, { expectedUpdatedAt: original.updatedAt, ...extra }, key());
      assert.equal(response.status, 409); assert.equal(response.data.code, 'BOOKING_CHANGED');
    }
    const cancelled = await f.db.prepare('SELECT * FROM bookings WHERE id=?').get(owner.id);
    assert.ok(cancelled!.updated_at > original.updatedAt); assert.equal(cancelled!.phone, original.phone); assert.ok(cancelled!.deleted_at);
  });
});

test('website creation high-water survives cancellation and restoration while the pending marker keeps its original meaning', async () => {
  await isolated(async f => {
    const first = await create(f); const latest = await create(f);
    await manage(f, first, 'POST'); await manage(f, latest, 'POST');
    let counts = await f.ok('/admin/incoming-counts');
    assert.equal(counts.website, 0); assert.equal(counts.lastWebsiteId, null); assert.equal(counts.lastCreatedWebsiteId, latest.id);
    await f.ok(`/admin/bookings/${first.id}/restore`, 'POST', {});
    counts = await f.ok('/admin/incoming-counts');
    assert.equal(counts.website, 1); assert.equal(counts.lastWebsiteId, first.id); assert.equal(counts.lastCreatedWebsiteId, latest.id);
  });
});

test('private push subscriptions are bounded per booking, replayable and only notify a committed staff decision', async () => {
  const vapid = createECDH('prime256v1');
  const original = [process.env.PASSENGER_VAPID_PUBLIC_KEY, process.env.PASSENGER_VAPID_PRIVATE_KEY];
  process.env.PASSENGER_VAPID_PUBLIC_KEY = vapid.generateKeys().toString('base64url');
  process.env.PASSENGER_VAPID_PRIVATE_KEY = Buffer.from(vapid.getPrivateKey().toString('hex').padStart(64, '0'), 'hex').toString('base64url');
  const sent: Array<{ bookingId: number; decision: string }> = [];
  const f = await fixture(async (_device, notification) => { sent.push(notification); return 'retry'; });
  try {
    const owner = await create(f), other = await create(f);
    const path = `/public/bookings/${owner.id}/push`;
    const headers = { Authorization: `Bearer ${owner.token}` };
    const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/test', keys: {
      auth: randomBytes(16).toString('base64url'), p256dh: createECDH('prime256v1').generateKeys().toString('base64url'),
    } };
    assert.equal((await f.request(path, 'PUT', subscription, { Authorization: `Bearer ${other.token}` })).status, 404);
    assert.equal((await f.request(path, 'PUT', {...subscription,endpoint:'https://green-taxi.ge/api/admin'}, headers)).status, 400);
    assert.equal((await f.request(path, 'PUT', subscription, headers)).status, 200);
    assert.equal((await f.request(path, 'PUT', subscription, headers)).status, 200);
    for (const suffix of [2, 3, 4]) await f.ok(path, 'PUT', {...subscription, endpoint: subscription.endpoint+suffix}, headers);
    assert.equal((await f.request(path, 'PUT', {...subscription,endpoint:subscription.endpoint+'5'}, headers)).data.code, 'DEVICE_LIMIT');
    const revoke = { endpoint: subscription.endpoint + '2' };
    assert.equal((await f.request(path, 'DELETE', revoke, { Authorization: `Bearer ${other.token}` })).status, 404);
    await f.ok(path, 'DELETE', revoke, headers);
    assert.deepEqual(await f.ok(path, 'DELETE', revoke, headers), { subscribed: false });
    await f.ok(path, 'PUT', { ...subscription, endpoint: subscription.endpoint+'5' }, headers);
    assert.equal(sent.length, 0);
    const item = await row(f, owner), decisionPath = `/admin/website-bookings/${owner.id}/reject`;
    const decisionKey = key(), decisionBody = {expectedUpdatedAt:item.updatedAt};
    await f.ok(decisionPath, 'POST', decisionBody, decisionKey);
    assert.equal((await f.request(path, 'PUT', subscription, headers)).data.code,'BOOKING_DECIDED');
    assert.deepEqual(sent, Array(4).fill({bookingId:owner.id,decision:'rejected'}));
    assert.equal((await manage(f, owner)).data.booking.staffDecision, 'rejected');
    await f.ok(decisionPath,'POST',decisionBody,decisionKey);
    assert.equal(sent.length,4);

    // Simultaneous workers claim a due delivery only once. Simulate a missing subscription for one browser.
    const delivered: string[] = [];
    const retryClock = () => new Date('2030-01-01T04:02:00Z');
    const deliver: typeof sendBookingPush = async device => {
      delivered.push(device.endpoint);
      return device.endpoint.endsWith('4') ? 'gone' : 'sent';
    };
    await Promise.all([drainPassengerPush(f.db, retryClock, deliver), drainPassengerPush(f.db, retryClock, deliver)]);
    assert.equal(new Set(delivered).size,4); assert.equal(delivered.length,4);
    assert.equal(await drainPassengerPush(f.db, retryClock, deliver),0);
    assert.equal((await f.db.prepare('SELECT COUNT(*) AS count FROM passenger_push_subscriptions WHERE booking_id=?').get(owner.id))!.count,3);
    await f.ok(`/admin/bookings/${owner.id}/restore`,'POST',{});
    assert.equal((await manage(f, owner)).data.booking.status, 'waiting');
    assert.equal((await manage(f, owner, 'POST')).data.booking.staffDecision, undefined);
    assert.equal((await manage(f, owner)).data.booking.staffDecision, undefined);
    assert.equal(await drainPassengerPush(f.db,retryClock,deliver),0);
    // A failed business transaction cannot leak a queued notification.
    const second = {...headers, Authorization:`Bearer ${other.token}`};
    await f.ok(`/public/bookings/${other.id}/push`, 'PUT', subscription, second);
    const stale = await f.request(`/admin/website-bookings/${other.id}/confirm`, 'POST', {expectedUpdatedAt:'2001-01-01T00:00:00.000Z'}, key());
    assert.equal(stale.status,409); assert.equal(sent.length,4);
    await confirm(f, other);
    assert.deepEqual(sent.at(-1),{bookingId:other.id,decision:'confirmed'});
    assert.equal((await f.request('/internal/passenger-push/drain','GET',undefined,{},false)).status,401);
  } finally {
    for (const [index,key] of ['PASSENGER_VAPID_PUBLIC_KEY','PASSENGER_VAPID_PRIVATE_KEY'].entries()) {
      if (original[index] === undefined) delete process.env[key];
      else process.env[key]=original[index];
    }
    await f.close();
  }
});

test('native mobile push subscriptions support Expo tokens, token rotation, opt-out and decision delivery', async () => {
  const delivered: Array<{ endpoint: string; bookingId: number; decision: string }> = [];
  const f = await fixture(async (device, notification) => {
    delivered.push({ endpoint: device.endpoint, ...notification });
    return 'sent';
  });
  try {
    const owner = await create(f), other = await create(f);
    const path = `/public/bookings/${owner.id}/native-push`;
    const headers = { Authorization: `Bearer ${owner.token}` };
    const t1 = 'ExponentPushToken[mobile_device_token_0001]';
    const t2 = 'ExponentPushToken[mobile_device_token_0002]';
    const t3 = 'ExponentPushToken[mobile_device_token_0003]';
    const t4 = 'ExponentPushToken[mobile_device_token_0004]';
    const t5 = 'ExponentPushToken[mobile_device_token_0005]';

    assert.equal((await f.request(path, 'PUT', { token: t1 }, { Authorization: `Bearer ${other.token}` })).status, 404);
    assert.equal((await f.request(path, 'PUT', { token: 'invalid-token' }, headers)).status, 400);
    assert.deepEqual(await f.ok(path, 'PUT', { token: t1, previousToken: null }, headers), { subscribed: true });
    // Rotating t1 -> t2 replaces the previous slot instead of consuming a second slot.
    assert.deepEqual(await f.ok(path, 'PUT', { token: t2, previousToken: t1 }, headers), { subscribed: true });
    for (const token of [t3, t4, t5]) await f.ok(path, 'PUT', { token }, headers);
    assert.equal((await f.request(path, 'PUT', { token: t1 }, headers)).data.code, 'DEVICE_LIMIT');

    // Opt-out deletes only the requested token.
    assert.equal((await f.request(path, 'DELETE', { token: t2 }, { Authorization: `Bearer ${other.token}` })).status, 404);
    assert.deepEqual(await f.ok(path, 'DELETE', { token: t2 }, headers), { subscribed: false });
    assert.equal(delivered.length, 0);

    // Confirming the booking delivers to the remaining 3 active Expo tokens.
    await confirm(f, owner);
    assert.equal(delivered.length, 3);
    assert.deepEqual(delivered.map(d => d.endpoint).sort(), [t3, t4, t5]);
    assert.ok(delivered.every(d => d.bookingId === owner.id && d.decision === 'confirmed'));
    assert.equal((await f.request(path, 'PUT', { token: t1 }, headers)).data.code, 'BOOKING_DECIDED');

    // Moving a confirmed public booking re-notifies the active Expo tokens with the updated schedule.
    await f.ok(`/admin/bookings/${owner.id}/move`, 'POST', { date: DAY, time: '14:00' });
    assert.equal(delivered.length, 6);
  } finally {
    await f.close();
  }
});

test('native app devices get one reminder an hour and one 15 minutes before a confirmed departure', async () => {
  const reminded: Array<{ token: string } & PassengerReminder> = [];
  let outcome = 'sent';
  const deliver = async (token: string, reminder: PassengerReminder) => { reminded.push({ token, ...reminder }); return outcome; };
  const f = await fixture(async () => 'sent', deliver);
  try {
    const owner = await create(f), waiting = await create(f), cancelled = await create(f);
    const t1 = 'ExponentPushToken[reminder_device_00001]', t2 = 'ExponentPushToken[reminder_device_00002]';
    const subscribe = (o: Owner, token: string) => f.ok(`/public/bookings/${o.id}/native-push`, 'PUT', { token }, { Authorization: `Bearer ${o.token}` });
    await subscribe(owner, t1); await subscribe(owner, t2); await subscribe(waiting, t1); await subscribe(cancelled, t1);
    await confirm(f, owner); await confirm(f, cancelled);
    await f.ok(`/public/bookings/${cancelled.id}/cancel`, 'POST', {}, { Authorization: `Bearer ${cancelled.token}` });
    // 09:30 Tbilisi is 05:30Z. Before the window nothing is sent; a waiting request never gets reminders.
    const at = (iso: string) => () => new Date(iso);
    assert.equal(await sendPassengerReminders(f.db, at('2030-01-02T04:29:00Z'), deliver), 0);
    // Concurrent instances send the hour reminder once per device.
    await Promise.all([sendPassengerReminders(f.db, at('2030-01-02T04:31:00Z'), deliver), sendPassengerReminders(f.db, at('2030-01-02T04:31:00Z'), deliver)]);
    assert.deepEqual(reminded.map(r => [r.token, r.bookingId, r.minutes, r.time]).sort(),
      [[t1, owner.id, 60, '09:30'], [t2, owner.id, 60, '09:30']]);
    assert.equal(await sendPassengerReminders(f.db, at('2030-01-02T04:40:00Z'), deliver), 0);
    // A failed delivery is retried while the window is open; a revoked device is removed.
    outcome = 'retry';
    assert.equal(await sendPassengerReminders(f.db, at('2030-01-02T05:16:00Z'), deliver), 0);
    outcome = 'sent';
    reminded.length = 0;
    assert.equal(await sendPassengerReminders(f.db, at('2030-01-02T05:17:00Z'), deliver), 2);
    assert.deepEqual(reminded.map(r => r.minutes), [15, 15]);
    assert.equal(await sendPassengerReminders(f.db, at('2030-01-02T05:20:00Z'), deliver), 0);
    // Moving the trip starts the reminders again for the new departure (14:00 Tbilisi is 10:00Z).
    await f.ok(`/admin/bookings/${owner.id}/move`, 'POST', { date: DAY, time: '14:00' });
    reminded.length = 0;
    outcome = 'gone';
    assert.equal(await sendPassengerReminders(f.db, at('2030-01-02T09:01:00Z'), deliver), 0);
    assert.equal(reminded.length, 2);
    assert.equal((await f.db.prepare('SELECT COUNT(*) AS count FROM passenger_push_subscriptions WHERE booking_id=?').get(owner.id))!.count, 0);
    // The phones' and admin polls deliver due reminders without a separate scheduler.
    const later = await create(f, { requestedTime: '13:00' });
    await f.ok(`/public/bookings/${later.id}/native-push`, 'PUT', { token: t1 }, { Authorization: `Bearer ${later.token}` });
    await confirm(f, later, '13:00');
    outcome = 'sent'; reminded.length = 0;
    f.setNow('2030-01-02T08:50:00Z');
    await f.ok('/admin/incoming-counts');
    assert.deepEqual(reminded.map(r => [r.bookingId, r.minutes]), [[later.id, 15]]);
  } finally {
    await f.close();
  }
});
