import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin } from './helpers.ts';

// Template slides in a playlist (spec 7.4) with the data of the invented Spielplan-API
// (server/spielplan-api.ts): „Produktion X“ with image and three performances.
const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

test.describe('Vorlagen in Playlists', () => {
  test('Redaktion legt Fokus und Heute an, ändert sie und sieht Hinweise', async ({ page }) => {
    test.setTimeout(90_000);
    await ssoLogin(page, 'redaktion');
    const name = `Vorlagen ${rand()}`;
    await page.goto('/inhalte/playlists/neu');
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByRole('button', { name: 'Weiter: Folien' }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

    // Fokus: without a production the form says what is missing.
    await page.getByRole('link', { name: 'Produktion im Fokus' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Neue Folie: Produktion im Fokus' }),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    const produktion = page.getByRole('combobox', { name: 'Produktion' });
    await expect(produktion).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByText('Wähle eine Produktion.')).toBeVisible();

    await produktion.selectOption({ label: 'Produktion X – Oper in drei Akten (3 Termine)' });
    await page.getByLabel('Anzahl der Termine').selectOption('2');
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Folie hinzugefügt.' })).toBeVisible();
    const fokus = page.getByRole('row', { name: /Produktion im Fokus: Produktion X/ });
    await expect(fokus).toContainText('Vorlage');
    await expect(fokus.getByLabel(/Dauer in Sekunden/)).toHaveValue('12');
    // The worker loads the image of the API after its fetch.
    await expect(async () => {
      await page.reload();
      await expect(fokus).not.toContainText('Kein Bild aus der API', { timeout: 1000 });
    }).toPass({ timeout: 30_000 });

    // Edit: own title; the kind of template stays.
    await fokus.getByRole('link', { name: /Produktion im Fokus/ }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Folie bearbeiten: Produktion im Fokus' }),
    ).toBeVisible();
    await expect(page.getByLabel('Anzahl der Termine')).toHaveValue('2');
    await page.getByLabel('Eigener Titel (optional)').fill('Unser Titel');
    await page.getByLabel('Folie ohne Termine zeigen').check();
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Folie gespeichert.' })).toBeVisible();
    await fokus.getByRole('link', { name: /Produktion im Fokus/ }).click();
    await expect(page.getByLabel('Eigener Titel (optional)')).toHaveValue('Unser Titel');
    await expect(page.getByLabel('Folie ohne Termine zeigen')).toBeChecked();
    await page.getByRole('link', { name: 'Abbrechen' }).click();

    // Heute im Spielplan, limited to one venue
    await page.getByRole('link', { name: 'Heute im Spielplan' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Neue Folie: Heute im Spielplan' }),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    const orte = page.getByRole('combobox', { name: 'Spielstätte' });
    const ort = await orte.locator('option').nth(1).textContent();
    await orte.selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await expect(
      page.getByRole('row', { name: new RegExp(`Heute im Spielplan · ${ort}`) }),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test('eine Vorlage einer fremden Playlist lässt sich nicht öffnen', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    const r = await page.goto(
      '/inhalte/playlists/00000000-0000-4000-8000-000000000999/vorlage?art=fokus',
    );
    expect(r?.status()).toBe(404);
    const falsch = await page.goto(
      '/inhalte/playlists/00000000-0000-4000-8000-000000000999/vorlage?art=woche',
    );
    expect(falsch?.status()).toBe(404);
  });
});
