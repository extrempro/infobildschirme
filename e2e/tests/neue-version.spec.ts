import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin } from './helpers.ts';

// an open page notices a new release and offers „Neu laden“.
test('Hinweis zum Neuladen nach einem neuen Release', async ({ page }) => {
  await ssoLogin(page, 'it');
  await page.clock.install();
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
  const hinweis = page.getByTestId('neue-version');
  await page.clock.runFor(61_000);
  await expect(hinweis).toHaveCount(0);
  // the server now answers with another build
  await page.route('**/_app/version.json', (r) =>
    r.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: 'neu' }) }),
  );
  await page.clock.runFor(61_000);
  await expect(hinweis).toContainText('Eine neue Version ist eingespielt.');
  await expect(hinweis.getByRole('button', { name: 'Neu laden' })).toBeVisible();
  // light on the dark notice, no white button (axe missed white on white in 0.132.0)
  const neuLaden = hinweis.getByRole('button', { name: 'Neu laden' });
  await expect(neuLaden).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(neuLaden).toHaveCSS('color', 'rgb(255, 255, 255)');
  await hinweis.screenshot({ path: test.info().outputPath('hinweis.png') });
  await expectNoSeriousA11yViolations(page);
  await hinweis.getByRole('button', { name: 'Hinweis schließen' }).click();
  await expect(hinweis).toHaveCount(0);
});
