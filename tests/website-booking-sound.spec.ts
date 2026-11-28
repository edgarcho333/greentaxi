import { existsSync } from 'node:fs';
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { operatorSessionPath } from './helpers/operator-session';

const employee = { login: 'browser_test', name: 'სატესტო თანამშრომელი', password: 'test-only-local-password-123' };
type Counts = { calls: number; bookings: number; total: number; website: number; lastWebsiteId: number | null; lastCreatedWebsiteId: number | null };
type Metrics = { contexts: number; resumes: number; closes: number; beeps: number; activated: boolean[] };
type AudioWindow = Window & { __websiteAudio?: Metrics; __finishWebsiteSound?: () => void };
let admin: APIRequestContext;

test.beforeAll(async ({ playwright, baseURL }, info) => {
  const state = operatorSessionPath(info.config.metadata.fixtureDatabasePath);
  admin = await playwright.request.newContext({ baseURL, ...(existsSync(state) ? { storageState: state } : {}) });
});
test.afterAll(async () => { await admin?.dispose(); });

async function soundFixture(page: Page, initial: Counts) {
  const session = await (await admin.get('/api/auth/session')).json();
  if (!session.user) expect((await admin.post(session.needsSetup ? '/api/auth/setup' : '/api/auth/login', { data: employee })).ok()).toBeTruthy();
  let counts = initial;
  const requests: string[] = [];
  page.on('request', request => requests.push(new URL(request.url()).pathname));
  await page.route('**/api/admin/incoming-counts', route => route.fulfill({ json: counts }));
  await page.addInitScript(() => {
    const metrics: Metrics = { contexts: 0, resumes: 0, closes: 0, beeps: 0, activated: [] };
    (window as AudioWindow).__websiteAudio = metrics;
    class FakeAudioContext {
      state = 'suspended'; currentTime = 0; destination = {};
      onstatechange: (() => void) | null = null;
      constructor() { metrics.contexts++; }
      resume() { metrics.resumes++; metrics.activated.push(navigator.userActivation.isActive); this.state = 'running'; this.onstatechange?.(); return Promise.resolve(); }
      close() { metrics.closes++; this.state = 'closed'; this.onstatechange?.(); return Promise.resolve(); }
      createOscillator() {
        const oscillator = { frequency: { setValueAtTime() {} }, connect() {}, disconnect() {}, start() { metrics.beeps++; }, stop() {}, onended: null as (() => void) | null };
        (window as AudioWindow).__finishWebsiteSound = () => oscillator.onended?.();
        return oscillator;
      }
      createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, disconnect() {} }; }
    }
    Object.defineProperty(window, 'AudioContext', { configurable: true, value: FakeAudioContext });
  });
  await page.context().addCookies((await admin.storageState()).cookies);
  const initialResponse = page.waitForResponse(result => new URL(result.url()).pathname === '/api/admin/incoming-counts');
  await page.goto('/admin');
  await (await initialResponse).finished();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const toggle = page.locator('[data-website-booking-sound]');
  await expect(toggle).toBeVisible();
  await expect(page.locator('[data-website-bookings-count]')).toHaveText(String(initial.website));
  return {
    toggle, requests,
    async poll(next: Counts) {
      counts = next;
      const response = page.waitForResponse(result => new URL(result.url()).pathname === '/api/admin/incoming-counts');
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await (await response).finished();
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      await expect(page.locator('[data-website-bookings-count]')).toHaveText(String(next.website));
    },
    metrics: () => page.evaluate(() => (window as AudioWindow).__websiteAudio!),
    finish: () => page.evaluate(() => (window as AudioWindow).__finishWebsiteSound?.()),
  };
}
const snapshot = (website: number, pending: number | null, created: number | null): Counts => ({ calls: 0, bookings: website, total: website, website, lastWebsiteId: pending, lastCreatedWebsiteId: created });

test('sound starts only after activation and follows new website IDs, not backlog, repeats, restores or muted updates', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  const fixture = await soundFixture(page, snapshot(2, 10, 20));
  await expect(fixture.toggle).toHaveAttribute('aria-pressed', 'false');
  expect(await fixture.metrics()).toMatchObject({ contexts: 0, beeps: 0 });
  await fixture.toggle.click();
  await expect(fixture.toggle).toHaveAttribute('aria-pressed', 'true');
  expect(await fixture.metrics()).toMatchObject({ contexts: 1, resumes: 1, activated: [true], beeps: 0 });

  await fixture.poll(snapshot(3, 15, 20)); // Restored historical request.
  await fixture.poll(snapshot(3, 15, 20)); // Repeated poll.
  expect((await fixture.metrics()).beeps).toBe(0);
  await fixture.poll(snapshot(3, 21, 21)); // Same count, one handled + one new.
  await expect.poll(async () => (await fixture.metrics()).beeps).toBe(1);
  await fixture.poll(snapshot(4, 22, 22)); // A second request during the loud alert.
  expect((await fixture.metrics()).beeps).toBe(1); // Do not stack sounds and distort them.
  await fixture.finish();
  await fixture.poll(snapshot(2, 20, 21));
  await fixture.poll(snapshot(0, null, 22)); // A new request was already cancelled.
  await fixture.poll(snapshot(1, 22, 22)); // Restoring it must stay silent.
  expect((await fixture.metrics()).beeps).toBe(1);
  await fixture.poll(snapshot(1, 23, 23));
  await expect.poll(async () => (await fixture.metrics()).beeps).toBe(2);

  await fixture.toggle.click();
  await expect(fixture.toggle).toHaveAttribute('aria-pressed', 'false');
  expect((await fixture.metrics()).closes).toBe(1);
  await fixture.poll(snapshot(1, 24, 24));
  await fixture.toggle.click();
  await expect(fixture.toggle).toHaveAttribute('aria-pressed', 'true');
  expect((await fixture.metrics()).beeps).toBe(2); // No replay after enabling.
  await fixture.poll(snapshot(1, 25, 25));
  await expect.poll(async () => (await fixture.metrics()).beeps).toBe(3);
  expect(fixture.requests.filter(path => path === '/api/admin/website-bookings')).toHaveLength(0);

  // Exercise the actual logout/unmount UI without revoking the shared server
  // session used by other browser specs in this isolated test run.
  await page.route('**/api/auth/logout', route => route.fulfill({ json: { ok: true } }));
  await page.getByRole('button', { name: 'გასვლა', exact: true }).click();
  await expect(page.locator('.auth-card')).toBeVisible();
  expect((await fixture.metrics()).closes).toBe(2);
  expect(errors).toEqual([]);
});

test('saved preference requires activation after reload, deduplicates a played ID, and fits a 320px header', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const fixture = await soundFixture(page, snapshot(0, null, 100));
  await fixture.toggle.click();
  await expect(fixture.toggle).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => localStorage.getItem('greentaxi_website_booking_sound'))).toBe('on');
  const reloadedCounts = page.waitForResponse(response => new URL(response.url()).pathname === '/api/admin/incoming-counts');
  await page.reload();
  await (await reloadedCounts).finished();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect(fixture.toggle).toBeVisible();
  await expect(fixture.toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(fixture.toggle).toHaveText('ხმის გააქტიურება');
  expect(await fixture.metrics()).toMatchObject({ contexts: 0, beeps: 0 });
  await fixture.poll(snapshot(1, 101, 101)); // Locked audio still advances baseline.
  await fixture.toggle.click();
  await expect(fixture.toggle).toHaveAttribute('aria-pressed', 'true');
  expect((await fixture.metrics()).beeps).toBe(0);
  await page.evaluate(() => localStorage.setItem('greentaxi_website_booking_sound_last_id', '102'));
  await fixture.poll(snapshot(1, 102, 102)); // Another tab already sounded it.
  expect((await fixture.metrics()).beeps).toBe(0);
  await fixture.poll(snapshot(1, 103, 103));
  await expect.poll(async () => (await fixture.metrics()).beeps).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(fixture.toggle.locator('button')).toHaveCount(0);
});
