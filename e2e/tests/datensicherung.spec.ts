import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin } from './helpers.ts';

// Verwaltung › Datensicherung (spec 12.2). Settings are global (one run per profile). The E2E worker has no backup configured: the page
// says so in red and offers no „Jetzt sichern“; settings and checks can be saved anyway.
test.describe('Verwaltung › Datensicherung', () => {
  test.describe.configure({ mode: 'serial' });

  test('IT sieht die Warnung, stellt Uhrzeit und Aufbewahrung ein und trägt Prüfungen ein', async ({
    page,
  }) => {
    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/datensicherung');
    await expect(page).toHaveTitle('Datensicherung – Verwaltung – Infobildschirme');
    await expect(page.getByTestId('keine-sicherung')).toContainText('keine Sicherung eingerichtet');
    await expect(page.getByRole('button', { name: 'Jetzt sichern' })).toBeDisabled();
    await expectNoSeriousA11yViolations(page);

    const einstellungen = page.getByRole('region', { name: 'Einstellungen' });
    await einstellungen.getByLabel('Aufbewahrung (Anzahl Läufe)').fill('2');
    await einstellungen.getByLabel('Uhrzeit des täglichen Laufs').fill('02:30');
    await einstellungen.getByRole('button', { name: 'Speichern' }).click();
    // the browser checks min=3 first; with JavaScript the server says it too
    await einstellungen.getByLabel('Aufbewahrung (Anzahl Läufe)').fill('20');
    await einstellungen.getByRole('button', { name: 'Speichern' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Einstellungen gespeichert.' }),
    ).toBeVisible();
    await page.reload();
    await expect(page.getByText('Täglich um 02:30 Uhr')).toBeVisible();
    await expect(page.getByText('die letzten 20 Läufe')).toBeVisible();

    const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(
      new Date(),
    );
    const pruefung = page.getByRole('region', { name: 'Prüfungen' });
    await pruefung.getByLabel('Restore-Test auf Staging durchgeführt am').fill(heute);
    await pruefung.getByRole('button', { name: 'Eintragen' }).first().click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Restore-Test eingetragen.' }),
    ).toBeVisible();
    await expect(page.getByText('Restore-Test fällig')).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);
  });

  test('die Redaktion erreicht die Seite nicht', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    const r = await page.goto('/verwaltung/datensicherung');
    expect(r?.status()).toBe(403);
  });
});
