import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin } from './helpers.ts';

// Datenquelle Spielplan (spec 8.1, 8.2) against the invented API of server/spielplan-api.ts.
test.describe('Datenquelle Spielplan', () => {
  test('IT sieht Stand, Abdeckung, Vorschau, Terminarten und Protokoll', async ({ page }) => {
    await ssoLogin(page, 'it');
    // The worker fetches right after its start.
    await expect(async () => {
      await page.goto('/verwaltung/datenquelle');
      await expect(page.getByText('Noch kein Abruf')).toHaveCount(0, { timeout: 1000 });
    }).toPass({ timeout: 30_000 });
    await expect(page).toHaveTitle('Datenquelle – Verwaltung – Infobildschirme');

    const stand = page.getByRole('region', { name: 'Stand' });
    await expect(stand).toContainText('OK');
    await expect(stand).toContainText('Kommende Termine');

    const abdeckung = page.getByRole('table', {
      name: 'Wie viele Produktionen oder Termine ein Feld haben',
    });
    const zeile = (feld: string) =>
      abdeckung
        .getByRole('row')
        .filter({ has: page.getByRole('rowheader', { name: feld, exact: true }) });
    await expect(zeile('Titel')).toContainText('2 von 2');
    // Bild fehlt bei Produktion Y: Pflichtfeld mit Hinweis
    await expect(zeile('Bild')).toContainText('fehlt bei 1');

    const vorschau = page.getByTestId('vorschau');
    await expect(vorschau).toContainText('Produktion X');
    await expect(vorschau).toContainText('Musikalische Leitung: [Name A]');
    await expect(vorschau).toContainText('Foto: [Name]');
    await expect(
      page
        .getByRole('table', { name: 'Nächste Termine der Produktion Produktion X' })
        .getByRole('row'),
    ).toHaveCount(4);

    await page.getByLabel('Produktion').selectOption({ label: 'Produktion Y – Sparte B' });
    await page.getByRole('button', { name: 'Anzeigen' }).click();
    await expect(vorschau).toContainText('Produktion Y');
    await expect(page).toHaveURL(/produktion=/);

    const arten = page.getByRole('table', {
      name: 'Terminarten mit Anzahl der Termine und Anzeige',
    });
    await expect(
      arten.getByRole('rowheader', { name: 'Geschlossene Veranstaltung' }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Anzeigegruppen der API' })).toHaveCount(0);

    await expectNoSeriousA11yViolations(page);

    const protokoll = page.getByRole('table', { name: 'Die letzten Abrufe der Spielplan-API' });
    const vorher = await protokoll.getByRole('row').count();
    await page.getByRole('button', { name: 'Jetzt abrufen' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Abruf angestoßen' })).toBeVisible();
    await expect(async () => {
      await page.reload();
      expect(await protokoll.getByRole('row').count()).toBeGreaterThan(vorher);
    }).toPass({ timeout: 20_000 });
  });

  test('IT blendet eine Terminart aus und wieder ein (0.73.0)', async ({ page }, info) => {
    // One project is enough: the setting is global and triggers a fetch.
    test.skip(info.project.name !== 'desktop', 'globale Einstellung');
    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/datenquelle');
    const haken = page.getByRole('checkbox', { name: 'Geschlossene Veranstaltung' });
    await expect(haken).toBeChecked();
    const speichern = page
      .getByRole('region', { name: 'Terminarten' })
      .getByRole('button', { name: 'Speichern' });
    await haken.uncheck();
    await speichern.click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Terminarten gespeichert.' }),
    ).toBeVisible();
    // the state right after saving, without reloading
    await expect(haken).not.toBeChecked();
    await page.reload();
    await expect(haken).not.toBeChecked();
    await expectNoSeriousA11yViolations(page);
    await haken.check();
    await speichern.click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Terminarten gespeichert.' }),
    ).toBeVisible();
    await page.reload();
    await expect(haken).toBeChecked();
  });

  test('IT stellt den Einlass je Bereich ein', async ({ page }) => {
    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/datenquelle');
    const einlass = page.getByRole('region', { name: 'Einlass' });
    const feld = einlass.getByLabel('Intern: Minuten vor Beginn');
    const speichern = einlass
      .locator('form')
      .filter({ hasText: 'Intern: Minuten vor Beginn' })
      .getByRole('button', { name: 'Einlass speichern' });
    await feld.fill('300');
    await speichern.click();
    await expect(feld).toHaveAttribute('aria-invalid', 'true');
    await expect(einlass.getByText('0 bis 240')).toBeVisible();
    await feld.fill('45');
    await speichern.click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Einlass gespeichert.' }),
    ).toBeVisible();
    await page.reload();
    await expect(feld).toHaveValue('45');
    await expectNoSeriousA11yViolations(page);
    // Back to the default for the following runs.
    await feld.fill('60');
    await speichern.click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Einlass gespeichert.' }),
    ).toBeVisible();
  });

  test('IT trägt die Adresse der API ein; Unzulässiges wird abgewiesen', async ({ page }) => {
    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/datenquelle');
    const feld = page.getByLabel('Adresse der Spielplan-API');
    const speichern = page
      .getByRole('region', { name: 'Einstellungen' })
      .getByRole('button', { name: 'Speichern' });

    for (const [wert, meldung] of [
      ['api.example.com', 'Gib eine vollständige Adresse ein'],
      ['http://169.254.169.254/latest/meta-data', 'Diese Adresse ist nicht erlaubt'],
      ['https://nutzer:pw@api.example.com/', 'Zugangsdaten gehören nicht in die Adresse.'],
    ] as const) {
      await feld.fill(wert);
      await speichern.click();
      await expect(page.locator('#fehler-adresse')).toContainText(meldung);
      await expect(feld).toHaveAttribute('aria-invalid', 'true');
    }
    await expectNoSeriousA11yViolations(page);

    const protokoll = page.getByRole('table', { name: 'Die letzten Abrufe der Spielplan-API' });
    const vorher = await protokoll.getByRole('row').count();
    await feld.fill('http://127.0.0.1:4176/spielplan-neu');
    await speichern.click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Adresse gespeichert.' }),
    ).toBeVisible();
    await expect(async () => {
      await page.reload();
      expect(await protokoll.getByRole('row').count()).toBeGreaterThan(vorher);
    }).toPass({ timeout: 20_000 });
    await expect(feld).toHaveValue('http://127.0.0.1:4176/spielplan-neu');

    await feld.fill('');
    await speichern.click();
    await expect(page.getByRole('status').filter({ hasText: 'Abruf abgeschaltet.' })).toBeVisible();
    await page.reload();
    await expect(page.locator('#hilfe-adresse')).toHaveText('Abruf abgeschaltet.');

    // Back to the test API for the following runs.
    await feld.fill('http://127.0.0.1:4176/spielplan');
    await speichern.click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Adresse gespeichert.' }),
    ).toBeVisible();
  });
});
