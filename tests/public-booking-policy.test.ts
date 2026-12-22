import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import pg from 'pg';
import { createDatabase, postgresPoolOptions } from '../server/database.js';
import { createApp } from '../server/index.js';

const DAY = '2030-01-02';
const times = ['07:00', '09:30', '13:00', '13:01', '14:00', '20:00'];
const mutationKey = () => ({ 'Idempotency-Key': randomUUID() });

async function fixture() {
  const directory = mkdtempSync(join(tmpdir(), 'greentaxi-public-policy-'));
  let pool: pg.Pool | undefined, schema: string | undefined, databaseUrl = '';
  if (process.env.TEST_DATABASE_URL) {
    schema = `public_policy_${randomBytes(8).toString('hex')}`;
    pool = new pg.Pool(postgresPoolOptions(process.env.TEST_DATABASE_URL));
    await pool.query(`CREATE SCHEMA "${schema}"`);
    const url = new URL(process.env.TEST_DATABASE_URL);
    url.searchParams.set('options', `-c search_path=${schema}`);
    databaseUrl = url.toString();
  }
  const db = await createDatabase({ dbPath: join(directory, 'test.sqlite'), databaseUrl, production: false });
  let currentTime = new Date('2030-01-01T04:00:00Z'); // 08:00 in Georgia.
  const service = await createApp({ database: db, production: false, now: () => currentTime, deferPhoneMigration: false });
  const server = await new Promise<Server>(resolve => { const listener = service.app.listen(0, '127.0.0.1', () => resolve(listener)); });
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}/api`;
  let cookie = '';
  async function request(path: string, method = 'GET', data?: unknown, headers: Record<string, string> = {}, authenticated = true) {
    const response = await fetch(base + path, { method,
      headers: { ...(data === undefined ? {} : { 'Content-Type': 'application/json' }), ...(authenticated && cookie ? { Cookie: cookie } : {}), ...headers },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    return { status: response.status, data: await response.json() as any };
  }
  async function ok(path: string, method = 'GET', data?: unknown, headers: Record<string, string> = {}) {
    const result = await request(path, method, data, headers);
    assert.ok(result.status >= 200 && result.status < 300, `${method} ${path}: ${result.status} ${result.data.error ?? ''}`);
    return result.data;
  }
  const setup = await fetch(base + '/auth/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Public policy fixture', login: 'public_policy', password: 'public-policy-fixture-password' }) });
  assert.equal(setup.status, 201); cookie = setup.headers.get('set-cookie')!.split(';')[0];
  for (const date of ['2030-01-01', DAY, '2030-01-03']) await ok('/admin/schedule/date', 'PUT', { direction: 'gori-tbilisi', date, times });
  return { ...service, db, request, ok,
    setNow: (value: string) => { currentTime = new Date(value); },
    async close() {
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      await service.close();
      if (pool && schema) { await pool.query(`DROP SCHEMA "${schema}" CASCADE`); await pool.end(); }
      rmSync(directory, { recursive: true, force: true });
    },
  };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;
async function isolated(operation: (f: Fixture) => Promise<void>) { const f = await fixture(); try { await operation(f); } finally { await f.close(); } }
function input(extra: Record<string, unknown> = {}) {
  return { phone: '555981001', seats: 1, direction: 'gori-tbilisi', requestedDate: DAY, requestedTime: '09:30', goriAddress: 'გორი, სატესტო მისამართი 15', ...extra };
}
async function submit(f: Fixture, extra: Record<string, unknown> = {}, headers = mutationKey()) { return f.request('/bookings', 'POST', input(extra), headers, false); }
async function stored(f: Fixture, id: number) { return f.ok(`/admin/website-bookings/${id}`); }

test('public slots expose server Tbilisi days and open tomorrow afternoon exactly when that day begins', async () => {
  await isolated(async f => {
    f.setNow('2030-01-01T19:59:59.000Z');
    const config = await f.ok('/public/config');
    assert.deepEqual(config.bookingWindow, { today: '2030-01-01', tomorrow: DAY, serverNow: '2030-01-01T19:59:59.000Z', tomorrowMaxTime: '13:00' });
    const tomorrow = await f.ok(`/public/slots?direction=gori-tbilisi&date=${DAY}`);
    assert.deepEqual(tomorrow.slots.map((slot: any) => slot.time), ['07:00', '09:30', '13:00']);
    assert.deepEqual(tomorrow.bookingWindow, config.bookingWindow);
    assert.equal((await f.ok('/public/slots?direction=gori-tbilisi&date=2030-01-01')).slots.length, 0);
    f.setNow('2030-01-01T20:00:00.000Z');
    const opened = await f.ok(`/public/slots?direction=gori-tbilisi&date=${DAY}`);
    assert.equal(opened.bookingWindow.today, DAY); assert.equal(opened.bookingWindow.tomorrow, '2030-01-03');
    assert.deepEqual(opened.slots.map((slot: any) => slot.time), times);
    assert.deepEqual((await f.ok('/public/slots?direction=gori-tbilisi&date=2030-01-03')).slots.map((slot: any) => slot.time), ['07:00', '09:30', '13:00']);
    assert.equal((await f.request('/public/slots?direction=tbilisi-gori&date=2030-01-02')).data.code, 'PUBLIC_DIRECTION_UNAVAILABLE');
    assert.equal((await f.request('/public/slots?direction=gori-tbilisi&date=2030-01-01')).data.code, 'PUBLIC_DATE_UNAVAILABLE');
    assert.equal((await f.request('/public/slots?direction=gori-tbilisi&date=2030-01-04')).data.code, 'PUBLIC_DATE_UNAVAILABLE');
  });
});

test('new public submissions enforce direction, two days and inclusive 13:00 while accepting unnamed passengers and one to eight seats', async () => {
  await isolated(async f => {
    const accepted = await submit(f, { requestedTime: '13:00', seats: 8 }); assert.equal(accepted.status, 201);
    const row = await stored(f, accepted.data.id);
    assert.equal(row.name, ''); assert.equal(row.seats, 8); assert.equal(row.status, 'waiting');
    assert.equal(row.assignedDate, null); assert.equal(row.assignedTime, null);
    assert.equal((await submit(f, { requestedDate: '2030-01-01', requestedTime: '14:00' })).status, 201);
    for (const [extra, code] of [
      [{ direction: 'tbilisi-gori' }, 'PUBLIC_DIRECTION_UNAVAILABLE'],
      [{ requestedDate: '2029-12-31' }, 'PUBLIC_DATE_UNAVAILABLE'],
      [{ requestedDate: '2030-01-03' }, 'PUBLIC_DATE_UNAVAILABLE'],
      [{ requestedTime: '13:01' }, 'PUBLIC_TIME_UNAVAILABLE'],
      [{ requestedTime: '20:00' }, 'PUBLIC_TIME_UNAVAILABLE'],
      [{ requestedDate: '2030-01-01', requestedTime: '07:00' }, 'SLOT_PAST'],
    ] as const) {
      const result = await submit(f, extra); assert.equal(result.status, 400); assert.equal(result.data.code, code);
    }
    for (const extra of [{ seats: 0 }, { seats: 9 }, { seats: 1.5 }, { name: 123 }, { luggage: 'true' }, { dog: 1 }, { bookingType: 'unknown' }]) {
      assert.equal((await submit(f, extra)).status, 400);
    }
    // Operator scheduling remains available in both directions on other dates.
    assert.equal((await f.request('/admin/schedule?direction=tbilisi-gori&date=2030-01-20')).status, 200);
  });
});

test('public services persist parcel zero seats and unassigned whole-car requests without exposing drivers or reserving capacity', async () => {
  await isolated(async f => {
    await f.ok('/admin/drivers/1/phone', 'PATCH', { phone: '555981099' });
    const before = await f.ok(`/admin/trips/capacity?direction=gori-tbilisi&date=${DAY}&time=09:30`);
    for (const bookingType of ['passenger', 'parcel', 'whole_car']) {
      const submitted = await submit(f, { bookingType, seats: 8, luggage: true, dog: true, callerPhone: '555981088', seatPreference: 'front' });
      assert.equal(submitted.status, 201);
      const row = await stored(f, submitted.data.id);
      assert.equal(row.bookingType, bookingType); assert.equal(row.seats, bookingType === 'passenger' ? 8 : 0);
      assert.equal(row.luggage, true); assert.equal(row.dog, true);
      assert.equal(row.callerPhone, null); assert.equal(row.seatPreference, null);
      assert.equal(row.assignedVehicleKey, null); assert.equal(row.assignedVehicleName, null);
      assert.equal(row.status, 'waiting'); assert.equal(row.assignedDate, null);
    }
    for (const extra of [{ assignedVehicleKey: 'roster:1' }, { assignedVehicleName: 'Private driver' }, { expectedVehicleRevision: 'a'.repeat(64) }]) {
      const result = await submit(f, { bookingType: 'whole_car', ...extra });
      assert.equal(result.status, 400); assert.equal(result.data.code, 'PUBLIC_VEHICLE_SELECTION_UNAVAILABLE');
    }
    const after = await f.ok(`/admin/trips/capacity?direction=gori-tbilisi&date=${DAY}&time=09:30`);
    assert.equal(after.bookedSeats, before.bookedSeats); assert.equal(after.revision, before.revision);
    assert.equal((await f.db.prepare('SELECT COUNT(*) AS count FROM driver_trip_assignments').get())!.count, 0);
    assert.equal((await f.db.prepare('SELECT COUNT(*) AS count FROM passenger_profiles').get())!.count, 0);
    for (const path of ['/public/config', `/public/slots?direction=gori-tbilisi&date=${DAY}`]) {
      const output = JSON.stringify(await f.ok(path));
      assert.equal(output.includes('555981099'), false); assert.equal(output.includes('roster:'), false);
    }
  });
});

test('an unassigned public whole-car request can be edited but needs a real car before confirmation and reserves its actual capacity', async () => {
  await isolated(async f => {
    const created = await submit(f, { bookingType: 'whole_car', seats: 0 }); assert.equal(created.status, 201);
    let row = await stored(f, created.data.id);
    const unassigned = await f.request(`/admin/website-bookings/${row.id}/confirm`, 'POST', { expectedUpdatedAt: row.updatedAt }, mutationKey());
    assert.equal(unassigned.status, 400); assert.equal(unassigned.data.code, 'VEHICLE_REQUIRED');
    const generic = await f.request(`/admin/bookings/${row.id}/confirm`, 'POST', { date: DAY, time: '09:30' }, mutationKey());
    assert.equal(generic.status, 400); assert.equal(generic.data.code, 'VEHICLE_REQUIRED');
    row = await f.ok(`/admin/website-bookings/${row.id}`, 'PATCH', { expectedUpdatedAt: row.updatedAt, phone: '555981002', goriAddress: 'გორი, შეცვლილი მისამართი 16', assignedVehicleKey: null }, mutationKey());
    assert.equal(row.seats, 0); assert.equal(row.assignedVehicleKey, null);
    const car = (await f.ok(`/admin/trips/whole-car-options?direction=gori-tbilisi&date=${DAY}&time=09:30`)).drivers[0];
    assert.ok(car);
    row = await f.ok(`/admin/website-bookings/${row.id}`, 'PATCH', { expectedUpdatedAt: row.updatedAt, assignedVehicleKey: car.key, expectedVehicleRevision: car.revision }, mutationKey());
    assert.equal(row.seats, car.capacity); assert.equal(row.status, 'waiting');
    assert.equal((await f.db.prepare('SELECT COUNT(*) AS count FROM driver_trip_assignments').get())!.count, 0);
    row = await f.ok(`/admin/website-bookings/${row.id}`, 'PATCH', { expectedUpdatedAt: row.updatedAt, assignedVehicleKey: null }, mutationKey());
    assert.equal(row.seats, 0); assert.equal(row.assignedVehicleKey, null); assert.equal(row.assignedVehicleName, null);
    row = await f.ok(`/admin/website-bookings/${row.id}`, 'PATCH', { expectedUpdatedAt: row.updatedAt, assignedVehicleKey: car.key, expectedVehicleRevision: car.revision }, mutationKey());
    const confirmed = await f.ok(`/admin/website-bookings/${row.id}/confirm`, 'POST', { expectedUpdatedAt: row.updatedAt, expectedVehicleRevision: car.revision }, mutationKey());
    assert.equal(confirmed.status, 'confirmed'); assert.equal(confirmed.seats, car.capacity); assert.equal(confirmed.assignedVehicleKey, car.key);
    const capacity = await f.ok(`/admin/trips/capacity?direction=gori-tbilisi&date=${DAY}&time=09:30`);
    assert.equal(capacity.drivers.find((driver: any) => driver.key === car.key)?.reservedBookingId, row.id);
    assert.equal(capacity.bookedSeats, car.capacity);
  });
});

test('idempotent public retries survive a later day and rejected tomorrow afternoon requests become valid at midnight', async () => {
  await isolated(async f => {
    f.setNow('2030-01-01T19:59:59Z');
    const acceptedKey = mutationKey();
    const first = await submit(f, { requestedTime: '13:00' }, acceptedKey); assert.equal(first.status, 201);
    const afternoonKey = mutationKey();
    assert.equal((await submit(f, { requestedTime: '14:00' }, afternoonKey)).data.code, 'PUBLIC_TIME_UNAVAILABLE');
    f.setNow('2030-01-01T20:00:00Z');
    const opened = await submit(f, { requestedTime: '14:00' }, afternoonKey); assert.equal(opened.status, 201);
    f.setNow('2030-01-02T20:00:00Z');
    assert.equal((await submit(f, { requestedTime: '13:00' })).data.code, 'PUBLIC_DATE_UNAVAILABLE');
    const replay = await submit(f, { requestedTime: '13:00' }, acceptedKey);
    assert.equal(replay.status, 201); assert.equal(replay.data.id, first.data.id);
    assert.equal((await f.db.prepare('SELECT COUNT(*) AS count FROM bookings').get())!.count, 2);
  });
});

test('public slots hide fully booked departures once drivers are assigned and report remaining seats', async () => {
  await isolated(async f => {
    // Assign one 7-seat roster driver (id 1 = რეზო, 7 seats) to 09:30 on DAY.
    const cap0 = await f.ok(`/admin/trips/capacity?direction=gori-tbilisi&date=${DAY}&time=09:30`);
    await f.ok('/admin/trips/drivers', 'POST', {
      direction: 'gori-tbilisi', date: DAY, time: '09:30', action: 'add', driverIds: [1], expectedRevision: cap0.revision,
    });
    // Unassigned 13:00 stays open; assigned 09:30 reports 7 free seats and 1 free whole car.
    const before = await f.ok(`/public/slots?direction=gori-tbilisi&date=${DAY}`);
    const slot0930 = before.slots.find((s: any) => s.time === '09:30');
    const slot1300 = before.slots.find((s: any) => s.time === '13:00');
    assert.ok(slot0930); assert.ok(slot1300);
    assert.equal(slot0930.totalSeats, 7); assert.equal(slot0930.freeSeats, 7); assert.equal(slot0930.freeWholeCars, 1);
    assert.equal(slot1300.totalSeats, undefined);

    // Waiting (unconfirmed) public bookings must not consume public availability.
    await submit(f, { requestedTime: '09:30', seats: 4 });
    const withWaiting = (await f.ok(`/public/slots?direction=gori-tbilisi&date=${DAY}`)).slots.find((s: any) => s.time === '09:30');
    assert.equal(withWaiting.freeSeats, 7);

    // Confirm 5 seats: 09:30 stays visible with 2 free seats and 0 free whole cars.
    const five = await f.ok('/admin/bookings', 'POST', {
      direction: 'gori-tbilisi', requestedDate: DAY, requestedTime: '09:30', seats: 5,
      phone: '555981111', goriAddress: 'გორი, ადგილის ტესტი 1',
    });
    const partial = (await f.ok(`/public/slots?direction=gori-tbilisi&date=${DAY}`)).slots.find((s: any) => s.time === '09:30');
    assert.equal(partial.totalSeats, 7); assert.equal(partial.freeSeats, 2); assert.equal(partial.freeWholeCars, 0);

    // Confirm 2 more seats (7/7 full): 09:30 disappears from public slots while 13:00 stays visible.
    const two = await f.ok('/admin/bookings', 'POST', {
      direction: 'gori-tbilisi', requestedDate: DAY, requestedTime: '09:30', seats: 2,
      phone: '555981112', goriAddress: 'გორი, ადგილის ტესტი 2',
    });
    const full = await f.ok(`/public/slots?direction=gori-tbilisi&date=${DAY}`);
    assert.equal(full.slots.some((s: any) => s.time === '09:30'), false);
    assert.equal(full.slots.some((s: any) => s.time === '13:00'), true);

    // Cancelling/deleting the 2-seat booking re-opens 09:30 with 2 free seats.
    await f.ok(`/admin/bookings/${two.id}/delete`, 'POST');
    const reopened = (await f.ok(`/public/slots?direction=gori-tbilisi&date=${DAY}`)).slots.find((s: any) => s.time === '09:30');
    assert.ok(reopened); assert.equal(reopened.freeSeats, 2);

    // A whole-car reservation filling the only car on 13:00 also hides 13:00.
    const wholeReq = await submit(f, { requestedTime: '13:00', bookingType: 'whole_car', seats: 0 });
    const wholeRow = await stored(f, wholeReq.data.id);
    const car = (await f.ok(`/admin/trips/whole-car-options?direction=gori-tbilisi&date=${DAY}&time=13:00`)).drivers[0];
    const edited = await f.ok(`/admin/website-bookings/${wholeRow.id}`, 'PATCH', {
      expectedUpdatedAt: wholeRow.updatedAt, assignedVehicleKey: car.key, expectedVehicleRevision: car.revision,
    }, mutationKey());
    await f.ok(`/admin/website-bookings/${wholeRow.id}/confirm`, 'POST', {
      expectedUpdatedAt: edited.updatedAt, expectedVehicleRevision: car.revision,
    }, mutationKey());
    const afterWholeCar = await f.ok(`/public/slots?direction=gori-tbilisi&date=${DAY}`);
    assert.equal(afterWholeCar.slots.some((s: any) => s.time === '13:00'), false);
    assert.ok(five.id > 0);
  });
});
