import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin } from './helpers.ts';

// Datenquelle Spielplan (spec 8.1, 8.2) against the invented API of server/spielplan-api.ts.
test.describe('Datenquelle Spielplan', () => {
  test('IT sieht Stand, Abdeckung, Vorschau, Anzeigegruppen und Protokoll', async ({ page }) => {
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

    await page.getByLabel('Produktion').selectOption({ label: 'Produktion Y – Ballett' });
    await page.getByRole('button', { name: 'Anzeigen' }).click();
    await expect(vorschau).toContainText('Produktion Y');
    await expect(page).toHaveURL(/produktion=/);

    const gruppen = page.getByRole('table', {
      name: 'Anzeigegruppen mit Anzahl der kommenden Termine',
    });
    const gruppe = (n: string) =>
      gruppen
        .getByRole('row')
        .filter({ has: page.getByRole('rowheader', { name: n, exact: true }) });
    await expect(gruppe('Anzeigegruppe 1')).toContainText('4');
    await expect(gruppe('Anzeigegruppe 2')).toContainText('1');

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

  test('IT ordnet einer Bildschirmgruppe Anzeigegruppen zu', async ({ page }, info) => {
    await ssoLogin(page, 'it');
    await page.goto('/bildschirme/gruppen');
    const name = `Spielplan ${info.project.name} ${Math.floor(Math.random() * 1e6)}`;
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByRole('combobox', { name: 'Bereich' }).selectOption({ label: 'Öffentlich' });
    await page.getByRole('button', { name: 'Anlegen' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Gruppe angelegt.' })).toBeVisible();

    const gruppe = page.getByRole('group', { name: new RegExp(`^${name}`) });
    await expect(async () => {
      await page.reload();
      await expect(gruppe.getByLabel('Anzeigegruppe 2')).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 30_000 });
    await gruppe.getByLabel('Anzeigegruppe 2').check();
    await page.getByRole('button', { name: `Anzeigegruppen speichern: ${name}` }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Anzeigegruppen gespeichert.' }),
    ).toBeVisible();
    await page.reload();
    await expect(gruppe.getByLabel('Anzeigegruppe 2')).toBeChecked();
    await expect(gruppe.getByLabel('Anzeigegruppe 1')).not.toBeChecked();
    await expectNoSeriousA11yViolations(page);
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
