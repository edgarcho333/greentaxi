import { test as base, expect, type APIRequestContext, type Locator, type Page, type Response } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { addDays, today, type DriverDay, type DriverSchedule, type TripCapacity } from '../src/api';

// Reuse the isolated browser employee: each spec file may be the first to set up
// the disposable database, and Playwright can restart a worker after a failure.
const EMPLOYEE = { login: 'browser_test', name: 'სატესტო თანამშრომელი', password: 'test-only-local-password-123' };
const ANCHOR = '2026-10-19';
const EXPECTED_ANCHOR_ORDER = [
  32, 31, 30, 29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18, 17, 16, 15, 14, 13, 12, 11,
  10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 43, 42, 41, 40, 39, 38, 37, 36, 35, 34, 33,
];
const TIMES = ['06:00', '07:00', '08:00', '08:30', '09:00', '09:30', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00', '21:00'];
const EXPECTED_ROSTER: readonly [string, number][] = [
  ['რეზო', 7], ['კუდუხა', 7], ['გოჩა', 8], ['ვიქტორი', 7], ['ბიძინა', 6], ['დიმა', 7],
  ['გუგა', 7], ['ამიკო', 6], ['ნიკა', 6], ['გიგა', 6], ['ვანო', 7], ['გიორგი', 7],
  ['შოშია', 7], ['ლევანი', 6], ['დოლიმე', 7], ['კობა', 6], ['ბოლოთა', 7], ['ბუზა', 7],
  ['ზურა', 7], ['ედიკა', 7], ['კახა ახალი', 7], ['ბორა', 7], ['თემო ახალი', 7],
  ['ფურცელა', 7], ['ბადრი', 6], ['რამაზი', 7], ['ვალერი', 7], ['დათო ტინის ხიდი', 7],
  ['დათო ტინის ხიდი ახალი', 7], ['ერასტი', 7], ['გურამი', 7], ['სუხიტა', 7],
  ['გელა', 6], ['სოსო', 8], ['აჩიკო', 7], ['ირაკლი', 7], ['კევა', 6], ['ზვიადი', 7],
  ['სვანი', 6], ['დევი', 6], ['ილარიონო', 7], ['გია', 8], ['ლაშა / ვიქტორი', 7],
];

const test = base.extend<{ browserErrors: string[] }>({
  browserErrors: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await use(errors);
    expect(errors, 'Driver management should not throw browser runtime errors').toEqual([]);
  }, { auto: true }],
});

let adminApi: APIRequestContext;

test.beforeAll(async ({ playwright, baseURL }) => {
  adminApi = await playwright.request.newContext({ baseURL });
  const session = await adminApi.get('/api/auth/session');
  expect(session.ok()).toBeTruthy();
  const { needsSetup } = await session.json() as { needsSetup: boolean };
  const auth = await adminApi.post(needsSetup ? '/api/auth/setup' : '/api/auth/login', { data: EMPLOYEE });
  expect(auth.ok(), 'The disposable test employee must be authenticated').toBeTruthy();
});

test.afterAll(async () => { await adminApi?.dispose(); });

function roster(page: Page): Locator { return page.getByRole('region', { name: 'მძღოლების რიგი', exact: true }); }
function driverCard(page: Page, id: number): Locator { return roster(page).locator(`[data-driver-id="${id}"]`); }
function workingButton(page: Page, working: boolean): Locator {
  return driverDialog(page, 'edit').locator(`button[data-working="${working}"]`);
}
function driverPhone(page: Page): Locator { return driverDialog(page, 'edit').getByLabel('ტელეფონის ნომერი', { exact: true }); }
function saveDriver(page: Page): Locator { return driverDialog(page, 'edit').getByRole('button', { name: 'შენახვა', exact: true }); }
async function closeEdit(page: Page) {
  const edit = driverDialog(page, 'edit');
  await edit.getByRole('button', { name: 'გაუქმება', exact: true }).click();
  await expect(edit).toHaveCount(0);
}
function scheduleCard(page: Page): Locator { return page.locator('.admin-config-schedule'); }
function dateInput(page: Page): Locator { return scheduleCard(page).getByLabel('თარიღი', { exact: true }); }

async function getDriverDay(date: string): Promise<DriverSchedule> {
  const response = await adminApi.get(`/api/admin/drivers/schedule?direction=gori-tbilisi&date=${date}`);
  expect(response.ok()).toBeTruthy();
  return await response.json() as DriverSchedule;
}

async function resetDay(date: string, times = TIMES) {
  const response = await adminApi.put('/api/admin/schedule/date', { data: { direction: 'gori-tbilisi', date, times } });
  expect(response.ok()).toBeTruthy();
  const schedule = await getDriverDay(date);
  for (const driver of schedule.drivers) {
    if (!driver.declined) continue;
    const result = await adminApi.patch(`/api/admin/drivers/${driver.id}/day`, { data: {
      direction: 'gori-tbilisi', date, declined: false,
    } });
    expect(result.ok()).toBeTruthy();
  }
}

async function openSettings(page: Page, date: string) {
  await page.context().addCookies((await adminApi.storageState()).cookies);
  await page.goto('/admin');
  const navigation = page.getByRole('navigation', { name: 'ადმინისტრატორის ნავიგაცია', exact: true });
  await expect(navigation).toBeAttached();
  const mobileMenu = page.getByRole('button', { name: 'მენიუს გახსნა', exact: true });
  if (await mobileMenu.isVisible()) await mobileMenu.click();
  await navigation.getByRole('button', { name: 'პარამეტრები', exact: true }).click();
  await expect(scheduleCard(page).getByRole('heading', { name: 'მგზავრობის განრიგი', exact: true })).toBeVisible();
  await chooseDate(page, date);
}

async function chooseDate(page: Page, date: string) {
  await dateInput(page).fill(date);
  await expect(roster(page).locator('ul.admin-driver-grid')).toBeVisible();
  const actual = await getDriverDay(date);
  await expect(roster(page).locator('[data-driver-id]')).toHaveCount(actual.drivers.length);
  await expect(roster(page).locator('[data-driver-id]').first()).toHaveAttribute('data-driver-id', String(actual.firstDriverId));
}

function isDriverPatch(response: Response, id: number): boolean {
  return new URL(response.url()).pathname === `/api/admin/drivers/${id}/day` && response.request().method() === 'PATCH';
}
async function savePhone(page: Page, driver: DriverDay, phone: string): Promise<Response> {
  await driverPhone(page).fill(phone);
  const response = page.waitForResponse(result => isDriverCrud(result, 'PATCH', driver.id));
  await saveDriver(page).click();
  return await response;
}

async function assignDriver(date: string, id: number, time: string): Promise<TripCapacity> {
  const current = await adminApi.get(`/api/admin/trips/capacity?direction=gori-tbilisi&date=${date}&time=${time}`);
  expect(current.ok()).toBeTruthy();
  const trip = await current.json() as TripCapacity;
  const saved = await adminApi.post('/api/admin/trips/drivers', { data: {
    direction: 'gori-tbilisi', date, time, expectedRevision: trip.revision,
    action: 'add', driver: { kind: 'roster', id },
  } });
  expect(saved.ok()).toBeTruthy();
  return await saved.json() as TripCapacity;
}

async function setAttendance(page: Page, driver: Pick<DriverDay, 'id' | 'name'>, participates: boolean) {
  const card = driverCard(page, driver.id);
  await expect(card).toHaveAttribute('data-working', String(!participates));
  await editDriver(page, driver).click();
  const response = page.waitForResponse(response => isDriverPatch(response, driver.id));
  await workingButton(page, participates).click();
  const saved = await response;
  expect(saved.ok()).toBeTruthy();
  await expect(workingButton(page, participates)).toHaveAttribute('aria-pressed', 'true');
  await closeEdit(page);
  await expect(card).toHaveAttribute('data-working', String(participates));
}

type ManagedDriver = Pick<DriverDay, 'id' | 'name' | 'capacity' | 'phone'> & { revision: number };
function editDriver(page: Page, driver: Pick<DriverDay, 'id' | 'name'>): Locator {
  return driverCard(page, driver.id).getByRole('button', { name: `${driver.name} — რედაქტირება`, exact: true });
}
async function openDelete(page: Page, driver: Pick<DriverDay, 'id' | 'name'>) {
  await editDriver(page, driver).click();
  await driverDialog(page, 'edit').locator('[data-driver-delete]').click();
}
function driverDialog(page: Page, kind: 'create' | 'edit' | 'delete'): Locator {
  return page.getByRole('dialog', { name: { create: 'მძღოლის დამატება', edit: 'მძღოლის რედაქტირება', delete: 'მძღოლის წაშლა' }[kind], exact: true });
}
function isDriverCrud(response: Response, method: 'POST' | 'PATCH' | 'DELETE', id?: number): boolean {
  return new URL(response.url()).pathname === `/api/admin/drivers${id === undefined ? '' : `/${id}`}` && response.request().method() === method;
}
async function fillDriver(dialog: Locator, name: string, phone: string, capacity: number): Promise<void> {
  await dialog.getByLabel('მძღოლის სახელი', { exact: true }).fill(name);
  await dialog.getByLabel('ტელეფონის ნომერი', { exact: true }).fill(phone);
  await dialog.getByRole('group', { name: 'მანქანის ტევადობა', exact: true }).getByRole('button', { name: `${capacity} ადგილი`, exact: true }).click();
}
async function freshDriver(id: number, date = ANCHOR): Promise<ManagedDriver | undefined> {
  return (await getDriverDay(date)).drivers.find(driver => driver.id === id) as ManagedDriver | undefined;
}
async function createDriverApi(name: string, phone: string | null, capacity = 7): Promise<ManagedDriver> {
  const response = await adminApi.post('/api/admin/drivers', { headers: { 'Idempotency-Key': randomUUID() }, data: { name, capacity, phone } });
  expect(response.status()).toBe(201);
  return (await response.json()).driver as ManagedDriver;
}
async function editDriverApi(driver: ManagedDriver, change: Partial<Pick<ManagedDriver, 'name' | 'capacity' | 'phone'>>): Promise<ManagedDriver> {
  const response = await adminApi.patch(`/api/admin/drivers/${driver.id}`, { headers: { 'Idempotency-Key': randomUUID() }, data: {
    name: driver.name, capacity: driver.capacity, phone: driver.phone, ...change, expectedRevision: driver.revision,
  } });
  expect(response.status()).toBe(200);
  return (await response.json()).driver as ManagedDriver;
}
async function archiveDriverApi(id: number): Promise<void> {
  const driver = await freshDriver(id);
  if (!driver) return;
  const response = await adminApi.delete(`/api/admin/drivers/${id}`, { headers: { 'Idempotency-Key': randomUUID() }, data: { expectedRevision: driver.revision } });
  expect(response.status()).toBe(200);
}
async function removeDriverAssignment(date: string, id: number, time: string): Promise<void> {
  const response = await adminApi.get(`/api/admin/trips/capacity?direction=gori-tbilisi&date=${date}&time=${time}`);
  expect(response.ok()).toBeTruthy();
  const trip = await response.json() as TripCapacity;
  if (!trip.drivers.some(driver => driver.key === `roster:${id}`)) return;
  const removed = await adminApi.post('/api/admin/trips/drivers', { data: {
    direction: 'gori-tbilisi', date, time, expectedRevision: trip.revision, action: 'remove', removeKey: `roster:${id}`,
  } });
  expect(removed.ok()).toBeTruthy();
}

test('the saved schedule starts with Sukhita on October 19 and follows the descending circular queue', async ({ page }) => {
  for (const date of [ANCHOR, '2026-10-20', '2026-10-21', '2026-11-19', '2026-11-20', '2026-12-01']) await resetDay(date);
  await openSettings(page, ANCHOR);
  const rows = roster(page).locator('[data-driver-id]');
  expect(await rows.evaluateAll(elements => elements.map(element => Number(element.getAttribute('data-driver-id')))))
    .toEqual(EXPECTED_ANCHOR_ORDER);
  await expect(rows.first()).toContainText('სუხიტა');
  const anchorSchedule = await getDriverDay(ANCHOR);
  for (const [index, [name, capacity]] of EXPECTED_ROSTER.entries()) {
    const row = driverCard(page, index + 1);
    await expect(row.getByText(name, { exact: true })).toBeVisible();
    await expect(row).toHaveAttribute('data-working', 'true');
    expect(anchorSchedule.drivers.find(driver => driver.id === index + 1)?.capacity).toBe(capacity);
  }
  await expect(roster(page).getByRole('combobox')).toHaveCount(0);
  expect(anchorSchedule).toMatchObject({ anchorDate: ANCHOR, firstDriverId: 32 });
  expect(anchorSchedule.drivers.every(driver => driver.assignedTime === null && driver.automaticTime === null)).toBeTruthy();

  for (const [date, firstId, firstName, lastId] of [
    ['2026-10-20', 31, 'გურამი', 32],
    ['2026-10-21', 30, 'ერასტი', 31],
    ['2026-11-19', 1, 'რეზო', 2],
    ['2026-11-20', 43, 'ლაშა / ვიქტორი', 1],
    ['2026-12-01', 32, 'სუხიტა', 33],
  ] as const) {
    await chooseDate(page, date);
    await expect(rows.first()).toHaveAttribute('data-driver-id', String(firstId));
    await expect(rows.first()).toContainText(firstName);
    await expect(rows.last()).toHaveAttribute('data-driver-id', String(lastId));
    expect((await getDriverDay(date)).drivers.every(driver => driver.assignedTime === null)).toBeTruthy();
  }
  expect(await rows.evaluateAll(elements => elements.map(element => Number(element.getAttribute('data-driver-id')))))
    .toEqual(EXPECTED_ANCHOR_ORDER);
});

test('daily participation persists without assigning times or changing tomorrow’s queue', async ({ page }) => {
  await resetDay(ANCHOR);
  await resetDay('2026-10-20');
  await openSettings(page, ANCHOR);
  const sukhita = { id: 32, name: 'სუხიტა' };
  const gurami = { id: 31, name: 'გურამი' };
  await setAttendance(page, sukhita, false);
  await setAttendance(page, gurami, false);
  expect((await getDriverDay(ANCHOR)).drivers.every(driver => driver.assignedTime === null)).toBeTruthy();
  expect(await roster(page).locator('[data-driver-id]').evaluateAll(elements => elements.map(element => Number(element.getAttribute('data-driver-id')))))
    .toEqual(EXPECTED_ANCHOR_ORDER);
  await page.reload();
  await page.getByRole('navigation', { name: 'ადმინისტრატორის ნავიგაცია', exact: true })
    .getByRole('button', { name: 'პარამეტრები', exact: true }).click();
  await chooseDate(page, ANCHOR);
  await expect(driverCard(page, sukhita.id)).toHaveAttribute('data-working', 'false');
  await expect(driverCard(page, gurami.id)).toHaveAttribute('data-working', 'false');
  await chooseDate(page, '2026-10-20');
  await expect(driverCard(page, gurami.id)).toHaveAttribute('data-working', 'true');
  await expect(driverCard(page, sukhita.id)).toHaveAttribute('data-working', 'true');
  await expect(roster(page).locator('[data-driver-id]').first()).toHaveAttribute('data-driver-id', '31');
  expect((await getDriverDay('2026-10-20')).drivers.every(driver => driver.assignedTime === null)).toBeTruthy();
  await chooseDate(page, ANCHOR);
  await setAttendance(page, sukhita, true);
  await setAttendance(page, gurami, true);
  expect((await getDriverDay(ANCHOR)).drivers.every(driver => driver.assignedTime === null)).toBeTruthy();
});

test('today and tomorrow select Georgian driver days independently of unsaved departure edits', async ({ page }) => {
  // Past midnight in Georgia, still the previous day in UTC.
  await page.clock.setFixedTime(new Date('2027-01-13T20:05:00Z'));
  const todayDate = '2027-01-14';
  const tomorrowDate = '2027-01-15';
  await resetDay(todayDate);
  await resetDay(tomorrowDate);
  await openSettings(page, todayDate);
  const dayButtons = roster(page).getByRole('group', { name: 'მძღოლების რიგის თარიღი', exact: true });
  const todayButton = dayButtons.getByRole('button', { name: 'დღეს', exact: true });
  const tomorrowButton = dayButtons.getByRole('button', { name: 'ხვალ', exact: true });
  await expect(todayButton).toHaveAttribute('aria-pressed', 'true');
  const schedule = scheduleCard(page).locator('.admin-config-subsection').filter({ has: page.locator('#date-new-time') });
  await schedule.locator('#date-new-time').fill('09:15');
  await schedule.getByRole('button', { name: 'დროის დამატება', exact: true }).click();
  const draft = schedule.getByRole('button', { name: '09:15 საათის ამოღება', exact: true });
  await expect(draft).toBeVisible();

  const driver = (await getDriverDay(todayDate)).drivers[0];
  await tomorrowButton.click();
  await expect(tomorrowButton).toHaveAttribute('aria-pressed', 'true');
  await expect(roster(page)).toHaveAttribute('data-date', tomorrowDate);
  await setAttendance(page, driver, false);
  expect((await getDriverDay(tomorrowDate)).drivers.find(row => row.id === driver.id)?.declined).toBe(true);
  await todayButton.click();
  await expect(todayButton).toHaveAttribute('aria-pressed', 'true');
  await expect(roster(page)).toHaveAttribute('data-date', todayDate);
  await expect(driverCard(page, driver.id)).toHaveAttribute('data-working', 'true');
  expect((await getDriverDay(todayDate)).drivers.find(row => row.id === driver.id)?.declined).toBe(false);
  await tomorrowButton.click();
  await expect(roster(page)).toHaveAttribute('data-date', tomorrowDate);
  await expect(driverCard(page, driver.id)).toHaveAttribute('data-working', 'false');
  await expect(dateInput(page)).toHaveValue(todayDate);
  await expect(draft).toBeVisible();
  expect((await getDriverDay(todayDate)).times).not.toContain('09:15');
});

test('four driver cards fit across on desktop and search combines with the daily filters in queue order', async ({ page }) => {
  await resetDay(ANCHOR);
  await openSettings(page, ANCHOR);
  const list = roster(page);
  const cards = list.locator('[data-driver-id]');
  const search = list.getByRole('searchbox', { name: 'მძღოლის ძიება სახელით' });
  await expect(cards).toHaveCount(EXPECTED_ROSTER.length);
  const tops = await cards.evaluateAll(elements => elements.slice(0, 5).map(element => element.getBoundingClientRect().top));
  expect(tops.slice(0, 4)).toEqual(Array(4).fill(tops[0]));
  expect(tops[4]).toBeGreaterThan(tops[0]);
  await expect(cards.first().locator('input, select, [data-driver-delete]')).toHaveCount(0);
  await expect(cards.first().getByRole('button')).toHaveCount(1);

  const first = { id: 32, name: 'სუხიტა' };
  await setAttendance(page, first, false);
  const off = list.locator('button[data-filter="off"]');
  const working = list.locator('button[data-filter="working"]');
  const all = list.locator('button[data-filter="all"]');
  await off.click();
  await expect(off).toHaveAttribute('aria-pressed', 'true');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toHaveAttribute('data-driver-id', String(first.id));
  await search.fill('სუხ');
  await expect(cards).toHaveCount(1);
  await working.click();
  await expect(cards).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await search.fill('');
  await expect(cards).toHaveCount(EXPECTED_ROSTER.length - 1);
  await all.click();
  await search.fill('დათო ტინის');
  await expect(cards).toHaveCount(2);
  expect(await cards.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-driver-id')))).toEqual(['29', '28']);
  await search.fill('');
  await off.click();
  await editDriver(page, first).click();
  const edit = driverDialog(page, 'edit');
  const name = edit.getByLabel('მძღოლის სახელი', { exact: true });
  await name.fill('შეუნახავი სახელი');
  const updated = page.waitForResponse(response => isDriverPatch(response, first.id));
  await workingButton(page, true).click();
  expect((await updated).ok()).toBeTruthy();
  await expect(workingButton(page, true)).toHaveAttribute('aria-pressed', 'true');
  await expect(cards).toHaveCount(0);
  await expect(name).toHaveValue('შეუნახავი სახელი');
  await closeEdit(page);
  await all.click();
  await expect(editDriver(page, first)).toBeEnabled();
  expect((await freshDriver(first.id))?.name).toBe(first.name);
});

test('participation changes preserve explicit trip choices without reflowing the queue', async ({ page }) => {
  const date = '2030-05-06';
  await resetDay(date);
  const initial = await getDriverDay(date);
  const [first, second, third] = initial.drivers;
  await assignDriver(date, first.id, '08:30');
  await assignDriver(date, second.id, '08:30');
  await openSettings(page, date);
  const saved = await getDriverDay(date);
  expect(saved.drivers.filter(driver => [first.id, second.id].includes(driver.id))).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: first.id, assignmentMode: 'manual', assignedTime: '08:30', assignmentActive: true }),
    expect.objectContaining({ id: second.id, assignmentMode: 'manual', assignedTime: '08:30', assignmentActive: true }),
  ]));
  expect(saved.drivers.find(driver => driver.id === third.id)).toMatchObject({ assignmentMode: 'manual', assignedTime: null });
  await expect(roster(page).getByRole('combobox')).toHaveCount(0);
  await expect(roster(page).locator('[data-driver-slot]')).toHaveCount(0);

  await setAttendance(page, first, false);
  expect((await getDriverDay(date)).drivers.filter(driver => driver.assignmentActive).map(driver => driver.id)).toEqual([second.id]);
  await setAttendance(page, first, true);
  await chooseDate(page, '2030-05-07');
  await chooseDate(page, date);
  const restored = await getDriverDay(date);
  expect(restored.drivers.filter(driver => driver.assignmentActive).map(driver => driver.id)).toEqual([first.id, second.id]);
  expect(restored.drivers.find(driver => driver.id === third.id)?.assignedTime).toBeNull();
  expect((await getDriverDay('2030-05-07')).drivers.every(driver => driver.assignedTime === null)).toBeTruthy();
});

test('editing departure times creates no driver assignments and preserves an explicit removed time', async ({ page }) => {
  const date = '2030-05-08';
  await resetDay(date, ['06:00', '08:30', '09:30']);
  const initial = await getDriverDay(date);
  const [first] = initial.drivers;
  await openSettings(page, date);
  const editor = scheduleCard(page).locator('.admin-config-subsection').filter({ has: page.locator('#date-new-time') });
  await editor.locator('#date-new-time').fill('09:15');
  await editor.getByRole('button', { name: 'დროის დამატება', exact: true }).click();
  const save = page.waitForResponse(response => new URL(response.url()).pathname === '/api/admin/schedule/date' && response.request().method() === 'PUT');
  await editor.getByRole('button', { name: 'ამ დღის შენახვა', exact: true }).click();
  expect((await save).ok()).toBeTruthy();
  const expanded = await getDriverDay(date);
  expect(expanded.times).toEqual(['06:00', '08:30', '09:15', '09:30']);
  expect(expanded.drivers.every(driver => driver.assignedTime === null)).toBeTruthy();

  await assignDriver(date, first.id, '08:30');
  await editor.getByRole('button', { name: '08:30 საათის ამოღება', exact: true }).click();
  const remove = page.waitForResponse(response => new URL(response.url()).pathname === '/api/admin/schedule/date' && response.request().method() === 'PUT');
  await editor.getByRole('button', { name: 'ამ დღის შენახვა', exact: true }).click();
  expect((await remove).ok()).toBeTruthy();
  const removed = await getDriverDay(date);
  expect(removed.drivers.find(driver => driver.id === first.id)).toMatchObject({
    assignmentMode: 'manual', assignedTime: '08:30', assignmentActive: false,
  });
  expect(removed.drivers.filter(driver => driver.assignmentActive)).toHaveLength(0);
  await expect(roster(page).getByRole('combobox')).toHaveCount(0);
});

test('the queue belongs only to Gori departures and anonymous users cannot read or change it', async ({ page, playwright, baseURL }) => {
  await openSettings(page, ANCHOR);
  const driverRequests: string[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname.startsWith('/api/admin/drivers')) driverRequests.push(request.url());
  });
  await scheduleCard(page).getByLabel('მიმართულება', { exact: true }).selectOption('tbilisi-gori');
  await expect(roster(page).locator('ul.admin-driver-grid')).toHaveCount(0);
  await expect(roster(page)).toContainText('თბილისი');
  expect(driverRequests).toEqual([]);
  await scheduleCard(page).getByLabel('მიმართულება', { exact: true }).selectOption('gori-tbilisi');
  await expect(roster(page).locator('[data-driver-id]')).toHaveCount(43);
  expect(driverRequests.length).toBeGreaterThan(0);
  expect(driverRequests.every(url => new URL(url).searchParams.get('direction') === 'gori-tbilisi')).toBeTruthy();

  const anonymous = await playwright.request.newContext({ baseURL });
  try {
    expect((await anonymous.get(`/api/admin/drivers/schedule?direction=gori-tbilisi&date=${ANCHOR}`)).status()).toBe(401);
    expect((await anonymous.patch('/api/admin/drivers/1/day', { data: { direction: 'gori-tbilisi', date: ANCHOR, declined: true } })).status()).toBe(401);
    expect((await anonymous.patch('/api/admin/drivers/1/phone', { data: { phone: '555930199' } })).status()).toBe(401);
  } finally { await anonymous.dispose(); }
});

test('an administrator saves canonical driver phones, retains invalid drafts and revokes only driver access when a phone changes or is cleared', async ({ page }) => {
  test.setTimeout(60_000);
  const date = '2030-05-18';
  const nextDate = '2030-05-19';
  for (const value of [date, nextDate]) await resetDay(value);
  const before = await getDriverDay(date);
  const first = before.drivers.find(driver => driver.id === 35)!;
  const second = before.drivers.find(driver => driver.id === 36)!;
  const originalPhone = first.phone;
  const originalOtherPhone = second.phone;
  const originalNumber = '555930101';
  const otherNumber = '555930102';
  const replacement = '555930103';
  const driverPage = await page.context().newPage();
  const queueState = (schedule: DriverSchedule) => schedule.drivers.map(driver => ({ id: driver.id, queuePosition: driver.queuePosition, declined: driver.declined, assignedTime: driver.assignedTime }));
  try {
    expect((await adminApi.patch(`/api/admin/drivers/${second.id}/phone`, { data: { phone: otherNumber } })).ok()).toBeTruthy();
    await openSettings(page, date);
    await editDriver(page, first).click();
    const saved = await savePhone(page, first, '+995 555 93 01 01');
    expect(saved.status()).toBe(200);
    expect(saved.request().postDataJSON()).toMatchObject({ phone: originalNumber });
    expect(await saved.json()).toMatchObject({ driver: { id: first.id, phone: originalNumber } });
    await editDriver(page, first).click();
    await expect(driverPhone(page)).toHaveValue('555 93 01 01');
    await closeEdit(page);
    await chooseDate(page, nextDate);
    await editDriver(page, first).click();
    await expect(driverPhone(page)).toHaveValue('555 93 01 01');
    await closeEdit(page);
    expect((await getDriverDay(nextDate)).drivers.find(driver => driver.id === first.id)?.phone).toBe(originalNumber);
    await chooseDate(page, date);

    await editDriver(page, first).click();
    await driverPhone(page).fill('123');
    await saveDriver(page).click();
    await expect(driverDialog(page, 'edit').getByRole('alert')).toBeVisible();
    await expect(driverPhone(page)).toHaveValue('123');
    expect((await getDriverDay(date)).drivers.find(driver => driver.id === first.id)?.phone).toBe(originalNumber);
    const duplicateDraft = '+995 555 93 01 02';
    const duplicate = await savePhone(page, first, duplicateDraft);
    expect(duplicate.status()).toBe(409);
    expect(await duplicate.json()).toMatchObject({ code: 'PHONE_TAKEN' });
    await expect(driverDialog(page, 'edit').getByRole('alert')).toBeVisible();
    await expect(driverPhone(page)).toHaveValue('555 93 01 02');
    expect((await getDriverDay(date)).drivers.find(driver => driver.id === first.id)?.phone).toBe(originalNumber);

    await driverPage.goto('/driver');
    const loginPhone = driverPage.getByRole('textbox', { name: 'ტელეფონის ნომერი', exact: true });
    await expect(driverPage.locator('input[type="password"]')).toHaveCount(0);
    await loginPhone.fill('+995 555 93 01 01');
    const loggedIn = driverPage.waitForResponse(response => new URL(response.url()).pathname === '/api/driver/auth/login' && response.request().method() === 'POST');
    await driverPage.getByRole('button', { name: 'შესვლა', exact: true }).click();
    const login = await loggedIn;
    expect(login.ok()).toBeTruthy();
    expect(login.request().postDataJSON()).toEqual({ phone: originalNumber });
    expect((await login.json()).driver.id).toBe(first.id);
    await expect(driverPage.locator('[data-driver-portal]')).toContainText(first.name);
    await driverPage.reload();
    await expect(driverPage.locator('[data-driver-portal]')).toBeVisible();

    const changed = await savePhone(page, first, '+995 555 93 01 03');
    expect(changed.ok()).toBeTruthy();
    expect(await changed.json()).toMatchObject({ driver: { id: first.id, phone: replacement } });
    expect((await driverPage.request.get('/api/driver/dashboard')).status()).toBe(401);
    await driverPage.reload();
    await expect(driverPage.getByRole('heading', { name: 'მძღოლის შესვლა', exact: true })).toBeVisible();
    expect((await driverPage.request.post('/api/driver/auth/login', { data: { phone: originalNumber } })).status()).toBe(401);
    expect((await (await page.request.get('/api/auth/session')).json()).user.login).toBe(EMPLOYEE.login);

    await loginPhone.fill(replacement);
    await driverPage.getByRole('button', { name: 'შესვლა', exact: true }).click();
    await expect(driverPage.locator('[data-driver-portal]')).toContainText(first.name);
    await editDriver(page, first).click();
    const cleared = await savePhone(page, first, '');
    expect(cleared.ok()).toBeTruthy();
    expect(cleared.request().postDataJSON()).toMatchObject({ phone: null });
    expect(await cleared.json()).toMatchObject({ driver: { id: first.id, phone: null } });
    await editDriver(page, first).click();
    await expect(driverPhone(page)).toHaveValue('');
    await closeEdit(page);
    expect((await driverPage.request.get('/api/driver/dashboard')).status()).toBe(401);
    expect((await driverPage.request.post('/api/driver/auth/login', { data: { phone: replacement } })).status()).toBe(401);
    await driverPage.reload();
    await expect(driverPage.getByRole('heading', { name: 'მძღოლის შესვლა', exact: true })).toBeVisible();
    expect((await (await page.request.get('/api/auth/session')).json()).user.login).toBe(EMPLOYEE.login);
    expect(queueState(await getDriverDay(date))).toEqual(queueState(before));
    expect((await getDriverDay(nextDate)).drivers.find(driver => driver.id === first.id)?.phone).toBeNull();
    expect((await getDriverDay(date)).drivers.find(driver => driver.id === second.id)?.phone).toBe(otherNumber);
  } finally {
    await driverPage.close();
    for (const [id, phone] of [[first.id, originalPhone], [second.id, originalOtherPhone]] as const) {
      expect((await adminApi.patch(`/api/admin/drivers/${id}/phone`, { data: { phone } })).ok()).toBeTruthy();
    }
  }
});

test('a late response from another date cannot replace the displayed driver queue', async ({ page }) => {
  const oldDate = '2030-05-12';
  const newDate = '2030-05-13';
  await resetDay(oldDate);
  await resetDay(newDate);
  await openSettings(page, ANCHOR);
  let release!: () => void;
  let sawDelayed!: () => void;
  let finishedRoute!: () => void;
  const delayed = new Promise<void>(resolve => { sawDelayed = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  const completed = new Promise<void>(resolve => { finishedRoute = resolve; });
  await page.route('**/api/admin/drivers/schedule?**', async route => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('date') !== oldDate) return route.continue();
    const result = await route.fetch();
    sawDelayed();
    await gate;
    try { await route.fulfill({ response: result }); }
    finally { finishedRoute(); }
  });
  try {
    await dateInput(page).fill(oldDate);
    await delayed;
    await chooseDate(page, newDate);
    const firstId = (await getDriverDay(newDate)).firstDriverId;
    release();
    // Changing dates may abort the original browser fetch. Waiting for its
    // response event would then hang even though cancellation is correct.
    await completed;
    await expect(dateInput(page)).toHaveValue(newDate);
    await expect(roster(page)).toHaveAttribute('data-date', newDate);
    await expect(roster(page).locator('[data-driver-id]').first()).toHaveAttribute('data-driver-id', String(firstId));
  } finally { release(); }
});

test('a delayed daily change stays locked to the original date and cannot change the next day', async ({ page }) => {
  const oldDate = '2030-05-14';
  const newDate = '2030-05-15';
  await resetDay(oldDate);
  await resetDay(newDate);
  const first = (await getDriverDay(oldDate)).drivers[0];
  await openSettings(page, oldDate);
  let release!: () => void;
  let sawDelayed!: () => void;
  const delayed = new Promise<void>(resolve => { sawDelayed = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route(`**/api/admin/drivers/${first.id}/day`, async route => {
    if (route.request().method() !== 'PATCH') return route.continue();
    const result = await route.fetch();
    sawDelayed();
    await gate;
    await route.fulfill({ response: result });
  });
  try {
    await editDriver(page, first).click();
    await workingButton(page, false).click();
    await delayed;
    await expect(driverDialog(page, 'edit').getByRole('button', { name: 'გაუქმება', exact: true })).toBeDisabled();
    await expect(workingButton(page, false)).toBeDisabled();
    const oldResponse = page.waitForResponse(response => isDriverPatch(response, first.id));
    release();
    expect((await oldResponse).ok()).toBeTruthy();
    await closeEdit(page);
    await chooseDate(page, newDate);
    await expect(dateInput(page)).toHaveValue(newDate);
    await expect(driverCard(page, first.id)).toHaveAttribute('data-working', 'true');
    expect((await getDriverDay(oldDate)).drivers.find(driver => driver.id === first.id)?.declined).toBe(true);
    expect((await getDriverDay(newDate)).drivers.find(driver => driver.id === first.id)?.declined).toBe(false);
    await chooseDate(page, oldDate);
    await expect(driverCard(page, first.id)).toHaveAttribute('data-working', 'false');
  } finally { release(); }
});

for (const width of [320, 390]) {
  test(`driver queue and participation controls remain usable at ${width}px`, async ({ page }) => {
    const date = width === 320 ? '2030-05-16' : '2030-05-17';
    await page.setViewportSize({ width, height: 844 });
    await resetDay(date);
    await openSettings(page, date);
    const first = (await getDriverDay(date)).drivers[0];
    const search = roster(page).getByRole('searchbox');
    const add = roster(page).getByRole('button', { name: 'მძღოლის დამატება', exact: true });
    async function expectTouchTarget(control: Locator) {
      await control.scrollIntoViewIfNeeded();
      const box = await control.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.x).toBeGreaterThanOrEqual(-1);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
    }
    for (const control of [search, add, editDriver(page, first), roster(page).locator('[data-filter="off"]')]) await expectTouchTarget(control);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBeTruthy();
    await driverCard(page, first.id).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `/tmp/driver-phone-roster-${width}.png` });
    await setAttendance(page, first, false);
    await setAttendance(page, first, true);
    await expect(roster(page).getByRole('combobox')).toHaveCount(0);
    expect((await getDriverDay(date)).drivers.every(driver => driver.assignedTime === null)).toBeTruthy();
    await editDriver(page, first).click();
    const phone = driverPhone(page);
    await phone.fill('555 93 01 99');
    for (const control of [phone, saveDriver(page), workingButton(page, false), driverDialog(page, 'edit').locator('[data-driver-delete]')]) await expectTouchTarget(control);
    expect(await phone.evaluate(input => input.scrollWidth <= input.clientWidth + 1), 'The full grouped driver number must fit its field').toBeTruthy();
    await closeEdit(page);
    await roster(page).getByRole('button', { name: 'მძღოლის დამატება', exact: true }).click();
    const create = driverDialog(page, 'create');
    await fillDriver(create, 'ახალი მძღოლი', '+995 555 94 49 99', 8);
    await expect(create.getByRole('group', { name: 'მანქანის ტევადობა', exact: true }).getByRole('button')).toHaveCount(8);
    for (const control of [create.getByLabel('მძღოლის სახელი', { exact: true }), create.getByLabel('ტელეფონის ნომერი', { exact: true }), create.getByRole('button', { name: 'მძღოლის დამატება', exact: true })]) {
      await control.scrollIntoViewIfNeeded();
      const box = await control.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.height).toBeGreaterThanOrEqual(48);
      expect(box!.x).toBeGreaterThanOrEqual(-1);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
      expect(await control.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(16);
    }
    expect(await create.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBeTruthy();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
    await page.screenshot({ path: `/tmp/driver-crud-create-${width}.png` });
    await create.getByRole('button', { name: 'გაუქმება', exact: true }).click();
    await expect(create).toHaveCount(0);
    await openDelete(page, first);
    const confirmation = driverDialog(page, 'delete');
    await expect(confirmation).toContainText(first.name);
    expect(await confirmation.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBeTruthy();
    await page.screenshot({ path: `/tmp/driver-crud-delete-${width}.png` });
    await confirmation.getByRole('button', { name: 'გაუქმება', exact: true }).click();
    await expect(confirmation).toHaveCount(0);
    expect((await getDriverDay(date)).drivers).toHaveLength(43);
  });
}

test('an administrator creates one driver after a lost reply, edits his details and phone, then cancels and confirms removal', async ({ page }) => {
  test.setTimeout(60_000);
  const originalName = 'სატესტო ახალი მძღოლი';
  const changedName = 'განახლებული სატესტო მძღოლი';
  const originalPhone = '555944101';
  const changedPhone = '555944102';
  const before = await getDriverDay(ANCHOR);
  const attempts: { body: string | null; key: string | undefined }[] = [];
  let created: ManagedDriver | undefined;
  const driverPage = await page.context().newPage();
  await page.route('**/api/admin/drivers', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    const request = route.request();
    attempts.push({ body: request.postData(), key: request.headers()['idempotency-key'] });
    const response = await route.fetch();
    if (response.status() === 201) created = (await response.json()).driver as ManagedDriver;
    if (attempts.length === 1) {
      expect(response.status()).toBe(201);
      return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'პასუხი დროებით მიუწვდომელია.' }) });
    }
    return route.fulfill({ response });
  });
  try {
    await openSettings(page, ANCHOR);
    await roster(page).getByRole('button', { name: 'მძღოლის დამატება', exact: true }).click();
    const create = driverDialog(page, 'create');
    await fillDriver(create, originalName, '+995 555 94 41 01', 6);
    const lost = page.waitForResponse(response => isDriverCrud(response, 'POST'));
    await create.getByRole('button', { name: 'მძღოლის დამატება', exact: true }).click();
    expect((await lost).status()).toBe(503);
    await expect(create.getByRole('button', { name: 'განმეორებით გაგზავნა', exact: true })).toBeEnabled();
    await expect(create.getByLabel('მძღოლის სახელი', { exact: true })).toBeDisabled();
    await expect(create.getByLabel('ტელეფონის ნომერი', { exact: true })).toBeDisabled();
    expect((await getDriverDay(ANCHOR)).drivers.filter(driver => driver.phone === originalPhone)).toHaveLength(1);
    const replayed = page.waitForResponse(response => isDriverCrud(response, 'POST'));
    await create.getByRole('button', { name: 'განმეორებით გაგზავნა', exact: true }).click();
    expect((await replayed).status()).toBe(201);
    await expect(create).toHaveCount(0);
    expect(created).toBeDefined();
    expect(attempts).toHaveLength(2);
    expect(attempts[0].key).toBeTruthy();
    expect(attempts[1]).toEqual(attempts[0]);
    const first = (await freshDriver(created!.id))!;
    expect(first).toMatchObject({ name: originalName, phone: originalPhone, capacity: 6 });
    const added = (await getDriverDay(ANCHOR)).drivers.find(driver => driver.id === first.id)!;
    expect(added.order).toBeGreaterThan(Math.max(...before.drivers.map(driver => driver.order)));
    expect((await getDriverDay(ANCHOR)).drivers).toHaveLength(before.drivers.length + 1);
    await expect(driverCard(page, first.id)).toContainText(originalName);

    await driverPage.goto('/driver');
    await driverPage.getByRole('textbox', { name: 'ტელეფონის ნომერი', exact: true }).fill(originalPhone);
    await driverPage.getByRole('button', { name: 'შესვლა', exact: true }).click();
    await expect(driverPage.locator('[data-driver-name]')).toHaveText(originalName);
    await editDriver(page, first).click();
    const edit = driverDialog(page, 'edit');
    await fillDriver(edit, changedName, '+995 555 94 41 02', 8);
    const edited = page.waitForResponse(response => isDriverCrud(response, 'PATCH', first.id));
    await edit.getByRole('button', { name: 'შენახვა', exact: true }).click();
    const updated = await edited;
    expect(updated.status()).toBe(200);
    expect(updated.request().postDataJSON()).toMatchObject({ expectedRevision: first.revision });
    const changed = (await updated.json()).driver as ManagedDriver;
    await expect(edit).toHaveCount(0);
    await expect(driverCard(page, changed.id)).toContainText(changedName);
    expect(await freshDriver(changed.id)).toMatchObject({ name: changedName, phone: changedPhone, capacity: 8 });
    expect((await driverPage.request.get('/api/driver/dashboard')).status()).toBe(401);
    await driverPage.reload();
    await driverPage.getByRole('textbox', { name: 'ტელეფონის ნომერი', exact: true }).fill(changedPhone);
    await driverPage.getByRole('button', { name: 'შესვლა', exact: true }).click();
    await expect(driverPage.locator('[data-driver-name]')).toHaveText(changedName);
    expect((await (await driverPage.request.get('/api/driver/auth/session')).json()).driver.id).toBe(changed.id);

    await openDelete(page, changed);
    const confirmation = driverDialog(page, 'delete');
    await expect(confirmation).toContainText(changedName);
    await confirmation.getByRole('button', { name: 'გაუქმება', exact: true }).click();
    await expect(confirmation).toHaveCount(0);
    expect(await freshDriver(changed.id)).toMatchObject({ name: changedName, phone: changedPhone });
    expect((await driverPage.request.get('/api/driver/dashboard')).status()).toBe(200);
    await driverDialog(page, 'edit').locator('[data-driver-delete]').click();
    const removed = page.waitForResponse(response => isDriverCrud(response, 'DELETE', changed.id));
    await driverDialog(page, 'delete').getByRole('button', { name: 'მძღოლის წაშლა', exact: true }).click();
    expect((await removed).status()).toBe(200);
    await expect(driverDialog(page, 'delete')).toHaveCount(0);
    await expect(driverCard(page, changed.id)).toHaveCount(0);
    expect(await freshDriver(changed.id)).toBeUndefined();
    expect((await getDriverDay(ANCHOR)).drivers).toHaveLength(before.drivers.length);
    expect((await driverPage.request.get('/api/driver/dashboard')).status()).toBe(401);
    expect((await (await page.request.get('/api/auth/session')).json()).user.login).toBe(EMPLOYEE.login);
  } finally {
    await driverPage.close();
    await page.unroute('**/api/admin/drivers');
    if (created) await archiveDriverApi(created.id);
  }
});

test('driver dialogs preserve duplicate-phone and stale-edit drafts and require fresh details before retrying', async ({ page }) => {
  test.setTimeout(60_000);
  let driver = await createDriverApi('შესაცვლელი მძღოლი', '555944201');
  try {
    await openSettings(page, ANCHOR);
    await editDriver(page, driver).click();
    const edit = driverDialog(page, 'edit');
    const draftName = 'ჩემი შეუნახავი ცვლილება';
    await fillDriver(edit, draftName, '555944201', 8);
    driver = await editDriverApi(driver, { name: 'სხვა ოპერატორის ცვლილება', capacity: 6 });
    const staleEdit = page.waitForResponse(response => isDriverCrud(response, 'PATCH', driver.id));
    await edit.getByRole('button', { name: 'შენახვა', exact: true }).click();
    const conflict = await staleEdit;
    expect(conflict.status()).toBe(409);
    expect(await conflict.json()).toMatchObject({ code: 'DRIVER_CHANGED' });
    await expect(edit.getByRole('alert')).toBeVisible();
    await expect(edit.getByLabel('მძღოლის სახელი', { exact: true })).toHaveValue(draftName);
    await expect(edit.getByRole('group', { name: 'მანქანის ტევადობა', exact: true }).getByRole('button', { name: '8 ადგილი', exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect(await freshDriver(driver.id)).toMatchObject({ name: driver.name, capacity: 6 });
    await edit.getByRole('button', { name: 'მონაცემების განახლება', exact: true }).click();
    await expect(edit.getByLabel('მძღოლის სახელი', { exact: true })).toHaveValue(driver.name);
    await expect(edit.getByRole('group', { name: 'მანქანის ტევადობა', exact: true }).getByRole('button', { name: '6 ადგილი', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await fillDriver(edit, 'განახლებული სწორად', '555944201', 8);
    const retry = page.waitForResponse(response => isDriverCrud(response, 'PATCH', driver.id));
    await edit.getByRole('button', { name: 'შენახვა', exact: true }).click();
    const saved = await retry;
    expect(saved.status()).toBe(200);
    expect(saved.request().postDataJSON()).toMatchObject({ expectedRevision: driver.revision });
    driver = (await saved.json()).driver as ManagedDriver;
    await expect(edit).toHaveCount(0);

    await openDelete(page, driver);
    const confirmation = driverDialog(page, 'delete');
    driver = await editDriverApi(driver, { name: 'წაშლამდე სხვა ცვლილება' });
    const staleDelete = page.waitForResponse(response => isDriverCrud(response, 'DELETE', driver.id));
    await confirmation.getByRole('button', { name: 'მძღოლის წაშლა', exact: true }).click();
    const rejected = await staleDelete;
    expect(rejected.status()).toBe(409);
    expect(await rejected.json()).toMatchObject({ code: 'DRIVER_CHANGED' });
    await expect(confirmation.getByRole('alert')).toBeVisible();
    expect(await freshDriver(driver.id)).toMatchObject({ name: driver.name, phone: '555944201' });
    await confirmation.getByRole('button', { name: 'გაუქმება', exact: true }).click();
    await expect(confirmation).toHaveCount(0);
    await closeEdit(page);

    await roster(page).getByRole('button', { name: 'მძღოლის დამატება', exact: true }).click();
    const create = driverDialog(page, 'create');
    await fillDriver(create, '   ', '555944202', 7);
    await create.getByRole('button', { name: 'მძღოლის დამატება', exact: true }).click();
    await expect(create.getByRole('alert')).toContainText('მიუთითეთ მძღოლის სახელი');
    await expect(create.getByLabel('მძღოლის სახელი', { exact: true })).toHaveValue('   ');
    expect((await getDriverDay(ANCHOR)).drivers.some(row => row.phone === '555944202')).toBe(false);
    const duplicateName = 'მეორე ნომრის მძღოლი';
    await fillDriver(create, duplicateName, '+995 555 94 42 01', 7);
    const phoneDraft = await create.getByLabel('ტელეფონის ნომერი', { exact: true }).inputValue();
    const duplicateResponse = page.waitForResponse(response => isDriverCrud(response, 'POST'));
    await create.getByRole('button', { name: 'მძღოლის დამატება', exact: true }).click();
    const duplicate = await duplicateResponse;
    expect(duplicate.status()).toBe(409);
    expect(await duplicate.json()).toMatchObject({ code: 'PHONE_TAKEN' });
    await expect(create.getByRole('alert')).toBeVisible();
    await expect(create.getByLabel('მძღოლის სახელი', { exact: true })).toHaveValue(duplicateName);
    await expect(create.getByLabel('ტელეფონის ნომერი', { exact: true })).toHaveValue(phoneDraft);
    expect((await getDriverDay(ANCHOR)).drivers.filter(row => row.phone === '555944201')).toHaveLength(1);
    await create.getByRole('button', { name: 'გაუქმება', exact: true }).click();
    await expect(create).toHaveCount(0);
  } finally { await archiveDriverApi(driver.id); }
});

test('removing a driver with an assigned future trip is blocked until the administrator unlinks the trip', async ({ page }) => {
  const date = addDays(today(), 1);
  await resetDay(date);
  const created = await createDriverApi('რეისზე მიბმული მძღოლი', '555944301', 6);
  try {
    await assignDriver(date, created.id, '09:30');
    await openSettings(page, date);
    await openDelete(page, created);
    const confirmation = driverDialog(page, 'delete');
    const deletion = page.waitForResponse(response => isDriverCrud(response, 'DELETE', created.id));
    await confirmation.getByRole('button', { name: 'მძღოლის წაშლა', exact: true }).click();
    const rejected = await deletion;
    expect(rejected.status()).toBe(409);
    expect(await rejected.json()).toMatchObject({ code: 'DRIVER_ASSIGNED' });
    await expect(confirmation.getByRole('alert')).toBeVisible();
    await expect(confirmation).toContainText(created.name);
    expect(await freshDriver(created.id, date)).toMatchObject({ assignedTime: '09:30', assignmentActive: true });
    expect((await (await adminApi.get(`/api/admin/trips/capacity?direction=gori-tbilisi&date=${date}&time=09:30`)).json()).drivers).toEqual(expect.arrayContaining([expect.objectContaining({ key: `roster:${created.id}` })]));
    await confirmation.getByRole('button', { name: 'გაუქმება', exact: true }).click();
    await closeEdit(page);
    await removeDriverAssignment(date, created.id, '09:30');
    await roster(page).getByRole('button', { name: 'მძღოლების რიგის განახლება', exact: true }).click();
    await expect(editDriver(page, created)).toBeEnabled();
    await openDelete(page, created);
    const deleted = page.waitForResponse(response => isDriverCrud(response, 'DELETE', created.id));
    await driverDialog(page, 'delete').getByRole('button', { name: 'მძღოლის წაშლა', exact: true }).click();
    expect((await deleted).status()).toBe(200);
    await expect(driverCard(page, created.id)).toHaveCount(0);
  } finally {
    await removeDriverAssignment(date, created.id, '09:30');
    await archiveDriverApi(created.id);
  }
});
