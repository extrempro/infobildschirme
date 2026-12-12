import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin } from './helpers.ts';

// „Ansicht als …“ (from 0.65.0): the IT sees the app read-only as a role or an account.
test.describe('Ansicht als', () => {
  test('als Rolle: nur deren Bereiche, nichts wird gespeichert, beenden', async ({ page }) => {
    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/ansicht');
    await expect(page.getByRole('heading', { level: 1, name: 'Ansicht als …' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    const rolle = page.getByRole('region', { name: 'Als Rolle' });
    await rolle.getByLabel('Rolle').selectOption({ label: 'Redaktion' });
    await rolle.getByLabel('Bereich').selectOption({ label: 'Öffentlich' });
    await rolle.getByRole('button', { name: 'Ansicht starten' }).click();

    const balken = page.getByRole('region', { name: 'Ansicht als' });
    await expect(balken).toContainText('Du siehst die App als Rolle Redaktion');
    await expect(balken).toContainText('nur lesen');
    await expect(page.getByRole('link', { name: 'Verwaltung' })).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);

    // the IT pages are closed in this view
    const r = await page.goto('/verwaltung/benutzer');
    expect(r?.status()).toBe(403);

    // a change is refused on the server
    await page.goto('/inhalte/playlists/neu');
    await page.getByLabel('Name', { exact: true }).fill('Nur lesen');
    await page.getByRole('button', { name: 'Weiter: Folien' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'In dieser Ansicht wird nichts gespeichert.' }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/inhalte\/playlists\/neu$/);

    await balken.getByRole('button', { name: 'Ansicht beenden' }).click();
    await expect(page).toHaveURL(/\/verwaltung\/benutzer$/);
    await expect(page.getByRole('region', { name: 'Ansicht als' })).toHaveCount(0);
  });

  test('als Konto: vom Konto aus starten', async ({ page }) => {
    // the account of the editors exists after its first login
    await ssoLogin(page, 'redaktion');
    await page.context().clearCookies();
    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/benutzer');
    await page.getByRole('link', { name: '[Name Redaktion]' }).first().click();
    await page.getByRole('link', { name: 'Ansicht als [Name Redaktion]' }).click();
    const konto = page.getByRole('region', { name: 'Als Konto' });
    await expect(konto.getByLabel('Konto').locator('option:checked')).toContainText(
      '[Name Redaktion]',
    );
    await konto.getByRole('button', { name: 'Ansicht starten' }).click();
    const balken = page.getByRole('region', { name: 'Ansicht als' });
    await expect(balken).toContainText('Du siehst die App als [Name Redaktion]');
    await expect(balken).toContainText('Rollen-Stand der letzten Anmeldung');
    await balken.getByRole('button', { name: 'Ansicht beenden' }).click();
    await expect(page.getByRole('region', { name: 'Ansicht als' })).toHaveCount(0);
  });
});
