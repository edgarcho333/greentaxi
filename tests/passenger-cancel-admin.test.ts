import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createDatabase } from '../server/database.js';
import { createApp } from '../server/index.js';

const DAY = '2030-01-02';
const key = () => ({ 'Idempotency-Key': randomUUID() });

test('passenger cancellation surfaces prominently in admin incoming-counts and deleted list with cancelledByPassenger flag', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'greentaxi-cancel-admin-'));
  const db = await createDatabase({ dbPath: join(directory, 'test.sqlite'), production: false });
  const clock = new Date('2030-01-02T04:00:00Z'); // 08:00 Tbilisi
  const service = await createApp({ database: db, production: false, now: () => clock, deferPhoneMigration: false });
  const server = await new Promise<Server>(resolve => {
    const listener = service.app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}/api`;
  let cookie = '';

  async function req(path: string, method = 'GET', data?: unknown, headers: Record<string, string> = {}, staff = true) {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(staff && cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    return { status: response.status, data: await response.json() as any, headers: response.headers };
  }

  try {
    const setup = await req('/auth/setup', 'POST', { login: 'operator', name: 'Operator', password: 'operator-password-123' });
    assert.equal(setup.status, 201);
    cookie = setup.headers.get('set-cookie')!.split(';')[0];

    await req('/admin/schedule/date', 'PUT', { direction: 'gori-tbilisi', date: DAY, times: ['11:00', '14:00'] });

    // 1. Passenger books from app/public API
    const booked = await req('/bookings', 'POST', {
      phone: '555112233',
      seats: 2,
      direction: 'gori-tbilisi',
      requestedDate: DAY,
      requestedTime: '14:00',
      goriAddress: 'სტალინის 15',
    }, key(), false);
    assert.equal(booked.status, 201);
    const bookingId = booked.data.id;
    const token = new URL(booked.data.managementUrl, 'https://green-taxi.ge').hash.slice(1);
    assert.ok(token.length > 10);

    // 2. Staff confirms the booking
    const confirmed = await req(`/admin/bookings/${bookingId}/confirm`, 'POST', { date: DAY, time: '14:00' }, key());
    assert.equal(confirmed.status, 200);

    // Before cancellation: no passenger cancellations
    const countsBefore = await req('/admin/incoming-counts');
    assert.equal(countsBefore.status, 200);
    assert.equal(countsBefore.data.lastPassengerCancelId ?? null, null);
    assert.deepEqual(countsBefore.data.recentPassengerCancellations ?? [], []);

    // 3. Passenger cancels confirmed booking (>1h before departure)
    const cancelled = await req(`/public/bookings/${bookingId}/cancel`, 'POST', {}, { Authorization: `Bearer ${token}` }, false);
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.data.booking.status, 'cancelled');

    // 4. Admin incoming-counts immediately surfaces the cancellation with full details
    const countsAfter = await req('/admin/incoming-counts');
    assert.equal(countsAfter.status, 200);
    assert.ok(typeof countsAfter.data.lastPassengerCancelId === 'number' && countsAfter.data.lastPassengerCancelId > 0);
    assert.equal(countsAfter.data.recentPassengerCancellations.length, 1);
    const alert = countsAfter.data.recentPassengerCancellations[0];
    assert.equal(alert.bookingId, bookingId);
    assert.equal(alert.phone, '555112233');
    assert.equal(alert.date, DAY);
    assert.equal(alert.time, '14:00');
    assert.equal(alert.seats, 2);
    assert.equal(alert.previousStatus, 'confirmed');
    assert.equal(alert.goriAddress, 'სტალინის 15');

    // 5. Admin deleted list marks booking with cancelledByPassenger: true; scheduled list no longer has it
    const scheduled = await req('/admin/bookings?scope=scheduled');
    assert.equal(scheduled.data.bookings.some((b: any) => b.id === bookingId), false);
    const deleted = await req('/admin/bookings?scope=deleted');
    const deletedRow = deleted.data.bookings.find((b: any) => b.id === bookingId);
    assert.ok(deletedRow);
    assert.equal(deletedRow.cancelledByPassenger, true);

    // 6. Staff-deleted booking does NOT get cancelledByPassenger: true or appear in recentPassengerCancellations
    const staffCreated = await req('/admin/bookings', 'POST', {
      phone: '555998877',
      seats: 1,
      direction: 'gori-tbilisi',
      requestedDate: DAY,
      requestedTime: '11:00',
      goriAddress: 'ჭავჭავაძის 2',
    }, key());
    assert.equal(staffCreated.status, 201);
    const staffDel = await req(`/admin/bookings/${staffCreated.data.id}/delete`, 'POST', {}, key());
    assert.equal(staffDel.status, 200);
    const deleted2 = await req('/admin/bookings?scope=deleted');
    const staffDeletedRow = deleted2.data.bookings.find((b: any) => b.id === staffCreated.data.id);
    assert.ok(staffDeletedRow);
    assert.notEqual(staffDeletedRow.cancelledByPassenger, true);

    // 7. Restoring the passenger-cancelled booking removes it from recentPassengerCancellations
    const restored = await req(`/admin/bookings/${bookingId}/restore`, 'POST', { date: DAY, time: '14:00' }, key());
    assert.equal(restored.status, 200);
    const countsRestored = await req('/admin/incoming-counts');
    assert.deepEqual(countsRestored.data.recentPassengerCancellations, []);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await service.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
