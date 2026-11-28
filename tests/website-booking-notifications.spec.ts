import { existsSync } from 'node:fs';
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { operatorSessionPath } from './helpers/operator-session';

const employee = { login: 'browser_test', name: 'სატესტო თანამშრომელი', password: 'test-only-local-password-123' };
type Counts = { calls: number; bookings: number; total: number; website: number; lastWebsiteId: number | null; lastCreatedWebsiteId: number | null };
type ShownNotification = { channel: 'worker' | 'desktop'; title: string; options: NotificationOptions };
type NotificationMetrics = { permissionRequests: number; gestures: boolean[]; shown: ShownNotification[]; closed: number; registrations: string[] };
type NotificationControl = { permission: NotificationPermission; reply: NotificationPermission; hidden: boolean; metrics: NotificationMetrics };
type NotificationWindow = Window & { __websiteNotifications?: NotificationControl; __websiteNotificationMessages?: EventTarget };
let admin: APIRequestContext;

test.beforeAll(async ({ playwright, baseURL }, info) => {
  const state = operatorSessionPath(info.config.metadata.fixtureDatabasePath);
  admin = await playwright.request.newContext({ baseURL, ...(existsSync(state) ? { storageState: state } : {}) });
});
test.afterAll(async () => { await admin?.dispose(); });

const snapshot = (website: number, pending: number | null, created: number | null): Counts => ({ calls: 0, bookings: website, total: website, website, lastWebsiteId: pending, lastCreatedWebsiteId: created });

async function notificationFixture(page: Page, initial: Counts, options: { reply?: NotificationPermission; supported?: boolean; worker?: boolean } = {}) {
  const session = await (await admin.get('/api/auth/session')).json();
  if (!session.user) expect((await admin.post(session.needsSetup ? '/api/auth/setup' : '/api/auth/login', { data: employee })).ok()).toBeTruthy();
  let counts = initial;
  await page.route('**/api/admin/incoming-counts', route => route.fulfill({ json: counts }));
  await page.addInitScript(({ reply, supported, worker }) => {
    const metrics: NotificationMetrics = { permissionRequests: 0, gestures: [], shown: [], closed: 0, registrations: [] };
    const savedPermission = sessionStorage.getItem('__testWebsiteNotificationPermission');
    const control: NotificationControl = { permission: savedPermission === 'granted' || savedPermission === 'denied' ? savedPermission : 'default', reply, hidden: false, metrics };
    const target = new EventTarget();
    (window as NotificationWindow).__websiteNotifications = control;
    (window as NotificationWindow).__websiteNotificationMessages = target;
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => control.hidden ? 'hidden' : 'visible' });

    const active: { tag: string | undefined; data: NotificationOptions['data']; close: () => void }[] = [];
    const registration = {
      scope: `${location.origin}/admin`,
      active: { scriptURL: `${location.origin}/admin-notifications-sw.js`, state: 'activated' },
      async showNotification(title: string, options: NotificationOptions = {}) {
        metrics.shown.push({ channel: 'worker', title, options });
        const item = { tag: options.tag, data: options.data, close: () => { metrics.closed++; const index = active.indexOf(item); if (index >= 0) active.splice(index, 1); } };
        active.push(item);
      },
      async getNotifications(options: { tag?: string } = {}) { return active.filter(item => !options.tag || item.tag === options.tag); },
    };
    if (worker) Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: {
      register: async (path: string) => { metrics.registrations.push(path); return registration; },
      getRegistration: async () => registration,
      ready: Promise.resolve(registration),
      addEventListener: target.addEventListener.bind(target),
      removeEventListener: target.removeEventListener.bind(target),
    } });
    else { Reflect.deleteProperty(navigator, 'serviceWorker'); Reflect.deleteProperty(Object.getPrototypeOf(navigator), 'serviceWorker'); }
    class FakeNotification {
      static get permission() { return control.permission; }
      static requestPermission() {
        metrics.permissionRequests++; metrics.gestures.push(navigator.userActivation.isActive);
        control.permission = control.reply; sessionStorage.setItem('__testWebsiteNotificationPermission', control.permission); return Promise.resolve(control.permission);
      }
      onclick: (() => void) | null = null;
      constructor(title: string, options: NotificationOptions = {}) { metrics.shown.push({ channel: 'desktop', title, options }); }
      close() { metrics.closed++; }
    }
    if (supported) Object.defineProperty(window, 'Notification', { configurable: true, value: FakeNotification });
    else Reflect.deleteProperty(window, 'Notification');
  }, { reply: options.reply ?? 'granted', supported: options.supported ?? true, worker: options.worker ?? true });
  await page.context().addCookies((await admin.storageState()).cookies);
  const response = page.waitForResponse(result => new URL(result.url()).pathname === '/api/admin/incoming-counts');
  await page.goto('/admin');
  await (await response).finished();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const toggle = page.locator('[data-website-booking-notifications]');
  await expect(toggle).toBeVisible();
  await expect(page.locator('[data-website-bookings-count]')).toHaveText(String(initial.website));
  return {
    toggle,
    setCounts(next: Counts) { counts = next; },
    async poll(next: Counts) {
      counts = next;
      const response = page.waitForResponse(result => new URL(result.url()).pathname === '/api/admin/incoming-counts');
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await (await response).finished();
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      await expect(page.locator('[data-website-bookings-count]')).toHaveText(String(next.website));
    },
    metrics: () => page.evaluate(() => (window as NotificationWindow).__websiteNotifications!.metrics),
  };
}

test('browser notifications require an explicit gesture and only announce new waiting website requests independently of sound', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  const fixture = await notificationFixture(page, snapshot(2, 10, 20));
  await expect(fixture.toggle).toHaveAttribute('aria-pressed', 'false');
  expect(await fixture.metrics()).toMatchObject({ permissionRequests: 0, shown: [] });
  await fixture.poll(snapshot(2, 21, 21));
  expect(await fixture.metrics()).toMatchObject({ permissionRequests: 0, shown: [] });

  await fixture.toggle.click();
  await expect(fixture.toggle).toHaveAttribute('aria-pressed', 'true');
  expect(await fixture.metrics()).toMatchObject({ permissionRequests: 1, gestures: [true], shown: [] });
  await expect(page.locator('[data-website-booking-sound]')).toHaveAttribute('aria-pressed', 'false');
  await fixture.poll(snapshot(3, 19, 21)); // Restored request, below the all-created high-water mark.
  await fixture.poll(snapshot(3, 19, 21));
  expect((await fixture.metrics()).shown).toHaveLength(0);
  await fixture.poll(snapshot(3, 22, 22)); // Same total, one handled and one new.
  await expect.poll(async () => (await fixture.metrics()).shown.length).toBe(1);
  const first = (await fixture.metrics()).shown[0];
  expect(first.channel).toBe('worker');
  expect(first.options.tag).toBe('greentaxi-website-bookings');
  expect(first.options.silent).toBe(true);
  expect(first.title).toContain('Green');
  expect(JSON.stringify(first)).not.toMatch(/phone|address|ტელეფონი|მისამართი/i);
  await fixture.poll(snapshot(3, 22, 22));
  await fixture.poll(snapshot(0, null, 23)); // New request already cancelled before this poll.
  await fixture.poll(snapshot(1, 23, 23)); // Restoring it is not new intake.
  expect((await fixture.metrics()).shown).toHaveLength(1);

  await fixture.toggle.click();
  await expect(fixture.toggle).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(async () => (await fixture.metrics()).closed).toBeGreaterThan(0);
  await fixture.poll(snapshot(1, 24, 24));
  await fixture.toggle.click();
  await expect(fixture.toggle).toHaveAttribute('aria-pressed', 'true');
  expect((await fixture.metrics()).shown).toHaveLength(1);
  await fixture.poll(snapshot(1, 25, 25));
  await expect.poll(async () => (await fixture.metrics()).shown.length).toBe(2);
  expect((await fixture.metrics()).permissionRequests).toBe(1);
  expect(errors).toEqual([]);
});

test('enabled notifications keep checking in a hidden tab and a notification click opens only the website inbox', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const fixture = await notificationFixture(page, snapshot(0, null, 100));
  await fixture.toggle.click();
  await expect(fixture.toggle).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.evaluate(() => { (window as NotificationWindow).__websiteNotifications!.hidden = true; document.dispatchEvent(new Event('visibilitychange')); });
  fixture.setCounts(snapshot(1, 101, 101));
  await expect.poll(async () => (await fixture.metrics()).shown.length, { timeout: 8_000 }).toBe(1);
  await page.evaluate(() => {
    (window as NotificationWindow).__websiteNotifications!.hidden = false;
    (window as NotificationWindow).__websiteNotificationMessages!.dispatchEvent(new MessageEvent('message', {
      data: { type: 'GREENTAXI_OPEN_WEBSITE_BOOKINGS', tag: 'greentaxi-website-bookings' }, origin: location.origin,
    }));
  });
  await expect(page.locator('[data-website-bookings-dialog]')).toBeVisible();
  await expect(page.locator('[data-website-booking-editor]')).toHaveCount(0);
  await expect(page.locator('[data-website-booking-sound]')).toHaveAttribute('aria-pressed', 'false');
});

test('a blocked permission is explained without repeat prompts or notifications', async ({ page }) => {
  const fixture = await notificationFixture(page, snapshot(0, null, 200), { reply: 'denied' });
  await fixture.toggle.click();
  await expect(fixture.toggle).toHaveAttribute('aria-pressed', 'false');
  expect(await fixture.metrics()).toMatchObject({ permissionRequests: 1, gestures: [true], shown: [] });
  await expect(page.locator('.admin-website-notifications')).toContainText(/ბრაუზერ|პარამეტრ/);
  await fixture.toggle.click();
  await fixture.poll(snapshot(1, 201, 201));
  expect(await fixture.metrics()).toMatchObject({ permissionRequests: 1, shown: [] });
});

test('the notification URL opens the website inbox after login without opening an editor or discarding other query values', async ({ page }) => {
  await notificationFixture(page, snapshot(0, null, 600));
  await page.goto('/admin?websiteBookings=1&source=notification-test');
  await expect(page.locator('[data-website-bookings-dialog]')).toBeVisible();
  await expect(page.locator('[data-website-booking-editor]')).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get('websiteBookings')).toBeNull();
  expect(new URL(page.url()).searchParams.get('source')).toBe('notification-test');
});

test('a saved granted preference survives reload, deduplicates other tabs, and respects a revoked permission', async ({ page }) => {
  const fixture = await notificationFixture(page, snapshot(0, null, 500));
  await fixture.toggle.click();
  await expect(fixture.toggle).toHaveAttribute('aria-pressed', 'true');
  const loaded = page.waitForResponse(result => new URL(result.url()).pathname === '/api/admin/incoming-counts');
  await page.reload();
  await (await loaded).finished();
  await expect(fixture.toggle).toHaveAttribute('aria-pressed', 'true');
  expect(await fixture.metrics()).toMatchObject({ permissionRequests: 0, shown: [] });
  await fixture.poll(snapshot(1, 501, 501));
  await expect.poll(async () => (await fixture.metrics()).shown.length).toBe(1);
  await page.evaluate(() => localStorage.setItem('greentaxi_website_booking_notifications_last_id', '503'));
  await fixture.poll(snapshot(1, 503, 503));
  expect((await fixture.metrics()).shown).toHaveLength(1);
  await page.evaluate(() => { (window as NotificationWindow).__websiteNotifications!.permission = 'denied'; window.dispatchEvent(new Event('focus')); });
  await expect(fixture.toggle).toHaveAttribute('aria-pressed', 'false');
  await fixture.poll(snapshot(1, 504, 504));
  expect(await fixture.metrics()).toMatchObject({ permissionRequests: 0 });
  expect((await fixture.metrics()).shown).toHaveLength(1);
});

test('desktop notifications still work where service workers are unavailable', async ({ page }) => {
  const fixture = await notificationFixture(page, snapshot(0, null, 300), { worker: false });
  await fixture.toggle.click();
  await expect(fixture.toggle).toHaveAttribute('aria-pressed', 'true');
  await fixture.poll(snapshot(1, 301, 301));
  await expect.poll(async () => (await fixture.metrics()).shown.length).toBe(1);
  expect((await fixture.metrics()).shown[0].channel).toBe('desktop');
});

test('unsupported browsers show an explanation and never request permission', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  const fixture = await notificationFixture(page, snapshot(0, null, 400), { supported: false, worker: false });
  await expect(fixture.toggle).toBeDisabled();
  await expect(page.locator('.admin-website-notifications')).toContainText(/ბრაუზერ|მხარდაჭერ|ხელმისაწვდომ/);
  await fixture.poll(snapshot(1, 401, 401));
  expect(await fixture.metrics()).toMatchObject({ permissionRequests: 0, shown: [] });
  expect(errors).toEqual([]);
});
