import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import type { Booking, PublicBookingWindow } from '../src/api';
import { operatorSessionPath } from './helpers/operator-session';

const employee = { login: 'browser_test', name: 'სატესტო თანამშრომელი', password: 'test-only-local-password-123' };
let admin: APIRequestContext;
const created: number[] = [];
test.beforeAll(async ({ playwright, baseURL }, info) => {
  const saved = operatorSessionPath(info.config.metadata.fixtureDatabasePath);
  admin = await playwright.request.newContext({ baseURL, ...(existsSync(saved) ? { storageState: saved } : {}) });
  const session = await (await admin.get('/api/auth/session')).json();
  if (!session.user) expect((await admin.post(session.needsSetup ? '/api/auth/setup' : '/api/auth/login', { data: employee })).ok()).toBeTruthy();
});
test.afterEach(async () => { for (const id of created.splice(0)) expect((await admin.post(`/api/admin/bookings/${id}/delete`)).ok()).toBeTruthy(); });
test.afterAll(async () => { await admin?.dispose(); });
const days = (page: Page) => page.getByRole('group', { name: 'მგზავრობის დღე', exact: true });
const times = (page: Page) => page.getByRole('group', { name: 'მგზავრობის დრო', exact: true });
const services = (page: Page) => page.getByRole('group', { name: 'დამატებითი სერვისები', exact: true });
const slot = (time: string) => ({ time, active: true, bookingCount: 0, seatCount: 0 });
async function fillContact(page: Page, phone = '555075003') {
  await page.getByLabel('ტელეფონის ნომერი', { exact: true }).fill(phone);
  await page.getByLabel('აყვანის მისამართი გორში', { exact: true }).fill('გორი, საჯარო ფორმის სატესტო მისამართი');
}
function configuration(bookingWindow: PublicBookingWindow) { return { stops: [], didubeName: 'დიდუბე', didubeAddress: 'სატესტო მისამართი', bookingWindow }; }
const daytime: PublicBookingWindow = { today: '2030-04-01', tomorrow: '2030-04-02', serverNow: '2030-04-01T08:00:00.000Z', tomorrowMaxTime: '13:00' };

for (const bookingType of ['parcel', 'whole_car'] as const) {
  test(`the public ${bookingType} request keeps services and awaits an operator without assigning a vehicle`, async ({ page }) => {
    await page.goto('/');
    await days(page).getByRole('button', { name: /^ხვალ/ }).click();
    await times(page).getByRole('button', { name: '13:00', exact: true }).click();
    await fillContact(page, bookingType === 'parcel' ? '555075001' : '555075002');
    for (const option of ['ბარგი', 'ძაღლი']) await services(page).getByRole('button', { name: option, exact: true }).click();
    await services(page).getByRole('button', { name: bookingType === 'parcel' ? 'გზავნილი' : 'მთლიანი მანქანა', exact: true }).click();
    await expect(page.getByRole('spinbutton', { name: 'ადგილების რაოდენობა', exact: true })).toHaveCount(0);
    await expect(page.locator('[data-whole-car-dialog]')).toHaveCount(0);
    const sent = page.waitForResponse(r => new URL(r.url()).pathname === '/api/bookings' && r.request().method() === 'POST');
    await page.getByRole('button', { name: 'ჯავშნის გაგზავნა', exact: true }).click();
    const response = await sent; expect(response.ok()).toBeTruthy();
    const body = response.request().postDataJSON(); expect(body).toMatchObject({ direction: 'gori-tbilisi', bookingType, seats: 0, luggage: true, dog: true, requestedTime: '13:00' });
    expect(body).not.toHaveProperty('assignedVehicleKey'); expect(body).not.toHaveProperty('name');
    const id = (await response.json()).id; created.push(id);
    await expect(page.getByRole('heading', { name: 'თქვენი განაცხადი მიღებულია', exact: true })).toBeVisible();
    await expect(page.locator('.booking-success-summary')).not.toContainText('0 ადგილი');
    const list = await (await admin.get('/api/admin/bookings?scope=incoming')).json();
    const saved = (list.bookings as Booking[]).find(value => value.id === id);
    expect(saved).toMatchObject({ bookingType, seats: 0, assignedVehicleKey: null, assignedVehicleName: null, assignedDate: null, assignedTime: null, status: 'waiting', luggage: true, dog: true });
    if (bookingType === 'whole_car') await expect(page.locator('.booking-pending-note')).toContainText('ოპერატორი');
  });
}

test('an open form keeps the actual date and draft after Tbilisi midnight and ignores a delayed old clock response', async ({ page }) => {
  await page.clock.install({ time: new Date('1999-01-01T00:00:00Z') });
  const before: PublicBookingWindow = { today: '2030-04-01', tomorrow: '2030-04-02', serverNow: '2030-04-01T19:59:55.000Z', tomorrowMaxTime: '13:00' };
  const after: PublicBookingWindow = { today: '2030-04-02', tomorrow: '2030-04-03', serverNow: '2030-04-01T20:00:01.000Z', tomorrowMaxTime: '13:00' };
  let afterMidnight = false, holdConfig = false, configRequests = 0;
  let releaseConfig!: () => void, releaseSlots!: () => void;
  const configGate = new Promise<void>(resolve => { releaseConfig = resolve; });
  const slotsGate = new Promise<void>(resolve => { releaseSlots = resolve; });
  await page.route('**/api/public/config', async route => { configRequests++; const data = configuration(before); if (holdConfig) await configGate; await route.fulfill({ json: data }).catch(() => {}); });
  await page.route('**/api/public/slots?**', async route => {
    const date = new URL(route.request().url()).searchParams.get('date'); const next = afterMidnight;
    if (next) await slotsGate;
    await route.fulfill({ json: { bookingWindow: next ? after : before, slots: (next && date === after.today ? ['09:30', '13:00', '14:00', '21:00'] : ['09:30', '13:00']).map(slot) } }).catch(() => {});
  });
  await page.goto('/'); await days(page).getByRole('button', { name: /^ხვალ/ }).click();
  await times(page).getByRole('button', { name: '13:00', exact: true }).click();
  await fillContact(page); await services(page).getByRole('button', { name: 'ძაღლი', exact: true }).click();
  await expect(page.locator('.booking-window-note')).toContainText('00:00');
  await expect(times(page).getByRole('button', { name: '14:00', exact: true })).toHaveCount(0);
  holdConfig = true; await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect.poll(() => configRequests).toBeGreaterThan(1);
  afterMidnight = true; await page.clock.fastForward(6_000);
  await expect(days(page).getByRole('button', { name: /^დღეს/ })).toHaveAttribute('aria-pressed', 'true');
  releaseConfig();
  // The old config has the same original server timestamp, but arrives after the
  // locally projected midnight. It must not return the selected day to tomorrow.
  await expect(page.locator('.booking-card form button[type="submit"]')).toBeDisabled();
  await expect(days(page).getByRole('button', { name: /^დღეს/ })).toHaveAttribute('aria-pressed', 'true');
  releaseSlots();
  await expect(times(page).getByRole('button', { name: '14:00', exact: true })).toBeVisible();
  await expect(times(page).getByRole('button', { name: '13:00', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.booking-window-note')).toHaveCount(0);
  await expect(page.getByLabel('ტელეფონის ნომერი', { exact: true })).toHaveValue('555 07 50 03');
  await expect(page.getByLabel('აყვანის მისამართი გორში', { exact: true })).toHaveValue('გორი, საჯარო ფორმის სატესტო მისამართი');
  await expect(services(page).getByRole('button', { name: 'ძაღლი', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('a late response for today cannot replace the restricted tomorrow hours or contact draft', async ({ page }) => {
  let releaseToday!: () => void;
  const gate = new Promise<void>(resolve => { releaseToday = resolve; });
  await page.route('**/api/public/config', route => route.fulfill({ json: configuration(daytime) }));
  await page.route('**/api/public/slots?**', async route => {
    const date = new URL(route.request().url()).searchParams.get('date');
    if (date === daytime.today) await gate;
    await route.fulfill({ json: { bookingWindow: daytime, slots: (date === daytime.today ? ['14:00', '21:00'] : ['09:30', '13:00']).map(slot) } }).catch(() => {});
  });
  await page.goto('/'); await fillContact(page); await days(page).getByRole('button', { name: /^ხვალ/ }).click();
  await expect(times(page).getByRole('button')).toHaveText(['09:30', '13:00']);
  releaseToday(); await expect(times(page).getByRole('button')).toHaveText(['09:30', '13:00']);
  await expect(days(page).getByRole('button', { name: /^ხვალ/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('ტელეფონის ნომერი', { exact: true })).toHaveValue('555 07 50 03');
});

test('a newly disabled slot refreshes choices and preserves the rest of the form before an explicit retry', async ({ page }) => {
  let disabled = false;
  const posted: { key: string | undefined; body: unknown }[] = [];
  await page.route('**/api/public/config', route => route.fulfill({ json: configuration(daytime) }));
  await page.route('**/api/public/slots?**', route => route.fulfill({ json: { bookingWindow: daytime, slots: (disabled ? ['13:00'] : ['09:30', '13:00']).map(slot) } }));
  await page.route('**/api/bookings', route => {
    posted.push({ key: route.request().headers()['idempotency-key'], body: route.request().postDataJSON() });
    if (!disabled) { disabled = true; return route.fulfill({ status: 409, json: { code: 'SLOT_INACTIVE', error: 'არჩეული დრო გამორთულია.' } }); }
    return route.fulfill({ status: 201, json: { id: 999999 } });
  });
  await page.goto('/'); await days(page).getByRole('button', { name: /^ხვალ/ }).click(); await times(page).getByRole('button', { name: '09:30', exact: true }).click(); await fillContact(page);
  await services(page).getByRole('button', { name: 'ბარგი', exact: true }).click();
  await page.getByRole('button', { name: 'ჯავშნის გაგზავნა', exact: true }).click();
  await expect(times(page).getByRole('button')).toHaveText(['13:00']);
  await expect(page.getByLabel('ტელეფონის ნომერი', { exact: true })).toHaveValue('555 07 50 03');
  await expect(page.getByLabel('აყვანის მისამართი გორში', { exact: true })).toHaveValue('გორი, საჯარო ფორმის სატესტო მისამართი');
  await expect(services(page).getByRole('button', { name: 'ბარგი', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await times(page).getByRole('button', { name: '13:00', exact: true }).click(); await page.getByRole('button', { name: 'ჯავშნის გაგზავნა', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'თქვენი განაცხადი მიღებულია', exact: true })).toBeVisible();
  expect(posted).toHaveLength(2); expect(posted[1].key).not.toEqual(posted[0].key);
  expect(posted[1].body).toMatchObject({ requestedTime: '13:00', phone: '555075003', luggage: true });
});
