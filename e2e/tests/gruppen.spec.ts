import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { gruppeAnlegenSeite, ssoLogin } from './helpers.ts';

// Groups as place plus schedule (0.73.0): cards in the list, one page per group.
const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

test.describe('Gruppen', () => {
  test('Liste als Karten, Seite der Gruppe, umbenennen und löschen', async ({ page }, info) => {
    await ssoLogin(page, 'it');
    const name = `Gruppe ${info.project.name} ${rand()}`;
    await gruppeAnlegenSeite(page, name, 'Öffentlich');
    await expect(page.getByRole('status').filter({ hasText: 'Gruppe angelegt.' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Pfad' })).toContainText('Bildschirmgruppen');
    await expect(page.getByRole('region', { name: 'Heute im Zeitplan' })).toContainText(
      'Noch keine Einträge',
    );
    await expect(page.getByRole('region', { name: 'Bildschirme' })).toContainText(
      'Noch keine Bildschirme',
    );
    await expect(page.getByRole('region', { name: 'Abschaltzeit' })).toContainText(
      'Keine Abschaltzeit',
    );
    await expect(page.getByRole('region', { name: 'Wirkt auf diese Gruppe' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    // rename with description; the fields keep the new state right after saving
    await page.getByRole('button', { name: 'Umbenennen' }).click();
    const neu = `${name} Ost`;
    await page.getByLabel('Name', { exact: true }).fill(neu);
    await page.getByLabel('Beschreibung (freiwillig)').fill('Monitore im Eingangsbereich');
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Gruppe gespeichert.' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: neu })).toBeVisible();
    await expect(page.getByText('Monitore im Eingangsbereich').first()).toBeVisible();
    await page.getByRole('button', { name: 'Umbenennen' }).click();
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue(neu);
    await expect(page.getByLabel('Beschreibung (freiwillig)')).toHaveValue(
      'Monitore im Eingangsbereich',
    );

    // leaving with changes asks first
    await page.getByLabel('Name', { exact: true }).click();
    await page.getByLabel('Name', { exact: true }).fill('Entwurf');
    await page
      .getByRole('navigation', { name: 'Pfad' })
      .getByRole('link', { name: 'Bildschirmgruppen' })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Seite verlassen?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Bleiben' }).click();
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Entwurf');
    await page.getByRole('button', { name: 'Abbrechen' }).click();

    // the list shows a card with a link to the page and to the schedule
    await page.goto('/bildschirme/gruppen');
    const karte = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: neu }) });
    await expect(karte).toContainText('Öffentlich · 0 Bildschirme · Monitore im Eingangsbereich');
    await expect(karte).toContainText('Abschaltzeit: keine');
    await expect(karte.getByRole('link', { name: 'Zeitplan öffnen' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Termine aus dem Spielplan' })).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);

    // delete from its page (no screens): with confirmation
    await karte.getByRole('link', { name: 'Gruppe öffnen' }).click();
    await page.getByRole('button', { name: 'Gruppe löschen' }).click();
    await page
      .getByRole('dialog', { name: 'Gruppe löschen?' })
      .getByRole('button', { name: 'Löschen' })
      .click();
    await expect(page.getByRole('status').filter({ hasText: 'Gruppe gelöscht.' })).toBeVisible();
    await expect(page.getByRole('link', { name: neu })).toHaveCount(0);
  });

  test('Name fehlt: Fehler am Feld', async ({ page }) => {
    await ssoLogin(page, 'it');
    await page.goto('/bildschirme/gruppen');
    await page.getByRole('button', { name: 'Gruppe anlegen' }).click();
    await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
    await expect(page.getByLabel('Name', { exact: true })).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByText('Gib einen Namen ein.')).toBeVisible();
  });
});
