import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { bildschirmKoppeln } from './bildschirm.ts';
import { ssoLogin } from './helpers.ts';

// Areas managed by the IT: create with functions, edit with a question before
// switching off something that runs, archive and delete; sharing a screen.
const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
const toast = (page: Page, text: string | RegExp) =>
  expect(page.getByRole('status').filter({ hasText: text })).toBeVisible();

test.describe('Bereiche', () => {
  test('anlegen, bearbeiten, archivieren, löschen', async ({ page }) => {
    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/bereiche');
    await expect(page.getByRole('heading', { level: 1, name: 'Bereiche' })).toBeVisible();
    await expect(page.getByRole('row', { name: /Öffentlich/ })).toContainText('Kampagnen');
    await expectNoSeriousA11yViolations(page);

    await page.getByRole('link', { name: 'Bereich anlegen' }).click();
    const name = `Bereich ${rand()}`;
    await page.getByLabel('Name', { exact: true }).fill(name);
    await expect(page.getByLabel('Kürzel')).toHaveValue(name.toLowerCase().replace(' ', '-'));
    await page.getByLabel('Wegweiser').check();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: 'Bereich anlegen' }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await toast(page, 'Bereich angelegt.');
    await expect(page.getByLabel('Wegweiser')).toBeChecked();
    await expect(page.getByLabel('Seiten')).not.toBeChecked();
    await expect(page.getByText('Noch keine SSO-Gruppe')).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    // Notfall (0.111.0): a new area without it is named on Notfall-Texte; switching it off
    // again asks first
    const bereichUrl = page.url();
    await page.goto('/verwaltung/notfall-texte');
    await expect(
      page.getByRole('status').filter({ hasText: 'Notfall ausgeschaltet in' }),
    ).toContainText(name);
    await page.goto(bereichUrl);
    await page.getByRole('checkbox', { name: /^Notfall/ }).check();
    await page.getByRole('button', { name: 'Speichern' }).click();
    await toast(page, 'Bereich gespeichert.');
    await page.getByRole('checkbox', { name: /^Notfall/ }).uncheck();
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByRole('alert')).toContainText('niemand mehr einen Notfall auslösen');
    await page.getByRole('button', { name: 'Trotzdem speichern' }).click();
    await toast(page, 'Bereich gespeichert.');
    await expect(page.getByRole('checkbox', { name: /^Notfall/ })).not.toBeChecked();

    // the overview names it under „Braucht Aufmerksamkeit“
    await page.goto('/');
    const hinweis = page.getByTestId('aufmerksamkeit').locator('li', { hasText: name });
    await expect(hinweis).toContainText('Keine SSO-Gruppe');
    await hinweis.getByRole('link', { name: 'Bereich öffnen' }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

    // the same short name again: error at the field
    await page.goto('/verwaltung/bereiche/neu');
    await page.getByLabel('Name', { exact: true }).fill(`${name} x`);
    await page.getByLabel('Kürzel').fill(name.toLowerCase().replace(' ', '-'));
    await page.getByRole('button', { name: 'Bereich anlegen' }).click();
    await expect(page.getByLabel('Kürzel')).toBeFocused();
    await expect(page.getByText(/gibt es schon/)).toBeVisible();

    // back to the area: edit and save
    await page.goto('/verwaltung/bereiche');
    await page
      .getByRole('row', { name: new RegExp(name) })
      .getByRole('cell')
      .nth(1)
      .click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await page.getByLabel('Seiten').check();
    await page.getByRole('button', { name: 'Speichern' }).click();
    await toast(page, 'Bereich gespeichert.');
    // ticks keep their state right after saving (no reset of the form)
    await expect(page.getByLabel('Seiten')).toBeChecked();
    await expect(page.getByLabel('Wegweiser')).toBeChecked();

    // archive, reactivate, delete (never used)
    await page.getByRole('button', { name: 'Archivieren' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Archivieren' }).click();
    await toast(page, 'Bereich archiviert.');
    await page.getByRole('button', { name: 'Wieder aktivieren' }).click();
    await toast(page, 'Bereich wieder aktiv.');
    await expect(page.getByRole('button', { name: 'Bereich löschen' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Archivieren' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Archivieren' }).click();
    await toast(page, 'Bereich archiviert.');
    await page.getByRole('button', { name: 'Bereich löschen' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Löschen' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Bereiche' })).toBeVisible();
    await toast(page, 'Bereich gelöscht.');
    await expect(page.getByRole('row', { name: new RegExp(name) })).toHaveCount(0);
  });

  test('aktive Bereiche lassen sich nicht direkt löschen', async ({ page }) => {
    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/bereiche');
    await page
      .getByRole('row', { name: /Öffentlich/ })
      .getByRole('link')
      .first()
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Öffentlich' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Archivieren' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Bereich löschen' })).toHaveCount(0);
    await expect(page.getByLabel('Kampagnen')).toBeChecked();
  });

  test('Neuer Bereich: Verlassen mit Änderungen fragt nach', async ({ page }) => {
    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/bereiche/neu');
    // focus first: the guard notes the state of the form on the first focus
    await page.getByLabel('Name', { exact: true }).click();
    await page.getByLabel('Name', { exact: true }).fill('Entwurf');
    await page
      .getByRole('navigation', { name: 'Pfad' })
      .getByRole('link', { name: 'Bereiche' })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Seite verlassen?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Bleiben' }).click();
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Entwurf');
  });
});

test.describe('Mitnutzung', () => {
  test('ein anderer Bereich spielt seine Playlist auf dem Bildschirm mit', async ({
    page,
  }, info) => {
    test.setTimeout(120_000);
    await ssoLogin(page, 'it');
    const bildschirm = await bildschirmKoppeln(page, page.request, info.project.name);

    // a playlist of area „Intern“
    const playlist = `Hausinfo ${rand()}`;
    await page.goto('/inhalte/playlists/neu');
    await page.getByLabel('Name', { exact: true }).fill(playlist);
    const bereich = page.getByRole('combobox', { name: 'Bereich' });
    if (await bereich.count()) await bereich.selectOption({ label: 'Intern' });
    await page.getByRole('button', { name: 'Weiter: Folien' }).click();
    await expect(page.getByRole('heading', { level: 1, name: playlist })).toBeVisible();
    const playlistUrl = page.url();

    await page.goto(bildschirm.url);
    const karte = page.getByRole('region', { name: 'Mitnutzung durch andere Bereiche' });
    await karte.getByRole('button', { name: 'Bereich hinzufügen' }).click();
    await karte
      .getByRole('combobox', { name: 'Bereich und Playlist' })
      .selectOption({ label: playlist });
    await karte.getByLabel('Von', { exact: true }).fill('08:00');
    await karte.getByLabel('Bis', { exact: true }).fill('07:00');
    await karte.getByRole('button', { name: 'Mitnutzung speichern' }).click();
    await expect(karte.getByLabel('Bis', { exact: true })).toBeFocused();
    await karte.getByLabel('Bis', { exact: true }).fill('16:00');
    await karte.getByLabel('jede 2. Folie').check();
    await expectNoSeriousA11yViolations(page);
    await karte.getByRole('button', { name: 'Mitnutzung speichern' }).click();
    await toast(page, 'läuft mit dem nächsten Manifest mit');
    const zeile = karte.getByRole('row', { name: /Intern/ });
    await expect(zeile).toContainText('Mo–Fr 08:00–16:00');
    await expect(zeile).toContainText('jede 2. Folie');

    // the playlist shows where it also runs
    await page.goto(playlistUrl);
    const laeuft = page.getByRole('region', { name: 'Läuft auf' });
    await expect(laeuft).toContainText('Auch auf Bildschirmen anderer Bereiche');
    await expect(laeuft).toContainText(bildschirm.name);

    await page.goto(bildschirm.url);
    await karte
      .getByRole('button', {
        name: new RegExp(`Mitnutzung von Intern \\(${playlist}\\) entfernen`),
      })
      .click();
    await toast(page, 'Mitnutzung entfernt.');
    await expect(karte.getByRole('row', { name: /Intern/ })).toHaveCount(0);
  });
});
