import { test as base, expect, type APIRequestContext, type Locator, type Page, type Response } from '@playwright/test';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import type { Booking, DriverSchedule, TripCapacity } from '../src/api';
import { createDatabase } from '../server/database';

// All specs share one disposable server. Reuse its employee if a worker restarts.
const EMPLOYEE = { login: 'browser_test', name: 'სატესტო თანამშრომელი', password: 'test-only-local-password-123' };
const test = base.extend<{ browserErrors: string[] }>({
  browserErrors: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await use(errors);
    expect(errors, 'Trip capacity controls should not throw browser runtime errors').toEqual([]);
  }, { auto: true }],
});
let adminApi: APIRequestContext;
let phoneSequence = 0;

test.beforeAll(async ({ playwright, baseURL }) => {
  adminApi = await playwright.request.newContext({ baseURL });
  const session = await adminApi.get('/api/auth/session');
  expect(session.ok()).toBeTruthy();
  const { needsSetup } = await session.json() as { needsSetup: boolean };
  const auth = await adminApi.post(needsSetup ? '/api/auth/setup' : '/api/auth/login', { data: EMPLOYEE });
  expect(auth.ok()).toBeTruthy();
});
test.afterAll(async () => { await adminApi?.dispose(); });

function tomorrow(): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tbilisi', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const part = (name: string) => parts.find(value => value.type === name)!.value;
  const day = new Date(`${part('year')}-${part('month')}-${part('day')}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

function capacityPanel(page: Page): Locator { return page.locator('.admin-trip-capacity'); }
function car(page: Page, key: string): Locator { return capacityPanel(page).locator(`[data-trip-driver="${key}"]`); }
function stat(page: Page, label: string): Locator {
  return capacityPanel(page).locator('.admin-trip-capacity-stat').filter({ hasText: label }).locator('strong');
}
async function capacity(date: string, time = '09:00'): Promise<TripCapacity> {
  const response = await adminApi.get(`/api/admin/trips/capacity?${new URLSearchParams({ direction: 'gori-tbilisi', date, time })}`);
  expect(response.ok()).toBeTruthy();
  return await response.json() as TripCapacity;
}
async function driverDay(date: string): Promise<DriverSchedule> {
  const response = await adminApi.get(`/api/admin/drivers/schedule?direction=gori-tbilisi&date=${date}`);
  expect(response.ok()).toBeTruthy();
  return await response.json() as DriverSchedule;
}
async function fixtureDay(date: string, times = ['09:00', '10:00']): Promise<TripCapacity> {
  const saved = await adminApi.put('/api/admin/schedule/date', { data: { direction: 'gori-tbilisi', date, times } });
  expect(saved.ok()).toBeTruthy();
  // Synthetic trip fixtures opt in to each car through the same revision-guarded
  // endpoint as operators. A daily queue alone must never create capacity.
  expect((await driverDay(date)).drivers.every(driver => driver.assignedTime === null)).toBeTruthy();
  await assignRoster(date, '09:00', 1);
  await assignRoster(date, '09:00', 2);
  const result = await capacity(date);
  expect(result.totalSeats).toBe(14);
  expect(result.drivers.map(driver => driver.driverId).sort((left, right) => left! - right!)).toEqual([1, 2]);
  return result;
}

async function assignRoster(date: string, time: string, id: number): Promise<TripCapacity> {
  const current = await capacity(date, time);
  const saved = await adminApi.post('/api/admin/trips/drivers', { data: {
    direction: 'gori-tbilisi', date, time, expectedRevision: current.revision,
    action: 'add', driver: { kind: 'roster', id },
  } });
  expect(saved.ok()).toBeTruthy();
  return await saved.json() as TripCapacity;
}

function fixtureDatabase() {
  const dbPath = test.info().config.metadata.fixtureDatabasePath;
  expect(typeof dbPath).toBe('string');
  expect(basename(dbPath)).toBe('greentaxi.sqlite');
  const directory = dirname(resolve(dbPath));
  expect(dirname(directory)).toBe(resolve(tmpdir()));
  expect(basename(directory)).toMatch(/^greentaxi-e2e-[^/]+$/);
  expect(dbPath).toBe(join(directory, 'greentaxi.sqlite'));
  const databaseUrl = process.env.E2E_DATABASE_URL;
  if (!databaseUrl) expect(existsSync(dbPath)).toBeTruthy();
  return createDatabase({ dbPath, databaseUrl, production: false });
}

async function seedTripSeats(date: string, seats: number[], options: { time?: string; differentRequestedDate?: boolean; wholeCarKey?: string } = {}): Promise<Booking[]> {
  const bookings: Booking[] = [];
  for (const count of seats) {
    const phone = `55586${String(++phoneSequence).padStart(4, '0')}`;
    const response = await adminApi.post('/api/admin/bookings', { data: {
      phone, seats: count, direction: 'gori-tbilisi', goriAddress: `ტესტის მისამართი ${phoneSequence}`,
      requestedDate: tomorrow(), requestedTime: '21:00',
    } });
    expect(response.ok()).toBeTruthy();
    bookings.push(await response.json() as Booking);
  }
  // Represent existing assigned trips on isolated synthetic days without changing
  // the two-day rule for ordinary employee booking forms.
  const reservedCar = options.wholeCarKey
    ? (await capacity(date, options.time ?? '09:00')).drivers.find(driver => driver.key === options.wholeCarKey)
    : null;
  if (options.wholeCarKey) expect(reservedCar).toBeTruthy();
  const database = await fixtureDatabase();
  try {
    for (const [index, booking] of bookings.entries()) {
      const requested = index === 0 && options.differentRequestedDate ? tomorrow() : date;
      const changed = await database.prepare("UPDATE bookings SET requested_date=?,requested_time=?,assigned_date=?,assigned_time=?,booking_type=?,assigned_vehicle_key=?,assigned_vehicle_name=? WHERE id=? AND status='confirmed' AND source='employee'")
        .run(requested, options.time ?? '09:00', date, options.time ?? '09:00', options.wholeCarKey ? 'whole_car' : 'passenger', options.wholeCarKey ?? null, reservedCar?.name ?? null, booking.id);
      expect(changed.changes).toBe(1);
    }
  } finally { await database.close(); }
  return bookings;
}

async function openTrip(page: Page, date: string, time = '09:00') {
  await page.context().addCookies((await adminApi.storageState()).cookies);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'ჯავშნები', exact: true })).toBeVisible();
  await page.getByLabel('აირჩიეთ სხვა თარიღი', { exact: true }).fill(date);
  await chooseTime(page, time);
  await expect(capacityPanel(page)).toHaveAttribute('data-trip-date', date);
  await expect(capacityPanel(page)).toHaveAttribute('data-trip-time', time);
}
async function chooseTime(page: Page, time: string) {
  await page.locator('.admin-time-strip').getByRole('button', { name: new RegExp(`^${time}\\s`) }).click();
}
function isDriverMutation(response: Response): boolean {
  return new URL(response.url()).pathname === '/api/admin/trips/drivers' && response.request().method() === 'POST';
}
async function expectCounts(page: Page, total: number, booked: number, free: number) {
  await expect(stat(page, 'სულ')).toHaveText(String(total));
  await expect(stat(page, 'დაკავებული')).toHaveText(String(booked));
  await expect(stat(page, 'თავისუფალი')).toHaveText(String(free));
}

async function manage(page: Page) {
  const toggle = capacityPanel(page).getByRole('button', { name: 'შეცვლა / მოხსნა', exact: true });
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}
function driverDialog(page: Page): Locator { return page.locator('[data-driver-dialog]'); }
async function openDriverPicker(page: Page) {
  await capacityPanel(page).getByRole('button', { name: 'მძღოლის მიბმა', exact: true }).click();
  await expect(driverDialog(page)).toBeVisible();
}
async function temporaryEditor(page: Page, name: string, seats: number, replaces?: string) {
  if (replaces) {
    await manage(page);
    await capacityPanel(page).getByRole('button', { name: `${replaces} — რეისის მძღოლის შეცვლა`, exact: true }).click();
  } else await openDriverPicker(page);
  await driverDialog(page).getByRole('button', { name: 'სხვა მძღოლი', exact: true }).click();
  await driverDialog(page).getByRole('textbox', { name: 'სხვა მძღოლის სახელი', exact: true }).fill(name);
  await driverDialog(page).getByRole('combobox', { name: 'სხვა მძღოლის ადგილები', exact: true }).selectOption(String(seats));
}
async function submitEditor(page: Page, action: 'add' | 'replace' = 'add'): Promise<TripCapacity> {
  const saved = page.waitForResponse(isDriverMutation);
  await driverDialog(page).getByRole('button', { name: action === 'replace' ? 'შეცვლა' : 'დამატება', exact: true }).click();
  const response = await saved;
  expect(response.ok()).toBeTruthy();
  return await response.json() as TripCapacity;
}
async function removeCar(page: Page, name: string): Promise<TripCapacity> {
  await manage(page);
  const saved = page.waitForResponse(isDriverMutation);
  await capacityPanel(page).getByRole('button', { name: `${name} — ამ რეისიდან მოხსნა`, exact: true }).click();
  const response = await saved;
  expect(response.ok()).toBeTruthy();
  return await response.json() as TripCapacity;
}

test('an operator can search the daily queue and assign five active drivers to one hour at once', async ({ page }) => {
  const date = '2040-06-13';
  expect((await adminApi.put('/api/admin/schedule/date', { data: {
    direction: 'gori-tbilisi', date, times: ['09:00', '10:00'],
  } })).ok()).toBeTruthy();
  const initial = await driverDay(date);
  expect(initial.drivers.every(driver => driver.assignedTime === null)).toBeTruthy();
  const absent = initial.drivers[1];
  expect((await adminApi.patch(`/api/admin/drivers/${absent.id}/day`, { data: {
    direction: 'gori-tbilisi', date, declined: true,
  } })).ok()).toBeTruthy();
  const expectedQueue = (await driverDay(date)).drivers.filter(driver => !driver.declined);
  await openTrip(page, date);
  await expectCounts(page, 0, 0, 0);
  const opener = capacityPanel(page).getByRole('button', { name: 'მძღოლის მიბმა', exact: true });
  const writes: number[][] = [];
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/admin/trips/drivers') {
      writes.push(request.postDataJSON().driverIds);
    }
  });
  await openDriverPicker(page);
  await expect(driverDialog(page)).toHaveRole('dialog');
  await expect(driverDialog(page)).toHaveAttribute('aria-modal', 'true');
  const choices = driverDialog(page).locator('[data-driver-choice]');
  await expect(choices).toHaveCount(expectedQueue.length);
  expect(await choices.evaluateAll(buttons => buttons.map(button => Number(button.getAttribute('data-driver-choice')))))
    .toEqual(expectedQueue.map(driver => driver.id));
  expect(await choices.evaluateAll(buttons => buttons.map(button => Number(button.getAttribute('data-driver-queue')))))
    .toEqual(expectedQueue.map(driver => driver.queuePosition));
  await expect(driverDialog(page).locator(`[data-driver-choice="${absent.id}"]`)).toHaveCount(0);
  await expect(choices.first()).toContainText(expectedQueue[0].name);
  const search = driverDialog(page).getByRole('searchbox', { name: 'მძღოლის ძებნა', exact: true });
  const submit = driverDialog(page).locator('[data-driver-add-selected]');
  await expect(submit).toBeDisabled();
  const controls = driverDialog(page).locator('button:visible:not(:disabled), input:visible:not(:disabled), select:visible:not(:disabled)');
  await controls.last().focus();
  await page.keyboard.press('Tab');
  await expect(controls.first()).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(controls.last()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(driverDialog(page)).toHaveCount(0);
  await expect(opener).toBeFocused();

  await openDriverPicker(page);
  const selected = expectedQueue.slice(0, 5);
  const choice = (id: number) => driverDialog(page).locator(`[data-driver-choice="${id}"]`);
  await choice(selected[0].id).click();
  await search.fill(selected[0].name);
  await driverDialog(page).getByRole('button', { name: 'მძღოლის არჩევის დახურვა', exact: true }).click();
  await openDriverPicker(page);
  await expect(search).toHaveValue('');
  await expect(submit).toBeDisabled();
  await expect(choice(selected[0].id)).toHaveAttribute('aria-pressed', 'false');
  for (const driver of [...selected].reverse()) {
    await search.fill(driver.name);
    await choice(driver.id).click();
    await expect(choice(driver.id)).toHaveAttribute('aria-pressed', 'true');
  }
  await choice(selected[0].id).click();
  await expect(choice(selected[0].id)).toHaveAttribute('aria-pressed', 'false');
  await choice(selected[0].id).click();
  await search.fill('no-such-driver-in-queue');
  await expect(choices).toHaveCount(0);
  await expect(submit).toContainText('5');
  await expect(submit).toBeEnabled();
  expect(writes).toEqual([]);
  const saved = page.waitForResponse(isDriverMutation);
  await submit.click();
  expect((await saved).ok()).toBeTruthy();
  await expect(driverDialog(page)).toHaveCount(0);
  expect(writes).toEqual([selected.map(driver => driver.id)]);
  const seats = selected.reduce((sum, driver) => sum + driver.capacity, 0);
  await expectCounts(page, seats, 0, seats);
  await openDriverPicker(page);
  await expect(submit).toBeDisabled();
  for (const driver of selected) await expect(choice(driver.id)).toBeDisabled();
  await page.keyboard.press('Escape');
  const after = await driverDay(date);
  expect(after.drivers.filter(driver => driver.assignedTime !== null).map(driver => driver.id)).toEqual(selected.map(driver => driver.id));
  expect((await capacity(date, '10:00')).drivers).toEqual([]);
  expect((await driverDay('2040-06-14')).drivers.every(driver => driver.assignedTime === null)).toBeTruthy();
  await page.reload();
  await page.getByLabel('აირჩიეთ სხვა თარიღი', { exact: true }).fill(date);
  await chooseTime(page, '09:00');
  await expectCounts(page, seats, 0, seats);
  const phoneOwner = expectedQueue[5];
  const phonePath = `/api/admin/drivers/${phoneOwner.id}/phone`;
  expect((await adminApi.patch(phonePath, { data: { phone: '599860045' } })).ok()).toBeTruthy();
  try {
    await openTrip(page, date);
    await openDriverPicker(page);
    await search.fill('+995 (599) 86-00-45');
    await expect(choices).toHaveCount(1);
    await expect(choice(phoneOwner.id)).toBeVisible();
    await search.fill('86 00 45');
    await expect(choices).toHaveCount(1);
    await expect(choice(phoneOwner.id)).toBeVisible();
  } finally {
    expect((await adminApi.patch(phonePath, { data: { phone: phoneOwner.phone ?? null } })).ok()).toBeTruthy();
  }
});

test('one driver can be added to multiple hours and removal or replacement changes only the selected trip', async ({ page }) => {
  const date = '2040-06-14';
  await fixtureDay(date);
  await assignRoster(date, '10:00', 3);
  const driver = (await driverDay(date)).drivers.find(driver => driver.id === 3)!;
  const first = (await driverDay(date)).drivers.find(driver => driver.id === 1)!;
  await openTrip(page, date);
  let writes = 0;
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/api/admin/trips/drivers' && request.method() === 'POST') writes++;
  });
  await openDriverPicker(page);
  await expect(driverDialog(page).locator('[data-driver-choice="3"]')).toContainText('10:00');
  await page.screenshot({ path: '/tmp/greentaxi-multi-hour-picker.png' });
  const saved = page.waitForResponse(isDriverMutation);
  await driverDialog(page).locator('[data-driver-choice="3"]').click();
  await driverDialog(page).locator('[data-driver-add-selected]').click();
  expect((await saved).ok()).toBeTruthy();
  await expect(driverDialog(page)).toHaveCount(0);
  expect(writes).toBe(1);
  await expectCounts(page, 22, 0, 22);
  expect((await capacity(date, '10:00')).drivers.map(driver => driver.driverId)).toEqual([3]);
  expect((await driverDay(date)).drivers.find(driver => driver.id === 3)?.assignedTimes).toEqual(['09:00', '10:00']);

  await removeCar(page, driver.name);
  await expectCounts(page, 14, 0, 14);
  expect((await capacity(date, '10:00')).drivers.map(driver => driver.driverId)).toEqual([3]);
  expect((await driverDay(date)).drivers.find(driver => driver.id === 3)?.assignedTimes).toEqual(['10:00']);

  await manage(page);
  await capacityPanel(page).getByRole('button', { name: `${first.name} — რეისის მძღოლის შეცვლა`, exact: true }).click();
  await expect(driverDialog(page).locator('[data-driver-add-selected]')).toHaveCount(0);
  await driverDialog(page).getByRole('searchbox', { name: 'მძღოლის ძებნა', exact: true }).fill(driver.name);
  const replaced = page.waitForResponse(isDriverMutation);
  await driverDialog(page).locator('[data-driver-choice="3"]').click();
  expect((await replaced).ok()).toBeTruthy();
  await expect(driverDialog(page)).toHaveCount(0);
  expect((await capacity(date, '09:00')).drivers.map(driver => driver.driverId).sort()).toEqual([2, 3]);
  expect((await capacity(date, '10:00')).drivers.map(driver => driver.driverId)).toEqual([3]);
  expect((await driverDay(date)).drivers.find(driver => driver.id === 1)?.assignedTimes).toEqual([]);
  expect((await driverDay(date)).drivers.find(driver => driver.id === 3)?.assignedTimes).toEqual(['09:00', '10:00']);
});

test('a whole-car reservation protects its assigned driver until the booking is cancelled', async ({ page }) => {
  const date = '2040-06-15';
  await fixtureDay(date);
  const [reserved] = await seedTripSeats(date, [7], { wholeCarKey: 'roster:1' });
  await openTrip(page, date);
  await expectCounts(page, 14, 7, 7);
  await manage(page);
  const replace = capacityPanel(page).getByRole('button', { name: 'რეზო — რეისის მძღოლის შეცვლა', exact: true });
  const remove = capacityPanel(page).getByRole('button', { name: 'რეზო — ამ რეისიდან მოხსნა', exact: true });
  await expect(replace).toBeDisabled();
  await expect(remove).toBeDisabled();
  expect((await capacity(date)).drivers.find(driver => driver.key === 'roster:1')?.reservedBookingId).toBe(reserved.id);
  expect((await adminApi.post(`/api/admin/bookings/${reserved.id}/delete`)).ok()).toBeTruthy();
  await openTrip(page, date);
  await expectCounts(page, 14, 0, 14);
  await manage(page);
  await expect(replace).toBeEnabled();
  await expect(remove).toBeEnabled();
  await removeCar(page, 'რეზო');
  await expectCounts(page, 7, 0, 7);
});

test('two seven-seat cars show ten occupied seats as seven plus three and exclude waiting/deleted orders', async ({ page }) => {
  const date = '2040-06-01';
  await fixtureDay(date);
  await seedTripSeats(date, [8, 2], { differentRequestedDate: true });
  const [deleted] = await seedTripSeats(date, [8]);
  expect((await adminApi.post(`/api/admin/bookings/${deleted.id}/delete`)).ok()).toBeTruthy();
  const publicDate = tomorrow();
  const publicSlots = await adminApi.get(`/api/public/slots?direction=gori-tbilisi&date=${publicDate}`);
  expect(publicSlots.ok()).toBeTruthy();
  const { slots } = await publicSlots.json() as { slots: { time: string }[] };
  expect(slots.length).toBeGreaterThan(0);
  const waiting = await adminApi.post('/api/bookings', { headers: { 'Idempotency-Key': crypto.randomUUID() }, data: {
    name: 'დასადასტურებელი სატესტო მგზავრი', phone: '555860099', seats: 4,
    direction: 'gori-tbilisi', goriAddress: 'ტესტის მისამართი 99', requestedDate: publicDate, requestedTime: slots[0].time,
  } });
  expect(waiting.status()).toBe(201);
  const { id } = await waiting.json() as { id: number };
  const database = await fixtureDatabase();
  try {
    const changed = await database.prepare("UPDATE bookings SET requested_date=?,requested_time=? WHERE id=? AND status='waiting' AND source='public'").run(date, '09:00', id);
    expect(changed.changes).toBe(1);
  } finally { await database.close(); }
  await openTrip(page, date);
  await expectCounts(page, 14, 10, 4);
  const actual = await capacity(date);
  expect(actual).toMatchObject({ bookingCount: 2, bookedSeats: 10, totalSeats: 14, freeSeats: 4, uncoveredSeats: 0 });
  for (const [index, driver] of actual.drivers.entries()) {
    const card = car(page, driver.key);
    await expect(card.getByRole('img', { name: `${driver.name}: ${index === 0 ? 7 : 3} დაკავებული, ${index === 0 ? 0 : 4} თავისუფალი ადგილი`, exact: true })).toBeVisible();
    await expect(card.locator('.admin-trip-capacity-seat')).toHaveCount(7);
    await expect(card.locator('.admin-trip-capacity-seat.filled')).toHaveCount(index === 0 ? 7 : 3);
    await expect(card).toHaveClass(index === 0 ? /\bfull\b/ : /admin-trip-capacity-car/);
  }
  await expect(capacityPanel(page).locator('[data-driver-uncovered]')).toHaveCount(0);
});

test('capacity counts every assigned seat while the operator pages and searches the orders', async ({ page }) => {
  const date = '2040-06-02';
  await fixtureDay(date);
  const bookings = await seedTripSeats(date, Array.from({ length: 16 }, (_, index) => index % 4 + 1));
  await openTrip(page, date);
  await expectCounts(page, 14, 40, 0);
  await expect(capacityPanel(page).locator('[data-trip-uncovered]')).toHaveText('26');
  await expect(page.locator('.admin-booking-table tbody tr[data-booking-id]')).toHaveCount(15);
  await page.getByRole('button', { name: 'შემდეგი გვერდი', exact: true }).click();
  await expect(page.locator('.admin-booking-table tbody tr[data-booking-id]')).toHaveCount(1);
  await expectCounts(page, 14, 40, 0);
  const searched = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === '/api/admin/bookings' && url.searchParams.get('search') === bookings[0].phone;
  });
  await page.getByRole('textbox', { name: 'მგზავრის სახელი ან ტელეფონი', exact: true }).fill(bookings[0].phone);
  expect((await searched).ok()).toBeTruthy();
  await expect(page.locator('.admin-booking-table tbody tr[data-booking-id]')).toHaveCount(1);
  await expect(page.locator(`tr[data-booking-id="${bookings[0].id}"]`)).toBeVisible();
  await expectCounts(page, 14, 40, 0);
  await expect(capacityPanel(page).locator('[data-trip-uncovered]')).toHaveText('26');
  await expect(car(page, 'roster:1').locator('.admin-trip-capacity-seat.filled')).toHaveCount(7);
  await expect(car(page, 'roster:2').locator('.admin-trip-capacity-seat.filled')).toHaveCount(7);
});

test('removing a car exposes uncovered seats, and a temporary replacement stays on this trip only', async ({ page }) => {
  const date = '2040-06-03';
  const nextDate = '2040-06-04';
  await fixtureDay(date);
  const tomorrowQueue = await driverDay(nextDate);
  await seedTripSeats(date, [8, 2]);
  await openTrip(page, date);
  const removed = await removeCar(page, 'რეზო');
  expect(removed).toMatchObject({ totalSeats: 7, bookedSeats: 10, freeSeats: 0, uncoveredSeats: 3 });
  await expectCounts(page, 7, 10, 0);
  await expect(capacityPanel(page).locator('[data-trip-uncovered]')).toHaveText('3');
  const uncovered = capacityPanel(page).locator('[data-driver-uncovered]');
  await expect(uncovered.locator('.admin-trip-capacity-seat')).toHaveCount(3);
  await expect(uncovered.locator('.admin-trip-capacity-seat.filled')).toHaveCount(0);
  const rezo = (await driverDay(date)).drivers.find(driver => driver.id === 1)!;
  expect(rezo).toMatchObject({ declined: false, assignmentMode: 'manual', assignedTime: null });

  await temporaryEditor(page, 'სატესტო შემცვლელი', 8);
  const added = await submitEditor(page);
  const temporary = added.drivers.find(driver => driver.kind === 'temporary')!;
  expect(temporary).toMatchObject({ name: 'სატესტო შემცვლელი', capacity: 8, filledSeats: 3, freeSeats: 5 });
  await expectCounts(page, 15, 10, 5);
  await expect(car(page, temporary.key)).toContainText('სატესტო შემცვლელი');
  await expect(capacityPanel(page).locator('[data-trip-uncovered]')).toHaveCount(0);
  await page.reload();
  await page.getByLabel('აირჩიეთ სხვა თარიღი', { exact: true }).fill(date);
  await chooseTime(page, '09:00');
  await expectCounts(page, 15, 10, 5);
  await expect(car(page, temporary.key)).toBeVisible();

  await temporaryEditor(page, 'მეორე სატესტო შემცვლელი', 6, 'სატესტო შემცვლელი');
  const replaced = await submitEditor(page, 'replace');
  expect(replaced.drivers.filter(driver => driver.kind === 'temporary')).toHaveLength(1);
  expect(replaced.drivers.find(driver => driver.kind === 'temporary')).toMatchObject({ name: 'მეორე სატესტო შემცვლელი', capacity: 6 });
  await expectCounts(page, 13, 10, 3);
  await expect(car(page, temporary.key)).toHaveCount(0);
  expect((await capacity(date, '10:00')).drivers.some(driver => driver.kind === 'temporary')).toBe(false);
  expect(await driverDay(nextDate)).toEqual(tomorrowQueue);
  expect((await driverDay(date)).drivers).toHaveLength(43);
});

test('replacing a roster driver preserves other manual departures and leaves removed car unassigned', async ({ page }) => {
  const date = '2040-06-05';
  const saved = await adminApi.put('/api/admin/schedule/date', { data: { direction: 'gori-tbilisi', date, times: ['09:00', '10:00', '11:00'] } });
  expect(saved.ok()).toBeTruthy();
  await assignRoster(date, '09:00', 1);
  await assignRoster(date, '10:00', 2);
  await assignRoster(date, '11:00', 3);
  const initial = await driverDay(date);
  const first = initial.drivers.find(driver => driver.id === 1)!;
  const second = initial.drivers.find(driver => driver.id === 2)!;
  const third = initial.drivers.find(driver => driver.id === 3)!;
  const reserve = initial.drivers.find(driver => driver.assignedTime === null && driver.capacity === 7)!;
  await openTrip(page, date);
  await manage(page);
  await capacityPanel(page).getByRole('button', { name: `${first.name} — რეისის მძღოლის შეცვლა`, exact: true }).click();
  const savedDriver = page.waitForResponse(isDriverMutation);
  await driverDialog(page).locator(`[data-driver-choice="${reserve.id}"]`).click();
  const savedResponse = await savedDriver;
  expect(savedResponse.ok()).toBeTruthy();
  const changed = await savedResponse.json() as TripCapacity;
  expect(changed.drivers.map(driver => driver.driverId)).toEqual([reserve.id]);
  await expect(car(page, `roster:${reserve.id}`)).toContainText(reserve.name);
  const after = await driverDay(date);
  expect(after.drivers.find(driver => driver.id === first.id)).toMatchObject({ declined: false, assignmentMode: 'manual', assignedTime: null });
  for (const retained of [second, third]) expect(after.drivers.find(driver => driver.id === retained.id)).toEqual(retained);
});

test('a concurrent driver change rejects a stale edit, refreshes the trip and keeps the operator’s draft', async ({ page }) => {
  const date = '2040-06-06';
  await fixtureDay(date);
  await openTrip(page, date);
  await expectCounts(page, 14, 0, 14);
  await temporaryEditor(page, 'შენარჩუნებული სატესტო არჩევანი', 6);
  let writes = 0;
  await page.route('**/api/admin/trips/drivers', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    writes++;
    if (writes === 1) {
      // Another authenticated operator changes the plan only after this browser
      // has submitted its original revision. This exercises a real backend 409.
      const latest = await capacity(date);
      const other = await adminApi.post('/api/admin/trips/drivers', { data: {
        direction: 'gori-tbilisi', date, time: '09:00', expectedRevision: latest.revision,
        action: 'add', driver: { kind: 'temporary', name: 'სხვა ოპერატორის მანქანა', capacity: 7 },
      } });
      expect(other.ok()).toBeTruthy();
    }
    await route.continue();
  });
  const rejected = page.waitForResponse(isDriverMutation);
  await driverDialog(page).getByRole('button', { name: 'დამატება', exact: true }).click();
  const failed = await rejected;
  expect(failed.status()).toBe(409);
  expect(await failed.json()).toMatchObject({ code: 'TRIP_CHANGED' });
  await expect(page.getByRole('alert')).toContainText('სხვა ოპერატორმა');
  await expectCounts(page, 21, 0, 21);
  await expect(driverDialog(page).getByRole('textbox', { name: 'სხვა მძღოლის სახელი', exact: true })).toHaveValue('შენარჩუნებული სატესტო არჩევანი');
  await expect(driverDialog(page).getByRole('combobox', { name: 'სხვა მძღოლის ადგილები', exact: true })).toHaveValue('6');
  expect(writes).toBe(1);
  expect((await capacity(date)).drivers.filter(driver => driver.kind === 'temporary').map(driver => driver.name)).toEqual(['სხვა ოპერატორის მანქანა']);
  await submitEditor(page);
  await expectCounts(page, 27, 0, 27);
  expect(writes).toBe(2);
});

test('a conflicting batch keeps the other choices for the operator to review and retry', async ({ page }) => {
  const date = '2040-06-16';
  await fixtureDay(date);
  await openTrip(page, date);
  await openDriverPicker(page);
  const dialog = driverDialog(page);
  const submit = dialog.locator('[data-driver-add-selected]');
  const remaining = dialog.locator('[data-driver-choice="4"]');
  await dialog.locator('[data-driver-choice="3"]').click();
  await remaining.click();
  await page.route('**/api/admin/trips/drivers', async route => {
    await assignRoster(date, '09:00', 3);
    await route.continue();
  }, { times: 1 });
  const stale = page.waitForResponse(isDriverMutation);
  await submit.click();
  expect((await stale).status()).toBe(409);
  await expect(dialog.locator('[data-driver-choice="3"]')).toBeDisabled();
  await expect(remaining).toHaveAttribute('aria-pressed', 'true');
  await expect(submit).toBeDisabled();
  expect((await capacity(date)).drivers.some(driver => driver.driverId === 4)).toBe(false);
  await dialog.locator('[data-driver-drop-unavailable]').click();
  await expect(submit).toBeEnabled();
  const retry = page.waitForResponse(isDriverMutation);
  await submit.click();
  const response = await retry;
  expect(response.ok()).toBeTruthy();
  expect(response.request().postDataJSON().driverIds).toEqual([4]);
  await expect(dialog).toHaveCount(0);
  expect((await capacity(date)).drivers.map(driver => driver.driverId).sort()).toEqual([1, 2, 3, 4]);
});

test('a late capacity response for the previous hour cannot repaint the selected trip', async ({ page }) => {
  const date = '2040-06-07';
  await fixtureDay(date);
  await seedTripSeats(date, [8, 2]);
  await seedTripSeats(date, [2], { time: '10:00' });
  const otherHour = await capacity(date, '10:00');
  const added = await adminApi.post('/api/admin/trips/drivers', { data: {
    direction: 'gori-tbilisi', date, time: '10:00', expectedRevision: otherHour.revision,
    action: 'add', driver: { kind: 'temporary', name: 'ათის საათის მანქანა', capacity: 7 },
  } });
  expect(added.ok()).toBeTruthy();
  let release!: () => void;
  let sawDelayed!: () => void;
  let finishedRoute!: () => void;
  const delayed = new Promise<void>(resolve => { sawDelayed = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  const completed = new Promise<void>(resolve => { finishedRoute = resolve; });
  await page.route('**/api/admin/trips/capacity?**', async route => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('date') !== date || url.searchParams.get('time') !== '09:00') return route.continue();
    const response = await route.fetch();
    sawDelayed();
    await gate;
    try { await route.fulfill({ response }); }
    finally { finishedRoute(); }
  });
  try {
    await openTrip(page, date);
    await delayed;
    await chooseTime(page, '10:00');
    await expect(capacityPanel(page)).toHaveAttribute('data-trip-time', '10:00');
    await expectCounts(page, 7, 2, 5);
    release();
    await completed;
    await expect(capacityPanel(page)).toHaveAttribute('data-trip-time', '10:00');
    await expectCounts(page, 7, 2, 5);
    await expect(capacityPanel(page)).toContainText('ათის საათის მანქანა');
    await expect(car(page, 'roster:1')).toHaveCount(0);
    await expect(car(page, 'roster:2')).toHaveCount(0);
  } finally { release(); }
});

for (const width of [320, 390]) {
  test(`operator car add/replace controls fit the screen and are usable at ${width}px`, async ({ page }) => {
    const date = width === 320 ? '2040-06-10' : '2040-06-11';
    await page.setViewportSize({ width, height: 844 });
    await fixtureDay(date);
    await openTrip(page, date);
    await expectCounts(page, 14, 0, 14);
    const opener = capacityPanel(page).getByRole('button', { name: 'მძღოლის მიბმა', exact: true });
    await opener.scrollIntoViewIfNeeded();
    const openerBox = await opener.boundingBox();
    expect(openerBox!.height).toBeGreaterThanOrEqual(48);
    await openDriverPicker(page);
    const choices = driverDialog(page).locator('[data-driver-choice]');
    for (const control of [
      driverDialog(page).getByRole('searchbox', { name: 'მძღოლის ძებნა', exact: true }),
      choices.first(), choices.last(), driverDialog(page).locator('[data-driver-add-selected]'),
      driverDialog(page).getByRole('button', { name: 'მძღოლის არჩევის დახურვა', exact: true }),
    ]) {
      await control.scrollIntoViewIfNeeded();
      const box = await control.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.height).toBeGreaterThanOrEqual(48);
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.x).toBeGreaterThanOrEqual(-1);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBeTruthy();
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
    await temporaryEditor(page, 'მობილური სატესტო მანქანა', 8);
    for (const control of [
      driverDialog(page).getByRole('button', { name: 'უკან', exact: true }),
      driverDialog(page).getByRole('textbox', { name: 'სხვა მძღოლის სახელი', exact: true }),
      driverDialog(page).getByRole('combobox', { name: 'სხვა მძღოლის ადგილები', exact: true }),
      driverDialog(page).getByRole('button', { name: 'დამატება', exact: true }),
    ]) {
      await control.scrollIntoViewIfNeeded();
      const box = await control.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.x).toBeGreaterThanOrEqual(-1);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBeTruthy();
    const result = await submitEditor(page);
    const temporary = result.drivers.find(driver => driver.kind === 'temporary')!;
    await expectCounts(page, 22, 0, 22);
    await manage(page);
    const replace = capacityPanel(page).getByRole('button', { name: 'მობილური სატესტო მანქანა — რეისის მძღოლის შეცვლა', exact: true });
    await replace.scrollIntoViewIfNeeded();
    const box = await replace.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.width).toBeGreaterThanOrEqual(44);
    await temporaryEditor(page, 'მობილური შეცვლილი მანქანა', 6, 'მობილური სატესტო მანქანა');
    await submitEditor(page, 'replace');
    await expectCounts(page, 20, 0, 20);
    await expect(car(page, temporary.key)).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBeTruthy();
    // Verify access through the real narrow-screen navigation as well.
    await page.getByRole('button', { name: 'მენიუს გახსნა', exact: true }).click();
    await page.getByRole('navigation', { name: 'ადმინისტრატორის ნავიგაცია', exact: true }).getByRole('button', { name: 'პარამეტრები', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'პარამეტრები', exact: true })).toBeVisible();
  });
}

test('capacity management belongs to Gori departures and the API requires an employee session', async ({ page, playwright, baseURL }) => {
  const date = '2040-06-12';
  await fixtureDay(date);
  await openTrip(page, date);
  await expectCounts(page, 14, 0, 14);
  const requests: string[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/api/admin/trips/capacity') requests.push(request.url());
  });
  await page.locator('.admin-filters').getByRole('combobox').first().selectOption('tbilisi-gori');
  await expect(capacityPanel(page)).toHaveCount(0);
  await chooseTime(page, '09:00');
  await expect(page.locator('.admin-time-chip.selected')).toContainText('09:00');
  expect(requests).toEqual([]);
  await page.locator('.admin-filters').getByRole('combobox').first().selectOption('gori-tbilisi');
  await expect(capacityPanel(page)).toContainText('აირჩიეთ დრო');
  expect(requests).toEqual([]);
  await chooseTime(page, '09:00');
  await expectCounts(page, 14, 0, 14);
  expect(requests.length).toBeGreaterThan(0);
  expect(requests.every(url => new URL(url).searchParams.get('direction') === 'gori-tbilisi')).toBeTruthy();
  const anonymous = await playwright.request.newContext({ baseURL });
  try {
    expect((await anonymous.get(`/api/admin/trips/capacity?direction=gori-tbilisi&date=${date}&time=09:00`)).status()).toBe(401);
    expect((await anonymous.post('/api/admin/trips/drivers', { data: {
      direction: 'gori-tbilisi', date, time: '09:00', expectedRevision: (await capacity(date)).revision,
      action: 'add', driver: { kind: 'temporary', name: 'Anonymous car', capacity: 7 },
    } })).status()).toBe(401);
  } finally { await anonymous.dispose(); }
});
