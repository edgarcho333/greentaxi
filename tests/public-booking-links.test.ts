import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePublicBookingLink, publicBookingUrl, readPublicBookingLinks, rememberPublicBookingLink, PUBLIC_BOOKING_LINKS_KEY } from '../src/components/public-booking-links';
const token = `gtbooking_${'a'.repeat(43)}`;
const origin = 'https://green-taxi.ge';
function storage(initial = '') { let raw = initial; return { getItem: (_key: string) => raw, setItem: (key: string, value: string) => { assert.equal(key, PUBLIC_BOOKING_LINKS_KEY); raw = value; } }; }

test('personal booking links accept only same-origin exact id paths and opaque fragment capabilities', () => {
  assert.deepEqual(parsePublicBookingLink(`/booking/12#${token}`, 12, origin), { id: 12, token });
  assert.equal(publicBookingUrl({ id: 12, token }, origin), `${origin}/booking/12#${token}`);
  for (const value of [`https://other.test/booking/12#${token}`, `/booking/12?token=${token}`, `/booking/12?phone=555123456#${token}`, `/booking/012#${token}`, `/booking/-1#${token}`, '/booking/12', `/booking/12#${token} extra`, `javascript:alert(1)#${token}`, `https://user:pass@green-taxi.ge/booking/12#${token}`]) assert.equal(parsePublicBookingLink(value, 12, origin), null);
  assert.equal(parsePublicBookingLink(`/booking/13#${token}`, 12, origin), null);
});
test('browser-owned links are bounded and persist only validated id/token records without personal details', () => {
  const target = storage(JSON.stringify([{ id: 1, token, phone: 'test-only', goriAddress: 'test-only' }, { id: -1, token }, { id: 2, token: 'wrong' }]));
  assert.deepEqual(readPublicBookingLinks(target), [{ id: 1, token }]);
  for (let id = 2; id <= 26; id++) assert.equal(rememberPublicBookingLink({ id, token }, target), true);
  const values = JSON.parse(target.getItem(PUBLIC_BOOKING_LINKS_KEY));
  assert.equal(values.length, 20); assert.equal(values[0].id, 26); assert.equal(values.at(-1).id, 7);
  for (const value of values) assert.deepEqual(Object.keys(value).sort(), ['id', 'token']);
  assert.equal(rememberPublicBookingLink({ id: 26, token }, target), true);
  assert.equal(readPublicBookingLinks(target).length, 20);
});
test('malformed or unavailable browser storage does not block personal-link access', () => {
  assert.deepEqual(readPublicBookingLinks(storage('not JSON')), []);
  assert.deepEqual(readPublicBookingLinks(storage('x'.repeat(16_001))), []);
  const denied = { getItem: () => { throw new Error('private storage denied'); }, setItem: () => { throw new Error('private storage denied'); } };
  assert.deepEqual(readPublicBookingLinks(denied), []); assert.equal(rememberPublicBookingLink({ id: 12, token }, denied), false);
  assert.deepEqual(parsePublicBookingLink(`/booking/12#${token}`, 12, origin), { id: 12, token });
});
