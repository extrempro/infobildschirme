import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin } from './helpers.ts';

// Pages (spec 7.3): own collection per area, grid with zones for text, media and live
// blocks; preview of the saved state; added to playlists like a medium.
const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

test.describe('Seiten', () => {
  test('anlegen, Zonen füllen, Fehler, Vorschau, in eine Playlist, löschen gesperrt', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await ssoLogin(page, 'redaktion');
    await page.goto('/inhalte/seiten');
    await expect(page.getByRole('heading', { level: 1, name: 'Seiten' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    // new page: name and grid
    const name = `Seite ${rand()}`;
    await page.getByRole('link', { name: 'Seite anlegen' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Neue Seite' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByRole('radio', { name: 'Haupt + Seite + Fuß' }).check();
    await page.getByRole('button', { name: 'Weiter: Zonen' }).click();

    // editor with default zones: text with the name, clock and logo in the foot
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Seite angelegt.' })).toBeVisible();
    const haupt = page.getByRole('group', { name: 'Hauptzone' });
    await expect(haupt.getByLabel('Titel')).toHaveValue(name);
    await expect(
      page.getByRole('group', { name: 'Fußleiste' }).getByLabel('Uhr und Datum'),
    ).toBeChecked();
    await expectNoSeriousA11yViolations(page);

    // a block without its production says what is missing
    const seite = page.getByRole('group', { name: 'Seitenleiste' });
    await seite.getByRole('radio', { name: 'Baustein' }).check();
    await seite.getByRole('combobox', { name: 'Baustein' }).selectOption({ label: 'Produktion' });
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(seite.getByRole('alert')).toHaveText('Wähle eine Produktion.');
    await expectNoSeriousA11yViolations(page);

    // the week instead, and an empty foot is refused
    await seite.getByRole('combobox', { name: 'Baustein' }).selectOption({ label: 'Woche' });
    await seite.getByRole('combobox', { name: 'Woche' }).selectOption({ label: 'Nächste Woche' });
    const fuss = page.getByRole('group', { name: 'Fußleiste' });
    await fuss.getByLabel('Uhr und Datum').uncheck();
    await fuss.getByLabel('Logo').uncheck();
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(fuss.getByRole('alert')).toHaveText(
      'Wähle mindestens einen Inhalt für die Fußleiste.',
    );
    await fuss.getByLabel('Nächste Vorstellung').check();
    await haupt.getByLabel('Oberzeile (optional)').fill('Hinweis');
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Seite gespeichert.' })).toBeVisible();

    // stored: after a reload the values are there
    await page.reload();
    await expect(seite.getByRole('combobox', { name: 'Woche' })).toHaveValue('naechste');
    await expect(haupt.getByLabel('Oberzeile (optional)')).toHaveValue('Hinweis');
    await expect(fuss.getByLabel('Nächste Vorstellung')).toBeChecked();
    await expect(fuss.getByLabel('Logo')).not.toBeChecked();

    // preview: the real player shows the page, landscape and portrait
    for (const [i, a] of ['quer', 'hochkant'].entries()) {
      // frames load when they come into view
      await page.getByTestId('live-vorschau').nth(i).scrollIntoViewIfNeeded();
      const v = page.frameLocator(`iframe[title="Live-Vorschau von ${name}, ${a}"]`);
      await expect(v.getByTestId('folie-seite')).toBeVisible({ timeout: 20_000 });
      await expect(v.getByTestId('seite-fuss')).toBeVisible();
    }

    // list
    await page.goto('/inhalte/seiten');
    const zeile = page.getByRole('row', { name: new RegExp(name) });
    await expect(zeile).toContainText('Haupt + Seite + Fuß');
    await expect(zeile).toContainText('Nicht verwendet');

    // into a playlist
    const liste = `Mit Seite ${rand()}`;
    await page.goto('/inhalte/playlists/neu');
    await page.getByLabel('Name', { exact: true }).fill(liste);
    await page.getByRole('button', { name: 'Weiter: Folien' }).click();
    await expect(page.getByRole('heading', { level: 1, name: liste })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Heute im Spielplan' })).toHaveCount(0);
    const wahl = page.getByRole('combobox', { name: 'Seite' });
    const wert = await wahl.locator('option', { hasText: name }).getAttribute('value');
    await wahl.selectOption(wert!);
    await page.getByRole('button', { name: 'Seite hinzufügen' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Seite hinzugefügt.' })).toBeVisible();
    const folie = page.getByRole('row', { name: new RegExp(name) });
    await expect(folie).toContainText('Seite');
    await expect(folie).toContainText('(an der Seite)');
    await expectNoSeriousA11yViolations(page);

    // the page now lists the playlist and cannot be deleted
    await folie.getByRole('link', { name }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(page.getByText(`In „${liste}“`)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Löschen' })).toHaveCount(0);
  });

  test('eine unbenutzte Seite lässt sich löschen', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    const name = `Weg ${rand()}`;
    await page.goto('/inhalte/seiten/neu');
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByRole('button', { name: 'Weiter: Zonen' }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await page.getByRole('button', { name: 'Löschen' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Löschen' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Seiten' })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Seite gelöscht.' })).toBeVisible();
    await expect(page.getByRole('row', { name: new RegExp(name) })).toHaveCount(0);
  });
});
