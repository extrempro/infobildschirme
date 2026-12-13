import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin } from './helpers.ts';

// Group search in the directory (0.78.0): delegated token of the IT person, only on demand.
test.describe('SSO-Gruppen suchen', () => {
  test('IT verbindet, sucht und übernimmt eine Gruppe', async ({ page }) => {
    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/gruppen');
    const karte = page.getByRole('region', { name: 'Gruppe im Verzeichnis suchen' });
    await expect(karte).toContainText('mit deinen eigenen Rechten');
    await expectNoSeriousA11yViolations(page);

    // sign in once more at the identity provider
    await karte.getByRole('link', { name: 'Mit dem Verzeichnis verbinden' }).click();
    await page.getByRole('link', { name: 'Als [Name IT] anmelden' }).click();
    await expect(page).toHaveURL(/\/verwaltung\/gruppen\?entra=verbunden$/);
    await expect(
      page.getByRole('status').filter({ hasText: 'Gruppensuche verbunden' }),
    ).toBeVisible();

    // too short, then a hit
    const feld = karte.getByLabel('Gruppenname');
    await feld.fill('x');
    await karte.getByRole('button', { name: 'Suchen' }).click();
    await expect(karte.getByText('Gib mindestens 2 Zeichen ein.')).toBeVisible();
    await feld.fill('foyer');
    await karte.getByRole('button', { name: 'Suchen' }).click();
    await expect(karte.getByText('1 Gruppe', { exact: true })).toBeVisible();
    await expect(karte.getByText('Personal Foyer')).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await karte.getByRole('link', { name: 'Personal Foyer übernehmen' }).click();
    const gruppe = page.getByLabel('Gruppe (Kennung im Identity Provider)');
    await expect(gruppe).toHaveValue('grp-personal-foyer');
    await expect(page.getByText('Aus der Suche: Personal Foyer')).toBeVisible();

    await page
      .getByRole('combobox', { name: 'Rolle' })
      .selectOption({ label: 'Hinweise schreiben' });
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Zuordnung gespeichert.' }),
    ).toBeVisible();
    await expect(page.getByRole('row', { name: /grp-personal-foyer/ })).toBeVisible();
    // clean up (profiles share the database)
    await page.getByRole('button', { name: /^Zuordnung entfernen: grp-personal-foyer/ }).click();
    await expect(page.getByRole('row', { name: /grp-personal-foyer/ })).toHaveCount(0);
  });

  test('ohne Verbindung kein Suchen; nur die IT darf verbinden', async ({ page }) => {
    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/gruppen?q=foyer');
    // a new session has no token, even with a search in the address
    await expect(page.getByRole('link', { name: 'Mit dem Verzeichnis verbinden' })).toBeVisible();
    await expect(page.getByLabel('Gruppenname')).toHaveCount(0);
    await page.context().clearCookies();

    await ssoLogin(page, 'redaktion');
    const r = await page.goto('/verwaltung/gruppen/entra');
    expect(r?.status()).toBe(403);
  });
});
