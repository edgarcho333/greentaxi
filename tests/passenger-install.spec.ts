import { test, expect, type Page } from '@playwright/test';

const android = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36';
const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1';
const dialog = (page: Page) => page.getByRole('dialog', { name: 'გადმოწერეთ Green Taxi აპლიკაცია' });

test.describe('Android passenger app offer', () => {
  test.use({ userAgent: android, viewport: { width: 360, height: 740 } });
  test('the offer opens with the Google Play link, can be dismissed and reopened in the same tab', async ({ page }) => {
    await page.goto('/');
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page)).toContainText('დაადასტურებს ან უარყოფს');
    await expect(dialog(page).getByRole('link', { name: 'გადმოწერა Google Play-დან' }))
      .toHaveAttribute('href', 'https://play.google.com/store/apps/details?id=ge.greentaxi.passenger');
    await dialog(page).getByRole('button', { name: 'დაჯავშნის გაგრძელება საიტზე' }).click();
    await expect(dialog(page)).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'დაჯავშნე მგზავრობა' })).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'აპის გადმოწერა' }).click();
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'აპის გადმოწერა' })).toBeFocused();
  });
});

test.describe('iPhone passenger app offer', () => {
  test.use({ userAgent: iphone, viewport: { width: 320, height: 600 } });
  test('App Store link appears immediately and fits a small phone', async ({ page }) => {
    await page.goto('/');
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page).getByRole('link', { name: 'გადმოწერა App Store-დან' }))
      .toHaveAttribute('href', 'https://apps.apple.com/app/id6850177913');
    await expect(dialog(page).getByRole('button', { name: 'დაჯავშნის გაგრძელება საიტზე' })).toBeVisible();
    expect(await dialog(page).evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    await page.screenshot({ path: test.info().outputPath('passenger-install-iphone.png') });
  });
  test('installed standalone mode starts with booking navigation, never an install popup', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    await page.goto('/');
    await expect(page.locator('.public-hero').getByRole('link', { name: 'ჩემი ჯავშნები' })).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
  });
});

test('passenger page shows App Store & Google Play badges and keeps manifests scoped', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'დაჯავშნე მგზავრობა' })).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('.public-hero-badges a').first()).toHaveAttribute('href', 'https://apps.apple.com/app/id6850177913');
  await expect(page.locator('.public-hero-badges a').nth(1)).toHaveAttribute('href', 'https://play.google.com/store/apps/details?id=ge.greentaxi.passenger');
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
