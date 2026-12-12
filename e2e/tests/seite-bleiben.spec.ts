import { expect, test } from '@playwright/test';
import { ssoLogin } from './helpers.ts';

// Navigations on the same page (paging, filters) keep scroll position and focus (0.43.0).
test('Blättern bleibt an der Stelle und behält den Fokus', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 480 });
  await ssoLogin(page, 'redaktion');
  const stelle = page.getByText(/^\d+ von \d+:/);
  // the Spielplan arrives shortly after the test server starts
  await expect(async () => {
    await page.goto('/inhalte/vorlagen');
    await expect(stelle).toContainText('1 von', { timeout: 2000 });
  }).toPass({ timeout: 60_000 });
  const weiter = page.getByRole('link', { name: 'Nächste', exact: true });
  await weiter.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 40));
  const vorher = await page.evaluate(() => window.scrollY);
  expect(vorher).toBeGreaterThan(0);
  await weiter.focus();
  await page.keyboard.press('Enter');
  await expect(stelle).toContainText('2 von');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(vorher, -1);
  await expect(weiter).toBeFocused();
  // another page starts at the top
  await page.getByRole('link', { name: 'Kampagnen' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Kampagnen' })).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});
