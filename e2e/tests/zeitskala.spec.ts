import { expect, test } from '@playwright/test';
import { ssoLogin } from './helpers.ts';

// The CSP drops inline style attributes from server-rendered HTML; positions must also be
// right after a full page load (0.73.0: the hour scale vanished after Ctrl+F5).
test('Zeitskala steht auch nach vollem Neuladen', async ({ page }, info) => {
  test.skip(info.project.name === 'handy', 'auf dem Handy nur Text, keine Zeitleiste');
  await ssoLogin(page, 'it');
  // a group, so that the schedule shows its table
  await page.goto('/bildschirme/gruppen');
  await page.getByLabel('Name', { exact: true }).fill(`Skala ${info.project.name} ${Date.now()}`);
  await page.getByRole('combobox', { name: 'Bereich' }).selectOption({ label: 'Öffentlich' });
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await page.goto('/zeitplaene');
  await page.reload();
  const xs = await page
    .locator('.skala span')
    .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().x)));
  expect(xs.length).toBeGreaterThan(2);
  expect(new Set(xs).size).toBe(xs.length);
});
