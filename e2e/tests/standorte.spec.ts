import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin, standortAnlegen } from './helpers.ts';

// Verwaltung › Standorte (overhaul 0.91.0): overview, panel to create, page per location with
// renaming and deleting when empty.
const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
const toast = (page: import('@playwright/test').Page, text: string) =>
  expect(page.getByRole('status').filter({ hasText: text })).toBeVisible();

test.describe('Standorte', () => {
  test('anlegen, Kürzel aus dem Namen, umbenennen, Fehler am Feld, löschen', async ({ page }) => {
    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/standorte');
    await expect(page.getByRole('heading', { level: 1, name: 'Standorte' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    // the short code follows the name until it is typed by hand
    const name = `Standort Ü ${rand()}`;
    await page.getByRole('button', { name: 'Standort anlegen' }).click();
    await page.getByLabel('Name', { exact: true }).fill(name);
    await expect(page.getByLabel('Kürzel')).toHaveValue(/^standort-ue-/);
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await toast(page, 'Standort angelegt.');
    await expect(page.getByText('Noch keine Bildschirme an diesem Standort.')).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    // a short code already in use is refused at the field
    const anderer = `Anderer ${rand()}`;
    const kuerzel = `st-${rand()}`;
    await standortAnlegen(page, anderer, kuerzel);
    await page.goto('/verwaltung/standorte');
    await page
      .getByRole('row', { name: new RegExp(name) })
      .getByText('niemand')
      .click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await page.getByLabel('Kürzel').fill(kuerzel);
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByLabel('Kürzel')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByText('Dieses Kürzel ist schon vergeben.')).toBeVisible();

    // rename
    const neu = `${name} Nord`;
    await page.getByLabel('Name', { exact: true }).fill(neu);
    await page.getByLabel('Kürzel').fill(`st-${rand()}`);
    await page.getByRole('button', { name: 'Speichern' }).click();
    await toast(page, 'Standort gespeichert.');
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: neu })).toBeVisible();

    // empty: it can be deleted, with a question first
    await page.getByRole('button', { name: 'Löschen', exact: true }).click();
    await page
      .getByRole('dialog', { name: `„${neu}“ löschen?` })
      .getByRole('button', { name: 'Löschen' })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Standorte' })).toBeVisible();
    await toast(page, 'Standort gelöscht.');
    await expect(page.getByRole('row', { name: new RegExp(neu) })).toHaveCount(0);
  });
});
