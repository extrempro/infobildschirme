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

    // new page in one step: name, grid and zones together, nothing stored yet
    const name = `Seite ${rand()}`;
    await page.getByRole('link', { name: 'Seite anlegen' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Neue Seite' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByRole('radio', { name: 'Haupt + Seite + Fuß' }).check();
    const haupt = page.getByTestId('zone-haupt');
    await haupt.getByLabel('Titel').fill('Garderobe im Erdgeschoss');
    await haupt.getByLabel('Oberzeile (optional)').fill('Hinweis');

    // the preview follows the draft without saving
    await expect(page.getByTestId('vorschau-stand')).toHaveText(/Live · zeigt deinen Entwurf/);
    const quer = page.frameLocator('iframe[title="Live-Vorschau von Entwurf, quer"]');
    await expect(quer.getByTestId('folie-seite')).toBeVisible({ timeout: 20_000 });
    await expect(quer.getByTestId('zone-haupt')).toContainText('Garderobe im Erdgeschoss');
    // alignment (from 0.86.0): left and middle by default, the preview follows
    const quer_ = haupt.getByRole('group', { name: 'Ausrichtung' });
    await expect(quer_.getByRole('radio', { name: 'Links' })).toBeChecked();
    await quer_.getByRole('radio', { name: 'Rechts' }).check();
    await haupt
      .getByRole('group', { name: 'Senkrecht' })
      .getByRole('radio', { name: 'Oben' })
      .check();
    await page.getByTestId('live-vorschau').scrollIntoViewIfNeeded();
    const text = quer.getByTestId('zone-haupt').getByTestId('zone-text');
    await expect(text).toHaveAttribute('data-ausrichtung', 'rechts');
    await expect(text).toHaveAttribute('data-senkrecht', 'oben');
    await expectNoSeriousA11yViolations(page);

    // a click on a zone of the preview opens its fields
    // (on the phone the preview is small: there the zone heading opens it)
    if (test.info().project.name === 'handy') {
      await page.getByRole('button', { name: /^Seitenleiste/ }).click();
    } else {
      await page.getByRole('button', { name: 'Zone 2: Seitenleiste bearbeiten' }).click();
    }
    const seite = page.getByTestId('zone-seite');
    await expect(seite.getByRole('button', { name: /Seitenleiste/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await seite.getByRole('radio', { name: 'Baustein' }).check();
    await seite.getByRole('combobox', { name: 'Baustein' }).selectOption({ label: 'Produktion' });
    // not filled yet: the zone shows as empty, the editor says what is missing
    await expect(page.getByRole('status').filter({ hasText: 'Noch offen' })).toHaveText(
      'Noch offen – In Zone 2 · Seitenleiste: Wähle eine Produktion.',
    );
    await page.getByTestId('live-vorschau').scrollIntoViewIfNeeded();
    await expect(quer.getByTestId('zone-seite')).toContainText('Seitenleiste – noch leer');
    await page.getByRole('button', { name: 'Seite anlegen' }).click();
    await expect(seite.getByRole('alert')).toHaveText('Wähle eine Produktion.');
    await expectNoSeriousA11yViolations(page);

    // the week instead, and an empty foot is refused
    await seite.getByRole('combobox', { name: 'Baustein' }).selectOption({ label: 'Woche' });
    await seite.getByRole('combobox', { name: 'Woche' }).selectOption({ label: 'Nächste Woche' });
    const fuss = page.getByTestId('zone-fuss');
    await fuss.getByRole('button', { name: /Fußleiste/ }).click();
    await fuss.getByLabel('Uhr und Datum').uncheck();
    await fuss.getByLabel('Logo').uncheck();
    // other problems: the preview keeps the last complete state
    await expect(page.getByTestId('vorschau-stand')).toHaveText(/Letzter vollständiger Stand/);
    await page.getByRole('button', { name: 'Seite anlegen' }).click();
    await expect(fuss.getByRole('alert')).toHaveText(
      'Wähle mindestens einen Inhalt für die Fußleiste.',
    );
    await fuss.getByLabel('Nächste Vorstellung').check();
    // the week lists today's performance already: the foot leaves it out and says so
    await expect(fuss).toContainText('steht schon in „Woche“ und wird hier weggelassen');
    const anordnung = fuss.getByRole('group', { name: 'Anordnung' });
    await expect(anordnung.getByRole('radio', { name: 'Verteilt' })).toBeChecked();
    await anordnung.getByRole('radio', { name: 'Mitte' }).check();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: 'Seite anlegen' }).click();

    // created: the same editor, now with „Speichern“
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Seite angelegt.' })).toBeVisible();
    await expect(page.getByTestId('editor-stand')).toHaveText('Alles gespeichert');
    await page.getByTestId('zone-haupt').getByLabel('Titel').fill('Garderobe im 1. Rang');
    await expect(page.getByTestId('editor-stand')).toHaveText('Ungespeicherte Änderungen');
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Seite gespeichert.' })).toBeVisible();
    await expect(page.getByTestId('editor-stand')).toHaveText('Alles gespeichert');

    // stored: after a reload the values are there
    await page.reload();
    await page.getByRole('button', { name: /Seitenleiste.*Woche/ }).click();
    await expect(
      page.getByTestId('zone-seite').getByRole('combobox', { name: 'Woche' }),
    ).toHaveValue('naechste');
    await expect(page.getByTestId('zone-haupt').getByLabel('Titel')).toHaveValue(
      'Garderobe im 1. Rang',
    );
    // the main zone is closed: its fields are hidden, but still there
    await expect(page.locator('input[name="z0_ausrichtung"][value="rechts"]')).toBeChecked();
    await expect(page.locator('input[name="z0_senkrecht"][value="oben"]')).toBeChecked();
    await page.getByRole('button', { name: /Fußleiste.*Nächste Vorstellung/ }).click();
    await expect(page.getByTestId('zone-fuss').getByLabel('Nächste Vorstellung')).toBeChecked();
    await expect(page.getByTestId('zone-fuss').getByLabel('Logo')).not.toBeChecked();
    await expect(
      page
        .getByTestId('zone-fuss')
        .getByRole('group', { name: 'Anordnung' })
        .getByRole('radio', { name: 'Mitte' }),
    ).toBeChecked();

    // portrait in full size
    await page.getByRole('radio', { name: 'Hoch', exact: true }).check();
    const hoch = page.frameLocator('iframe[title="Live-Vorschau von Entwurf, hoch"]');
    await expect(hoch.getByTestId('folie-seite')).toBeVisible({ timeout: 20_000 });
    await expect(hoch.getByTestId('seite-fuss')).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    // list
    await page.goto('/inhalte/seiten');
    const zeile = page.getByRole('row', { name: new RegExp(name) });
    await expect(zeile).toContainText('Haupt + Seite + Fuß');
    await expect(zeile).toContainText('Nicht verwendet');
    // the whole row opens the page, not only its name (from 0.56.0)
    await zeile.getByText('Haupt + Seite + Fuß').click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await page.goBack();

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
    await page.getByLabel('Titel').fill('Kurz');
    await page.getByRole('button', { name: 'Seite anlegen' }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await page.getByRole('button', { name: 'Löschen' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Löschen' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Seiten' })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Seite gelöscht.' })).toBeVisible();
    await expect(page.getByRole('row', { name: new RegExp(name) })).toHaveCount(0);
  });
});
