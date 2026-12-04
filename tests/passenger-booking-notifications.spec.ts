import { test, expect, type Page } from '@playwright/test';

const token = 'gtbooking_' + 'B'.repeat(43);
const endpoint = 'https://fcm.googleapis.com/fcm/send/test-device';
const privateLink = (id: number) => '/booking/' + id + '#' + token;

async function setup(page: Page) {
  await page.addInitScript(({ endpoint }) => {
    let current: object | null = null;
    Object.defineProperty(window, 'Notification', { configurable: true, value: { permission: 'granted' } });
    Object.defineProperty(window, 'PushManager', { configurable: true, value: function PushManager() {} });
    const registration = {
      active: { state: 'activated' }, scope: location.origin + '/',
      pushManager: {
        getSubscription: async () => sessionStorage.getItem('test-subscribed') ? subscription() : null,
        subscribe: async () => {
          if (!navigator.userActivation.isActive) throw new Error('Missing tap');
          sessionStorage.setItem('test-subscribed', '1');
          return subscription();
        },
      },
    };
    function subscription() {
      return current ??= {
        endpoint,
        toJSON: () => ({ endpoint, keys: { auth: 'test-auth', p256dh: 'test-key' } }),
        unsubscribe: async () => { sessionStorage.removeItem('test-subscribed'); current = null; return true; },
      };
    }
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: {
      register: async () => registration, ready: Promise.resolve(registration),
      addEventListener() {}, removeEventListener() {},
    } });
  }, { endpoint });
  await page.route('**/api/public/push/config', route => route.fulfill({ json: { publicKey: Buffer.alloc(65, 1).toString('base64url') } }));
  await page.route(/\/api\/public\/bookings\/\d+$/, route => {
    if (route.request().headers().authorization !== 'Bearer ' + token) return route.fulfill({ status: 404, json: {} });
    const id = Number(new URL(route.request().url()).pathname.split('/').at(-1));
    return route.fulfill({ json: {
      booking: { id, status: 'waiting', date: '2026-12-04', time: '13:00', direction: 'gori-tbilisi', bookingType: 'passenger',
        seats: 1, phone: '555000001', goriAddress: 'სატესტო', didubeName: 'დიდუბე', didubeAddress: '', luggage: false, dog: false },
      serverNow: '2026-12-03T10:00:00Z', cancellation: { allowed: true, deadline: null, reason: null },
    } });
  });
}

test('passenger enables booking decisions with a tap, future personal bookings bind on the same device and opt out stops binding', async ({ page }) => {
  await setup(page);
  // Origin-level permission alone (e.g. used for operator alerts) is insufficient.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('test-initial')) { sessionStorage.setItem('test-initial', '1'); sessionStorage.setItem('test-subscribed', '1'); }
  });
  const writes: number[] = [], removed: number[] = [];
  await page.route(/\/api\/public\/bookings\/\d+\/push$/, route => {
    const req = route.request();
    expect(req.headers().authorization === 'Bearer ' + token).toBe(true);
    const id = Number(new URL(req.url()).pathname.split('/').at(-2));
    if (req.method() === 'DELETE') {
      expect(req.postDataJSON()).toEqual({ endpoint });
      removed.push(id);
      return route.abort('internetdisconnected');
    }
    expect(req.method()).toBe('PUT');
    expect(req.postDataJSON()).toEqual({ endpoint, keys: { auth: 'test-auth', p256dh: 'test-key' } });
    expect(req.url().includes(token)).toBe(false);
    writes.push(id);
    return route.fulfill({ json: { subscribed: true } });
  });
  await page.goto(privateLink(41));
  const enable = page.getByRole('button', { name: 'შეტყობინებების ჩართვა', exact: true });
  await expect(enable).toBeEnabled();
  expect(writes).toEqual([]);
  await enable.click();
  const disable = page.getByRole('button', { name: 'შეტყობინებების გამორთვა', exact: true });
  await expect(disable).toBeVisible();
  expect(writes).toEqual([41]);
  await page.goto(privateLink(42));
  await expect(disable).toBeVisible();
  expect(writes).toEqual([41, 42]);
  await disable.click();
  await expect(enable).toBeEnabled();
  await expect.poll(() => removed).toEqual([42]);
  await page.goto(privateLink(43));
  await expect(enable).toBeEnabled();
  expect(writes).toEqual([41, 42]);
  await enable.click();
  await expect(disable).toBeVisible();
  expect(writes).toEqual([41, 42, 43]);
});

test('an isolated home-screen visitor can restore only the notified booking using its personal link', async ({ page, baseURL }) => {
  await setup(page);
  await page.goto('/booking#notification-44');
  const field = page.getByLabel('ჩასვით ჯავშნის სრული პირადი ბმული');
  await expect(field).toBeVisible();
  for (const invalid of ['https://other.invalid' + privateLink(44), baseURL + privateLink(45)]) {
    await field.fill(invalid);
    await page.getByRole('button', { name: 'ჯავშნის გახსნა', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('გადაამოწმეთ');
  }
  await field.fill(baseURL + privateLink(44));
  await page.getByRole('button', { name: 'ჯავშნის გახსნა', exact: true }).click();
  await expect(page.getByRole('button', { name: 'შეტყობინებების ჩართვა', exact: true })).toBeEnabled();
  await page.goto('/booking#notification-44');
  await expect(page.getByRole('heading', { name: 'ჯავშნის მართვა', exact: true })).toBeVisible();
  await expect(field).toHaveCount(0);
});
