import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin } from './helpers.ts';

// Foot strips (from 0.88.0, spec 7.6): own collection per area; a playlist picks one, which
// stands under all its slides. Pages have no foot zone any more.
const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
const toast = (page: import('@playwright/test').Page, text: string) =>
  expect(page.getByRole('status').filter({ hasText: text })).toBeVisible();

test.describe('Fußleisten', () => {
  test('anlegen, Fehler am Feld, ändern, kopieren, in einer Playlist wählen, löschen', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await ssoLogin(page, 'redaktion');
    await page.goto('/inhalte/fussleisten');
    await expect(page.getByRole('heading', { level: 1, name: 'Fußleisten' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    const name = `Foyer ${rand()}`;
    await page.getByRole('link', { name: 'Fußleiste anlegen' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Fußleiste anlegen' })).toBeVisible();
    // default: logo, next performance, clock
    await expect(page.getByLabel('Links')).toHaveValue('logo');
    await expect(page.getByLabel('Mitte')).toHaveValue('vorstellung');
    await expect(page.getByLabel('Rechts')).toHaveValue('uhr');
    await page.getByLabel('Name', { exact: true }).fill(name);
    // the same content twice is refused at the field
    await page.getByLabel('Rechts').selectOption({ label: 'Logo' });
    await page.getByRole('button', { name: 'Anlegen' }).click();
    await expect(page.getByLabel('Rechts')).toHaveAttribute('aria-invalid', 'true');
    await expect(
      page.getByText('„Logo“ steht schon links. Jeder Inhalt nur einmal.'),
    ).toBeVisible();
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue(name);
    await expectNoSeriousA11yViolations(page);
    await page.getByLabel('Rechts').selectOption({ label: 'Uhr und Datum' });
    await page.getByRole('button', { name: 'Anlegen' }).click();

    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await toast(page, 'Fußleiste angelegt.');
    await expect(page.getByText('Noch keine Playlist.')).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    // change: the state stays right after saving (without reload)
    await page.getByLabel('Links').selectOption({ label: 'Web-Adresse mit QR-Code' });
    await page.getByRole('button', { name: 'Speichern' }).click();
    await toast(page, 'Fußleiste gespeichert.');
    await expect(page.getByLabel('Links')).toHaveValue('adresse');
    await page.reload();
    await expect(page.getByLabel('Links')).toHaveValue('adresse');

    // leaving with unsaved changes asks first
    await page.getByLabel('Rechts').focus();
    await page.getByLabel('Rechts').selectOption({ label: 'Leer' });
    await page
      .getByRole('navigation', { name: 'Pfad' })
      .getByRole('link', { name: 'Fußleisten' })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Seite verlassen?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Verlassen' }).click();

    // list: the whole row opens the strip
    const zeile = page.getByRole('row', { name: new RegExp(name) });
    await expect(zeile).toContainText(
      'Web-Adresse mit QR-Code · Nächste Vorstellung · Uhr und Datum',
    );
    await expect(zeile).toContainText('Nicht verwendet');
    await zeile.getByText('Nicht verwendet').click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    const detail = page.url();

    // copy
    await page.getByRole('button', { name: 'Kopieren' }).click();
    await expect(page.getByRole('heading', { level: 1, name: `${name} (Kopie)` })).toBeVisible();
    await toast(page, 'Fußleiste kopiert.');
    await page.getByRole('button', { name: 'Löschen' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Löschen' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Fußleisten' })).toBeVisible();
    await toast(page, 'Fußleiste gelöscht.');

    // a playlist picks it; then it cannot be deleted
    const liste = `Mit Fußleiste ${rand()}`;
    await page.goto('/inhalte/playlists/neu');
    await page.getByLabel('Name', { exact: true }).fill(liste);
    await page.getByRole('button', { name: 'Weiter: Folien' }).click();
    await expect(page.getByRole('heading', { level: 1, name: liste })).toBeVisible();
    const einstellungen = page.getByRole('region', { name: 'Einstellungen' });
    const wahl = einstellungen.getByRole('combobox', { name: 'Fußleiste' });
    await expect(wahl).toHaveValue('');
    await wahl.selectOption({
      label: `${name} (Web-Adresse mit QR-Code · Nächste Vorstellung · Uhr und Datum)`,
    });
    await einstellungen.getByRole('button', { name: 'Speichern' }).click();
    await toast(page, 'Gespeichert.');
    await expect(wahl).not.toHaveValue('');
    await expectNoSeriousA11yViolations(page);

    await page.goto(detail);
    await expect(page.getByRole('link', { name: liste })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Löschen' })).toHaveCount(0);
    await expect(page.getByText('Geht erst, wenn keine Playlist sie mehr nutzt.')).toBeVisible();
  });
});
