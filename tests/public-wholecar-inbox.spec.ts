import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { addDays, today, type Booking, type DriverSchedule, type TripCapacity } from '../src/api';
import { operatorSessionPath } from './helpers/operator-session';

const employee = { login: 'browser_test', name: 'სატესტო თანამშრომელი', password: 'test-only-local-password-123' };
const travelDate = () => addDays(today(), 1);
let admin: APIRequestContext;
let customer: APIRequestContext;
const bookings: number[] = [];
const changedDrivers = new Set<number>();

async function drivers(): Promise<DriverSchedule> {
  const response = await admin.get(`/api/admin/drivers/schedule?direction=gori-tbilisi&date=${travelDate()}`);
  expect(response.ok()).toBeTruthy(); return response.json();
}
async function capacity(): Promise<TripCapacity> {
  const response = await admin.get(`/api/admin/trips/capacity?direction=gori-tbilisi&date=${travelDate()}&time=09:30`);
  expect(response.ok()).toBeTruthy(); return response.json();
}
async function stored(id: number): Promise<Booking> {
  const response = await admin.get(`/api/admin/bookings?scope=all`);
  expect(response.ok()).toBeTruthy();
  const booking = (await response.json() as { bookings: Booking[] }).bookings.find(row => row.id === id);
  expect(booking).toBeTruthy(); return booking!;
}
async function open(page: Page) {
  await page.context().addCookies((await admin.storageState()).cookies);
  await page.goto('/admin');
  await page.locator('[data-website-bookings-trigger]').first().click();
  await expect(page.locator('[data-website-bookings-dialog]')).toBeVisible();
}

test.beforeAll(async ({ playwright, baseURL }, info) => {
  const state = operatorSessionPath(info.config.metadata.fixtureDatabasePath);
  admin = await playwright.request.newContext({ baseURL, ...(existsSync(state) ? { storageState: state } : {}) });
  const session = await (await admin.get('/api/auth/session')).json();
  if (!session.user) expect((await admin.post(session.needsSetup ? '/api/auth/setup' : '/api/auth/login', { data: employee })).ok()).toBeTruthy();
  customer = await playwright.request.newContext({ baseURL });
});
test.afterEach(async () => {
  for (const id of bookings.splice(0)) expect((await admin.post(`/api/admin/bookings/${id}/delete`)).ok()).toBeTruthy();
  for (const id of changedDrivers) {
    expect((await admin.patch(`/api/admin/drivers/${id}/day`, { data: { direction: 'gori-tbilisi', date: travelDate(), declined: false } })).ok()).toBeTruthy();
    const driver = (await drivers()).drivers.find(row => row.id === id)!;
    for (const time of driver.assignedTimes ?? (driver.assignedTime ? [driver.assignedTime] : [])) {
      const trip = await admin.get(`/api/admin/trips/capacity?direction=gori-tbilisi&date=${travelDate()}&time=${time}`);
      expect(trip.ok()).toBeTruthy();
      expect((await admin.post('/api/admin/trips/drivers', { data: {
        direction: 'gori-tbilisi', date: travelDate(), time, expectedRevision: (await trip.json() as TripCapacity).revision,
        action: 'remove', removeKey: `roster:${id}`,
      } })).ok()).toBeTruthy();
    }
  }
  changedDrivers.clear();
});
test.afterAll(async () => { await Promise.all([admin?.dispose(), customer?.dispose()]); });

test('a public whole-car request waits unassigned, can be edited, and reserves a real driver only after explicit confirmation', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  const driver = (await drivers()).drivers.find(row => !row.declined && !(row.assignedTimes?.length || row.assignedTime))!;
  expect(driver).toBeTruthy(); changedDrivers.add(driver.id);
  expect((await admin.patch(`/api/admin/drivers/${driver.id}/day`, { data: { direction: 'gori-tbilisi', date: travelDate(), declined: true } })).ok()).toBeTruthy();
  const before = await capacity();
  const created = await customer.post('/api/bookings', { headers: { 'Idempotency-Key': randomUUID() }, data: {
    phone: '555885101', seats: 0, bookingType: 'whole_car', direction: 'gori-tbilisi',
    requestedDate: travelDate(), requestedTime: '09:30', goriAddress: 'გორი, ახალი განაცხადის მისამართი', luggage: true, dog: false,
  } });
  expect(created.status()).toBe(201);
  const { id } = await created.json(); bookings.push(id);
  expect(await stored(id)).toMatchObject({ bookingType: 'whole_car', seats: 0, status: 'waiting', assignedVehicleKey: null, assignedVehicleName: null });
  expect((await capacity()).bookedSeats).toBe(before.bookedSeats);

  await open(page);
  const card = page.locator(`[data-website-booking-id="${id}"]`);
  const editor = page.locator('[data-website-booking-editor]');
  await expect(editor).toHaveCount(0);
  await expect(card.locator('[data-website-wholecar-pending]')).toContainText('მძღოლი ჯერ არ არის არჩეული.');
  await expect(card.locator('.website-booking-trip')).toContainText('მთლიანი მანქანა');
  await expect(card.locator('.website-booking-trip')).not.toContainText('0 ადგილი');
  await expect(card.locator('[data-website-booking-confirm]')).toBeDisabled();

  // Contact corrections can be saved before the operator chooses a car.
  await card.locator('[data-website-booking-edit]').click();
  await editor.getByLabel('ტელეფონის ნომერი', { exact: true }).fill('555885102');
  await editor.getByLabel('აყვანის მისამართი გორში', { exact: true }).fill('გორი, დაზუსტებული მისამართი 12');
  const saveResponse = page.waitForResponse(response => new URL(response.url()).pathname === `/api/admin/website-bookings/${id}` && response.request().method() === 'PATCH');
  await editor.locator('[data-website-booking-save]').click();
  expect((await saveResponse).status()).toBe(200);
  await expect(editor).toHaveCount(0);
  await expect(card.locator('[data-website-booking-confirm]')).toBeDisabled();
  expect(await stored(id)).toMatchObject({ phone: '555885102', goriAddress: 'გორი, დაზუსტებული მისამართი 12', seats: 0, assignedVehicleKey: null, status: 'waiting' });

  // Existing driver picker includes declined drivers and only records the
  // selection here; it must not activate the driver or reserve capacity yet.
  await card.locator('[data-website-booking-edit]').click();
  await editor.getByRole('button', { name: 'დანიშნული მანქანა', exact: true }).click();
  const picker = page.locator('[data-whole-car-dialog]');
  await picker.locator(`[data-whole-car-driver="roster:${driver.id}"]`).click();
  await picker.locator('[data-whole-car-activation-confirm]').click();
  await expect(picker).toHaveCount(0);
  const chosenResponse = page.waitForResponse(response => new URL(response.url()).pathname === `/api/admin/website-bookings/${id}` && response.request().method() === 'PATCH');
  await editor.locator('[data-website-booking-save]').click();
  expect((await chosenResponse).status()).toBe(200);
  await expect(editor).toHaveCount(0);
  await expect(card.locator('[data-website-wholecar-pending]')).toHaveCount(0);
  await expect(card.locator('[data-website-booking-confirm]')).toBeEnabled();
  expect(await stored(id)).toMatchObject({ seats: driver.capacity, assignedVehicleKey: `roster:${driver.id}`, status: 'waiting' });
  expect((await drivers()).drivers.find(row => row.id === driver.id)).toMatchObject({ declined: true, assignedTime: null });
  expect((await capacity()).drivers.some(row => row.driverId === driver.id)).toBe(false);

  const confirmation = page.waitForResponse(response => new URL(response.url()).pathname === `/api/admin/website-bookings/${id}/confirm` && response.request().method() === 'POST');
  await card.locator('[data-website-booking-confirm]').click();
  expect((await confirmation).status()).toBe(200);
  await expect(card).toHaveCount(0);
  expect(await stored(id)).toMatchObject({ status: 'confirmed', seats: driver.capacity, assignedVehicleKey: `roster:${driver.id}`, assignedDate: travelDate(), assignedTime: '09:30' });
  expect((await drivers()).drivers.find(row => row.id === driver.id)).toMatchObject({ declined: false, assignedTimes: ['09:30'] });
  expect((await capacity()).drivers.find(row => row.driverId === driver.id)).toMatchObject({ reservedBookingId: id, freeSeats: 0 });
  expect(errors).toEqual([]);
});
