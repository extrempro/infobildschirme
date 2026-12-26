import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin } from './helpers.ts';

const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
const toast = (page: import('@playwright/test').Page, text: string) =>
  expect(page.getByRole('status').filter({ hasText: text })).toBeVisible();

// Verwaltung › Datenquellen (0.112.0) against the invented Zabbix of server/zabbix-api.ts.
test.describe('Datenquellen', () => {
  test('IT legt Zabbix an, der Worker ruft ab, Fehler und Änderung, löschen', async ({
    page,
  }, info) => {
    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/datenquellen');
    await expect(page.getByRole('heading', { level: 1, name: 'Datenquellen' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Spielplan' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await page.getByRole('link', { name: 'Datenquelle anlegen' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Neue Datenquelle' })).toBeVisible();
    // without area: error at the field
    await page.getByRole('button', { name: 'Anlegen' }).click();
    await expect(page.getByText('Wähle den Bereich der Bildschirme.')).toBeVisible();
    const name = `Zabbix ${info.project.name} ${rand()}`;
    await page.getByRole('combobox', { name: 'Bereich' }).selectOption({ label: 'Intern' });
    await page.getByLabel('Name', { exact: true }).fill(name);
    // credentials in the address are refused
    await page.getByLabel('Adresse von Zabbix').fill('http://nutzer:pw@127.0.0.1:4177/zabbix');
    await page.getByLabel('Name des Secrets').fill('zabbix-token');
    await page.getByRole('button', { name: 'Anlegen' }).click();
    await expect(page.getByText('Zugangsdaten gehören nicht in die Adresse.')).toBeVisible();
    await page.getByLabel('Adresse von Zabbix').fill('http://127.0.0.1:4177/zabbix');
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: 'Anlegen' }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await toast(page, 'Datenquelle angelegt.');

    // the worker fetches at once (woken by the database)
    const stand = page.getByRole('region', { name: 'Stand' });
    const protokoll = page.getByRole('region', { name: 'Abruf-Protokoll' });
    // The worker writes the state first and the log entry at the end of the fetch: wait for both.
    await expect(async () => {
      await page.reload();
      await expect(stand).toContainText('Version 8.0.0', { timeout: 1000 });
      await expect(protokoll).toContainText('OK', { timeout: 1000 });
    }).toPass({ timeout: 30_000 });
    await expect(stand).toContainText('Hosts überwacht');
    await expect(stand.getByRole('row', { name: /Hoch/ })).toContainText('1');
    // duration of the fetch (0.133.5)
    await expect(protokoll.getByRole('columnheader', { name: 'Dauer' })).toBeVisible();
    await expect(protokoll).toContainText(/\d+,\d s/);
    await expectNoSeriousA11yViolations(page);

    // a missing secret: an own message, the last good state stays
    const einstellungen = page.getByRole('region', { name: 'Einstellungen' });
    await einstellungen.getByLabel('Name des Secrets').fill('fehlt');
    await einstellungen.getByRole('button', { name: 'Speichern' }).click();
    await toast(page, 'Datenquelle gespeichert.');
    await expect(einstellungen.getByLabel('Name des Secrets')).toHaveValue('fehlt');
    await expect(async () => {
      await page.reload();
      await expect(stand).toContainText('Secret „fehlt“ fehlt auf dem Server', { timeout: 1000 });
    }).toPass({ timeout: 30_000 });
    await expect(stand).toContainText('Version 8.0.0');

    // list
    await page.goto('/verwaltung/datenquellen');
    const zeile = page.getByRole('row', { name: new RegExp(name) });
    await expect(zeile).toContainText('Zabbix');
    await expect(zeile).toContainText('Fehler');
    await zeile.getByRole('cell').nth(0).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

    // delete
    await page.getByRole('button', { name: 'Löschen' }).click();
    await page
      .getByRole('dialog', { name: `„${name}“ löschen?` })
      .getByRole('button', { name: 'Löschen' })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Datenquellen' })).toBeVisible();
    await toast(page, 'Datenquelle gelöscht.');
    await expect(page.getByRole('row', { name: new RegExp(name) })).toHaveCount(0);
  });

  test('ungespeicherte Änderung fragt vor dem Verlassen', async ({ page }) => {
    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/datenquellen/neu');
    await page.getByLabel('Name', { exact: true }).fill('Ungespeichert');
    await page.getByRole('link', { name: 'Datenquellen', exact: true }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Seite verlassen?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Bleiben' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Neue Datenquelle' })).toBeVisible();
  });

  test('die Redaktion sieht die Seite nicht', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    const r = await page.goto('/verwaltung/datenquellen');
    expect(r?.status()).toBe(403);
  });
});
