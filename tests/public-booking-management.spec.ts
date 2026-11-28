import { test, expect, type APIRequestContext, type Page, type Request } from '@playwright/test';
import { existsSync } from 'node:fs';
import type { PublicBookingManagement, PublicConfig } from '../src/api';
import { operatorSessionPath } from './helpers/operator-session';

const storageKey = 'greentaxi_public_bookings_v1';
const employee = { login: 'browser_test', name: 'სატესტო თანამშრომელი', password: 'test-only-local-password-123' };
const created: number[] = [];
let admin: APIRequestContext;

test.beforeAll(async ({ playwright, baseURL }, info) => {
  const saved = operatorSessionPath(info.config.metadata.fixtureDatabasePath);
  admin = await playwright.request.newContext({ baseURL, ...(existsSync(saved) ? { storageState: saved } : {}) });
  const session = await (await admin.get('/api/auth/session')).json();
  if (!session.user) expect((await admin.post(session.needsSetup ? '/api/auth/setup' : '/api/auth/login', { data: employee })).ok()).toBeTruthy();
});
test.afterEach(async () => {
  for (const id of created.splice(0)) expect((await admin.post(`/api/admin/bookings/${id}/delete`)).ok()).toBeTruthy();
});
test.afterAll(async () => { await admin?.dispose(); });

type PrivateReceipt = { id: number; managementUrl: string };
function privateAccess(receipt: PrivateReceipt) {
  const parsed = new URL(receipt.managementUrl, 'http://127.0.0.1:3100');
  // Assert the structure without putting the private link or its token in an assertion message.
  expect(parsed.origin === 'http://127.0.0.1:3100' && parsed.pathname === `/booking/${receipt.id}` && !parsed.search).toBeTruthy();
  expect(/^#gtbooking_[A-Za-z0-9_-]{43}$/.test(parsed.hash)).toBeTruthy();
  return { id: receipt.id, token: parsed.hash.slice(1), url: receipt.managementUrl };
}
async function publicRequest(page: Page, phone: string): Promise<PrivateReceipt> {
  const config = await (await page.request.get('/api/public/config')).json() as PublicConfig;
  const response = await page.request.post('/api/bookings', {
    headers: { 'Idempotency-Key': `public-management-${crypto.randomUUID()}` },
    data: {
      direction: 'gori-tbilisi', requestedDate: config.bookingWindow!.tomorrow, requestedTime: '13:00',
      phone, goriAddress: `მართვის სატესტო მისამართი ${phone}`, seats: 1, bookingType: 'passenger', luggage: false, dog: false,
    },
  });
  expect(response.ok()).toBeTruthy();
  const result = await response.json() as PrivateReceipt;
  created.push(result.id);
  privateAccess(result);
  return result;
}
function assertHeaderOnly(request: Request, id: number, token: string, cancel = false) {
  const url = new URL(request.url());
  expect(url.pathname).toBe(`/api/public/bookings/${id}${cancel ? '/cancel' : ''}`);
  expect(url.search).toBe('');
  expect(url.hash).toBe('');
  expect(request.headers().authorization === `Bearer ${token}`).toBeTruthy();
  expect(request.url().includes(token)).toBeFalsy();
}
function snapshot(overrides: Partial<PublicBookingManagement> = {}): PublicBookingManagement {
  return {
    booking: {
      id: 987650, phone: '555076005', direction: 'gori-tbilisi', bookingType: 'passenger', seats: 2,
      luggage: false, dog: false, goriAddress: 'გორი, მართვის სატესტო მისამართი', pickupStopName: null,
      didubeName: 'დიდუბე', didubeAddress: 'სატესტო მისამართი', date: '2030-04-01', time: '13:00', status: 'confirmed',
    },
    cancellation: { allowed: true, reason: null, deadline: '2030-04-01T08:00:00.000Z' },
    serverNow: '2030-04-01T07:55:00.000Z', officePhone: '597038080', ...overrides,
  };
}
const mockToken = `gtbooking_${'a'.repeat(43)}`;

test('a public receipt remembers only its private link and the owner can cancel a waiting request after confirmation', async ({ page, browser, baseURL }) => {
  const phone = '555076001';
  await page.goto('/');
  await page.getByRole('group', { name: 'მგზავრობის დღე', exact: true }).getByRole('button', { name: /^ხვალ/ }).click();
  await page.getByRole('group', { name: 'მგზავრობის დრო', exact: true }).getByRole('button', { name: '13:00', exact: true }).click();
  await page.getByLabel('ტელეფონის ნომერი', { exact: true }).fill(phone);
  await page.getByLabel('აყვანის მისამართი გორში', { exact: true }).fill('გორი, პირადი ბმულის სატესტო მისამართი');
  await page.getByRole('button', { name: 'ადგილების რაოდენობის გაზრდა', exact: true }).click();
  const sent = page.waitForResponse(response => new URL(response.url()).pathname === '/api/bookings' && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'ჯავშნის გაგზავნა', exact: true }).click();
  const response = await sent;
  expect(response.ok()).toBeTruthy();
  const receipt = await response.json() as PrivateReceipt;
  created.push(receipt.id);
  const access = privateAccess(receipt);
  const privateLink = page.getByRole('link', { name: 'ჩემი ჯავშნის ნახვა / გაუქმება', exact: true });
  await expect(privateLink).toBeVisible();
  expect(new URL((await privateLink.getAttribute('href'))!, baseURL).href === new URL(access.url, baseURL).href).toBeTruthy();
  await expect(page.getByRole('button', { name: 'ბმულის კოპირება', exact: true })).toBeVisible();
  const stored = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '[]') as Record<string, unknown>[], storageKey);
  expect(stored).toHaveLength(1);
  expect(Object.keys(stored[0]).sort()).toEqual(['id', 'token']);
  expect(stored[0].id).toBe(receipt.id);
  expect(stored[0].token === access.token).toBeTruthy();

  // Another browser has no phone-based lookup and receives none of this browser's links.
  const otherContext = await browser.newContext({ baseURL });
  try {
    const other = await otherContext.newPage();
    await other.goto('/booking');
    await expect(other.getByRole('heading', { name: 'ჩემი ჯავშნები', exact: true })).toBeVisible();
    await expect(other.getByRole('heading', { name: 'შენახული განაცხადები ჯერ არ არის', exact: true })).toBeVisible();
    await expect(other.getByRole('link', { name: 'ნახვა / გაუქმება', exact: true })).toHaveCount(0);
    await expect(other.getByRole('textbox')).toHaveCount(0);
    await expect(other.locator('body')).not.toContainText(phone);
  } finally { await otherContext.close(); }

  await page.goto('/booking');
  const savedLink = page.getByRole('link', { name: 'ნახვა / გაუქმება', exact: true });
  await expect(savedLink).toHaveCount(1);
  expect(new URL((await savedLink.getAttribute('href'))!, baseURL).href === new URL(access.url, baseURL).href).toBeTruthy();
  const loaded = page.waitForRequest(request => new URL(request.url()).pathname === `/api/public/bookings/${receipt.id}`);
  await savedLink.click();
  assertHeaderOnly(await loaded, receipt.id, access.token);
  await expect(page.getByRole('heading', { name: 'ჯავშნის მართვა', exact: true })).toBeVisible();
  await expect(page.locator('body')).toContainText('გორი, პირადი ბმულის სატესტო მისამართი');

  let cancellationPosts = 0;
  page.on('request', request => { if (request.method() === 'POST' && new URL(request.url()).pathname === `/api/public/bookings/${receipt.id}/cancel`) cancellationPosts++; });
  await page.getByRole('button', { name: 'ჯავშნის გაუქმება', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'ჯავშნის გაუქმება', exact: true });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'დაბრუნება', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(cancellationPosts).toBe(0);
  await page.getByRole('button', { name: 'ჯავშნის გაუქმება', exact: true }).click();
  const cancelled = page.waitForRequest(request => request.method() === 'POST' && new URL(request.url()).pathname === `/api/public/bookings/${receipt.id}/cancel`);
  await dialog.getByRole('button', { name: 'დიახ, გაუქმება', exact: true }).click();
  assertHeaderOnly(await cancelled, receipt.id, access.token, true);
  await expect(page.getByRole('heading', { name: 'ჯავშანი გაუქმებულია', exact: true })).toBeVisible();
  expect(cancellationPosts).toBe(1);
  await expect(page.getByRole('button', { name: 'ჯავშნის გაუქმება', exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'ჯავშანი გაუქმებულია', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /აღდგენა/ })).toHaveCount(0);
});

test('a missing or forged token reveals no owner details and cannot replace this browser’s genuine private link', async ({ page }) => {
  const first = await publicRequest(page, '555076002');
  const second = await publicRequest(page, '555076003');
  const firstAccess = privateAccess(first);
  const secondAccess = privateAccess(second);
  for (const { url, missing } of [{ url: `/booking/${first.id}`, missing: true }, { url: `/booking/${first.id}#${secondAccess.token}`, missing: false }]) {
    await page.goto(url);
    await expect(page.getByRole('alert')).toBeVisible();
    if (missing) await expect(page.getByRole('heading', { name: 'გახსენით ჯავშნის პირადი ბმული', exact: true })).toBeVisible();
    else await expect(page.getByRole('alert')).toContainText('პირადი ბმული არასწორია ან აღარ არის ხელმისაწვდომი.');
    await expect(page.getByRole('article', { name: 'ჩემი ჯავშნის დეტალები', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'ჯავშნის გაუქმება', exact: true })).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('მართვის სატესტო მისამართი 555076002');
    expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '[]').length, storageKey)).toBe(0);
  }

  // Only a verified response can save a link. A well-formed token for the same
  // booking must not poison the existing record when its authorization fails.
  await page.goto(firstAccess.url);
  await expect(page.getByRole('article', { name: 'ჩემი ჯავშნის დეტალები', exact: true })).toBeVisible();
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '[]').length, storageKey)).toBe(1);
  const forged = `${firstAccess.token.slice(0, -1)}${firstAccess.token.endsWith('a') ? 'b' : 'a'}`;
  await page.goto(`/booking/${first.id}#${forged}`);
  await expect(page.getByRole('alert')).toContainText('პირადი ბმული არასწორია ან აღარ არის ხელმისაწვდომი.');
  await expect(page.getByRole('article', { name: 'ჩემი ჯავშნის დეტალები', exact: true })).toHaveCount(0);
  const preserved = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '[]') as { id: number; token: string }[], storageKey);
  expect(preserved).toHaveLength(1);
  expect(preserved[0].id).toBe(first.id);
  expect(preserved[0].token === firstAccess.token).toBeTruthy();
  await page.goto('/booking');
  const savedLink = page.getByRole('link', { name: 'ნახვა / გაუქმება', exact: true });
  await expect(savedLink).toHaveCount(1);
  expect(new URL((await savedLink.getAttribute('href'))!, 'http://127.0.0.1:3100').hash.slice(1) === firstAccess.token).toBeTruthy();
});

test('a server deadline refusal replaces the stale cancel action with the office payment guidance', async ({ page }) => {
  let reads = 0, writes = 0;
  await page.route('**/api/public/bookings/987650', route => {
    reads++;
    // Development StrictMode and browser focus may replace an initial read.
    // The server becomes late only when the cancellation is actually refused.
    const late = writes > 0;
    return route.fulfill({ json: snapshot(late ? {
      serverNow: '2030-04-01T08:00:01.000Z',
      cancellation: { allowed: false, reason: 'DEPARTURE_TOO_CLOSE', deadline: '2030-04-01T08:00:00.000Z' },
    } : {}) });
  });
  await page.route('**/api/public/bookings/987650/cancel', route => {
    writes++;
    assertHeaderOnly(route.request(), 987650, mockToken, true);
    return route.fulfill({ status: 409, json: { code: 'DEPARTURE_TOO_CLOSE', error: 'რეისამდე ერთ საათზე ნაკლებია დარჩენილი. მგზავრობის საფასური გადასახდელია; დაუკავშირდით ოფისს.' } });
  });
  await page.goto(`/booking/987650#${mockToken}`);
  await expect(page.getByRole('button', { name: 'ჯავშნის გაუქმება', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'ჯავშნის გაუქმება', exact: true }).click();
  await page.getByRole('dialog', { name: 'ჯავშნის გაუქმება', exact: true }).getByRole('button', { name: 'დიახ, გაუქმება', exact: true }).click();
  await expect(page.locator('body')).toContainText('საფასური');
  await expect(page.locator('a[href="tel:+995597038080"]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'ჯავშნის გაუქმება', exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'ჯავშანი გაუქმებულია', exact: true })).toHaveCount(0);
  expect(writes).toBe(1);
  expect(reads).toBeGreaterThan(1);
});

test('a failed owner-details request can retry without exposing the token in a request URL', async ({ page }) => {
  let reads = 0, connectionRestored = false;
  await page.route('**/api/public/bookings/987650', route => {
    reads++;
    assertHeaderOnly(route.request(), 987650, mockToken);
    if (!connectionRestored) return route.abort('failed');
    return route.fulfill({ json: snapshot() });
  });
  await page.goto(`/booking/987650#${mockToken}`);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: 'ჯავშნის გაუქმება', exact: true })).toHaveCount(0);
  const failedReads = reads;
  connectionRestored = true;
  await page.getByRole('button', { name: 'ხელახლა ცდა', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'ჯავშნის მართვა', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'ჯავშნის გაუქმება', exact: true })).toBeVisible();
  expect(reads).toBeGreaterThan(failedReads);
});
