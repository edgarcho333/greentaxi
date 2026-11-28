import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { test as base, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import type { CallInquiry } from '../src/api';
import { operatorSessionPath } from './helpers/operator-session';

const employee = { login: 'browser_test', name: 'სატესტო თანამშრომელი', password: 'test-only-local-password-123' };
const test = base.extend<{ browserErrors: string[] }>({
  browserErrors: [async ({ page }, use) => {
    const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
    await use(errors); expect(errors, 'Call priority changes must not interrupt the operator').toEqual([]);
  }, { auto: true }],
});
type Event = { eventId: string; phone: string; occurredAt: string; durationSeconds: number; phase: 'ringing' | 'answered' | 'completed'; kind: 'incoming' | 'missed' | 'rejected' };
type Inquiry = { id: number; event: Event };
let api: APIRequestContext;
let deviceId: number;
let headers: Record<string, string>;
let sequence = 0;
const calls: number[] = [];
const started = Date.now() - 120_000;

test.beforeAll(async ({ playwright, baseURL }, info) => {
  const state = operatorSessionPath(info.config.metadata.fixtureDatabasePath);
  api = await playwright.request.newContext({ baseURL, ...(existsSync(state) ? { storageState: state } : {}) });
  const session = await (await api.get('/api/auth/session')).json();
  if (!session.user) expect((await api.post(session.needsSetup ? '/api/auth/setup' : '/api/auth/login', { data: employee })).ok()).toBeTruthy();
  const paired = await api.post('/api/admin/devices', { data: { name: 'Active-call isolated browser fixture' } });
  expect(paired.status()).toBe(201);
  const result = await paired.json(); deviceId = result.device.id; headers = { Authorization: `Bearer ${result.token}` };
});
test.afterEach(async () => { for (const id of calls.splice(0)) expect((await api.post(`/api/admin/calls/${id}/delete`)).ok()).toBeTruthy(); });
test.afterAll(async () => {
  if (deviceId) expect((await api.patch(`/api/admin/devices/${deviceId}`, { data: { active: false } })).ok()).toBeTruthy();
  await api?.dispose();
});

async function send(event: Event): Promise<number> {
  const response = await api.post('/api/integrations/android/calls', { headers, data: event });
  expect(response.ok(), await response.text()).toBeTruthy(); return (await response.json()).id;
}
async function incoming(phase: Event['phase'] = 'ringing', kind: Event['kind'] = 'incoming'): Promise<Inquiry> {
  const order = ++sequence;
  const event: Event = { eventId: `active-priority-${randomUUID()}`, phone: `555893${String(100 + order).padStart(3, '0')}`, occurredAt: new Date(started + order * 1_000).toISOString(), durationSeconds: 0, phase, kind };
  const id = await send(event); calls.push(id); return { id, event };
}
async function stage(call: Inquiry, phase: Event['phase']) {
  expect(await send({ ...call.event, phase, durationSeconds: phase === 'completed' ? 95 : 0 })).toBe(call.id);
}
const row = (page: Page, id: number) => page.locator(`.admin-calls-table tbody tr[data-call-id="${id}"]`);
const passengers = (page: Page, id: number) => page.locator(`.admin-calls-table tbody tr[data-call-parent-id="${id}"]`);
const orderedCalls = (page: Page) => page.locator('.admin-calls-table tbody tr[data-call-id]');
async function ids(page: Page) { return orderedCalls(page).evaluateAll(rows => rows.map(value => Number(value.getAttribute('data-call-id')))); }
async function open(page: Page) {
  await page.context().addCookies((await api.storageState()).cookies); await page.goto('/admin');
  await page.getByRole('navigation', { name: 'ადმინისტრატორის ნავიგაცია', exact: true }).getByRole('button', { name: /^შემოსული/ }).click();
}
async function expectSelected(control: Locator, name: string) { await expect(control.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true'); }

test('an answered conversation stays above five newer calls and keeps both passenger drafts and text focus until completion', async ({ page }) => {
  test.setTimeout(60_000);
  const current = await incoming();
  const existing = await incoming('completed');
  await open(page); await expect.poll(() => ids(page)).toEqual([existing.id, current.id]);
  const first = row(page, current.id);
  await first.getByLabel('ტელეფონის ნომერი', { exact: true }).fill('555893901');
  const address = first.getByLabel('აყვანის მისამართი გორში', { exact: true });
  await address.fill('გორი, მიმდინარე ზარის პირველი მისამართი');
  await first.getByRole('group', { name: 'დღე', exact: true }).getByRole('button', { name: /^ხვალ/ }).click();
  await first.getByRole('group', { name: 'დრო', exact: true }).getByRole('button', { name: '09:30', exact: true }).click();
  await first.getByRole('group', { name: 'ადგილების რაოდენობა', exact: true }).getByRole('button', { name: /^3(?: ადგილი)?$/ }).click();
  for (const service of ['ბარგი', 'ძაღლი']) await first.getByRole('group', { name: 'დამატებითი სერვისები', exact: true }).getByRole('button', { name: service, exact: true }).click();
  await first.getByRole('group', { name: 'სასურველი ადგილი', exact: true }).getByRole('button', { name: 'წინ', exact: true }).click();
  await first.getByRole('button', { name: 'მგზავრის დამატება', exact: true }).click();
  const second = passengers(page, current.id).nth(1);
  await second.getByLabel('ტელეფონის ნომერი', { exact: true }).fill('555893902');
  await second.getByLabel('აყვანის მისამართი გორში', { exact: true }).fill('გორი, იმავე მანქანის მეორე მისამართი');
  await address.focus(); await address.evaluate(element => (element as HTMLTextAreaElement).setSelectionRange(5, 8, 'forward'));

  await stage(current, 'answered');
  await expect.poll(() => ids(page)).toEqual([current.id, existing.id]);
  await expect(first.locator('[data-call-status="answered"]')).toContainText('მიმდინარეობს');
  await expect(address).toBeFocused();
  const newcomers = [
    await incoming(), await incoming('completed'), await incoming('completed', 'missed'),
    await incoming('completed', 'rejected'), await incoming(),
  ];
  await expect.poll(() => ids(page)).toEqual([current.id, ...newcomers.toReversed().map(call => call.id), existing.id]);
  await expect(address).toBeFocused();
  await expect(passengers(page, current.id)).toHaveCount(2);
  await expect(first.getByLabel('ტელეფონის ნომერი', { exact: true })).toHaveValue('555 89 39 01');
  await expect(address).toHaveValue('გორი, მიმდინარე ზარის პირველი მისამართი');
  await expect(second.getByLabel('ტელეფონის ნომერი', { exact: true })).toHaveValue('555 89 39 02');
  await expect(second.getByLabel('აყვანის მისამართი გორში', { exact: true })).toHaveValue('გორი, იმავე მანქანის მეორე მისამართი');
  await expectSelected(first.getByRole('group', { name: 'დრო', exact: true }), '09:30');
  await expect(first.getByRole('group', { name: 'ადგილების რაოდენობა', exact: true }).getByRole('button', { name: /^3(?: ადგილი)?$/ })).toHaveAttribute('aria-pressed', 'true');
  for (const service of ['ბარგი', 'ძაღლი']) await expectSelected(first.getByRole('group', { name: 'დამატებითი სერვისები', exact: true }), service);
  await expectSelected(first.getByRole('group', { name: 'სასურველი ადგილი', exact: true }), 'წინ');
  await expect(first.getByRole('group', { name: 'დღე', exact: true }).getByRole('button', { name: /^ხვალ/ })).toHaveAttribute('aria-pressed', 'true');

  await stage(current, 'completed');
  await expect.poll(() => ids(page)).toEqual([...newcomers.toReversed().map(call => call.id), existing.id, current.id]);
  await expect(first.locator('[data-call-status="completed"]')).toContainText('დასრულებულია');
  await expect(address).toBeFocused();
  expect(await address.evaluate(element => [(element as HTMLTextAreaElement).selectionStart, (element as HTMLTextAreaElement).selectionEnd])).toEqual([5, 8]);
  await expect(passengers(page, current.id)).toHaveCount(2);
  await expect(address).toHaveValue('გორი, მიმდინარე ზარის პირველი მისამართი');
  await expectSelected(first.getByRole('group', { name: 'დრო', exact: true }), '09:30');
});

test('a legacy unpaged response keeps every answered conversation above ringing and releases each independently', async ({ page }) => {
  const older = await incoming('answered');
  const newer = await incoming();
  const ended = await incoming('completed');
  const expired = await incoming('answered');
  await page.route('**/api/admin/calls?**', async route => {
    const response = await route.fetch();
    const body = await response.json() as { calls: CallInquiry[]; total?: number; page?: number; pageSize?: number; activeSince?: string };
    delete body.total; delete body.page; delete body.pageSize; delete body.activeSince;
    for (const call of body.calls) if (call.id === expired.id) {
      call.createdAt = '2000-01-01T00:00:00.000Z'; delete call.callStatus;
    }
    body.calls.sort((first, second) => second.occurredAt.localeCompare(first.occurredAt) || second.id - first.id);
    await route.fulfill({ response, json: body });
  });
  await open(page); await expect.poll(() => ids(page)).toEqual([older.id, expired.id, ended.id, newer.id]);
  const address = row(page, older.id).getByLabel('აყვანის მისამართი გორში', { exact: true });
  await address.fill('გორი, სხვა მიმდინარე ზარის შენარჩუნებული ტექსტი'); await address.focus();
  await stage(newer, 'answered');
  await expect.poll(() => ids(page)).toEqual([newer.id, older.id, expired.id, ended.id]); await expect(address).toBeFocused();
  const ringing = await incoming();
  await expect.poll(() => ids(page)).toEqual([newer.id, older.id, ringing.id, expired.id, ended.id]); await expect(address).toBeFocused();
  await stage(newer, 'completed');
  await expect.poll(() => ids(page)).toEqual([older.id, ringing.id, expired.id, ended.id, newer.id]); await expect(address).toBeFocused();
  await stage(older, 'completed');
  await expect.poll(() => ids(page)).toEqual([ringing.id, expired.id, ended.id, newer.id, older.id]);
  await expect(address).toBeFocused(); await expect(address).toHaveValue('გორი, სხვა მიმდინარე ზარის შენარჩუნებული ტექსტი');
});

test('server priority cutoff overrides a wrong browser clock and uses receipt time instead of the phone clock', async ({ page }) => {
  const expired = await incoming('answered');
  const active = await incoming('answered');
  const ringing = await incoming();
  // Leave timers and calendar constructors alone; only skew the browser's
  // numeric clock so using a browser-derived cutoff would misclassify the tail.
  await page.addInitScript(() => { Date.now = () => 0; });
  await page.route('**/api/admin/calls?**', async route => {
    const response = await route.fetch();
    const body = await response.json() as { calls: CallInquiry[]; activeSince?: string };
    expect(typeof body.activeSince).toBe('string');
    const cutoff = Date.parse(body.activeSince!); expect(Number.isFinite(cutoff)).toBe(true);
    for (const call of body.calls) {
      if (call.id === expired.id) {
        call.createdAt = new Date(cutoff - 1).toISOString();
        call.occurredAt = new Date().toISOString();
      } else if (call.id === active.id) {
        call.createdAt = body.activeSince!;
        call.occurredAt = '2000-01-01T00:00:00.000Z';
      }
    }
    body.calls.sort((first, second) => second.occurredAt.localeCompare(first.occurredAt) || second.id - first.id);
    await route.fulfill({ response, json: body });
  });
  await open(page);
  await expect.poll(() => ids(page)).toEqual([active.id, expired.id, ringing.id]);
  await expect(row(page, active.id).locator('[data-call-status="answered"]')).toBeVisible();
  await expect(row(page, ringing.id).locator('[data-call-status="ringing"]')).toBeVisible();
});
