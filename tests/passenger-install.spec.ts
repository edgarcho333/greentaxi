import { test, expect, type Page } from '@playwright/test';

const android = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36';
const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1';
const dialog = (page: Page) => page.getByRole('dialog', { name: 'დაამატეთ GreenTaxi მთავარ ეკრანზე' });

test.describe('Android passenger installation', () => {
  test.use({ userAgent: android, viewport: { width: 360, height: 740 } });
  test('the offer opens without a gesture, can be dismissed and reopened in the same tab', async ({ page }) => {
    await page.goto('/');
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page)).toContainText('დაადასტურებს ან უარყოფს');
    await dialog(page).getByRole('button', { name: 'როგორ დავამატო?' }).click();
    await expect(dialog(page)).toContainText('Add to Home screen');
    await dialog(page).getByRole('button', { name: 'დაჯავშნის გაგრძელება' }).click();
    await expect(dialog(page)).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'დაჯავშნე მგზავრობა' })).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'აპის დამატება' }).click();
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'აპის დამატება' })).toBeFocused();
  });
  test('a native install event delivered before React is consumed only by a button tap', async ({ page }) => {
    let release!: () => void;
    const entry = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/src/main.tsx', async route => { await entry; await route.continue(); });
    const navigating = page.goto('/', { waitUntil: 'load' });
    try {
      await page.waitForFunction(() => !!window.greenTaxiPassengerInstall);
      const prevented = await page.evaluate(() => {
        const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
          prompt: async () => { document.documentElement.dataset.testPrompted = 'yes'; },
          userChoice: Promise.resolve({ outcome: 'accepted' }),
        });
        window.dispatchEvent(event);
        return event.defaultPrevented;
      });
      expect(prevented).toBeTruthy();
    } finally { release(); }
    await navigating;
    await expect(dialog(page)).toBeVisible();
    await expect(page.locator('html')).not.toHaveAttribute('data-test-prompted', 'yes');
    await dialog(page).getByRole('button', { name: 'აპის დაყენება' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-test-prompted', 'yes');
    await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.locator('.public-hero').getByRole('link', { name: 'ჩემი ჯავშნები' })).toHaveAttribute('href', '/booking');
  });
});

test.describe('iPhone passenger installation', () => {
  test.use({ userAgent: iphone, viewport: { width: 320, height: 600 } });
  test('instructions appear immediately and fit a small phone', async ({ page }) => {
    await page.goto('/');
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page)).toContainText('Safari');
    await expect(dialog(page)).toContainText('Share');
    await expect(dialog(page)).toContainText('Add to Home Screen');
    await expect(dialog(page).getByRole('button', { name: 'დაჯავშნის გაგრძელება' })).toBeVisible();
    expect(await dialog(page).evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    await page.screenshot({ path: test.info().outputPath('passenger-install-iphone.png') });
  });
  test('installed app starts with booking navigation, never a second install popup', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    await page.goto('/');
    await expect(page.locator('.public-hero').getByRole('link', { name: 'ჩემი ჯავშნები' })).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
  });
});

test('only the passenger routes advertise its manifest; desktop can book immediately', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'დაჯავშნე მგზავრობა' })).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('head link[rel="manifest"]')).toHaveAttribute('href', '/passenger.webmanifest');
  const manifest = await (await request.get('/passenger.webmanifest')).json();
  expect(manifest).toMatchObject({ id: '/', scope: '/', start_url: '/', display: 'standalone' });
  for (const icon of manifest.icons) {
    const res = await request.get(icon.src);
    expect(res.ok()).toBeTruthy();
    expect(res.headers()['content-type']).toContain('image/png');
  }
  await page.goto('/booking');
  await expect(page.locator('head link[rel="manifest"]')).toHaveAttribute('href', '/passenger.webmanifest');
  await page.goto('/admin');
  await expect(page.locator('head link[rel="manifest"]')).toHaveCount(0);
  await page.goto('/driver');
  await expect(page.locator('head link[rel="manifest"]')).toHaveAttribute('href', '/driver.webmanifest');
});
