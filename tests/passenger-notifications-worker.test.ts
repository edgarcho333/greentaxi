import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

test('passenger notifications show either decision without passenger data and open only an on-device booking lookup', async () => {
  const handlers = new Map<string, (event: object) => void>();
  const shown: { title: string; options: { body: string; data: unknown } }[] = [];
  const urls: string[] = [];
  runInNewContext(readFileSync(new URL('../public/passenger-sw.js', import.meta.url), 'utf8'), { self: {
    addEventListener: (name: string, fn: (event: object) => void) => handlers.set(name, fn),
    registration: { showNotification: async (title: string, options: typeof shown[number]['options']) => { shown.push({ title, options }); } },
    clients: { openWindow: async (url: string) => { urls.push(url); } },
  } });
  const promises: Promise<unknown>[] = [];
  const waitUntil = (result: Promise<unknown>) => promises.push(result);
  for (const decision of ['confirmed', 'rejected', 'unexpected']) {
    handlers.get('push')!({ data: { json: () => ({ bookingId: 24, decision, name: 'never expose', token: 'never copy', url: 'https://external.invalid' }) }, waitUntil });
  }
  handlers.get('push')!({ data: { json: () => { throw new Error('broken payload'); } }, waitUntil });
  assert.deepEqual(shown.map(n => n.options.body), ['თქვენი ჯავშანი დადასტურებულია.', 'თქვენი განაცხადი უარყოფილია.']);
  assert.equal(/never|https:/i.test(JSON.stringify(shown)), false);
  handlers.get('notificationclick')!({ notification: { close() {}, data: shown[0].options.data }, waitUntil });
  handlers.get('notificationclick')!({ notification: { close() {}, data: { type: 'passenger-booking', bookingId: 'https://external.invalid' } }, waitUntil });
  await Promise.all(promises);
  assert.deepEqual(urls, ['/booking#notification-24']);
});
