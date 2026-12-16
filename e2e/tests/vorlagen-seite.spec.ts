import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin, folie } from './helpers.ts';

// Page „Inhalte › Vorlagen“ (spec 7.4): templates played through with the real player UI,
// with the invented Spielplan-API (server/spielplan-api.ts).
const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

test.describe('Vorlagen durchspielen', () => {
  test('Fokus blättern, Format, Monat, Auswahl und in eine Playlist übernehmen', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await ssoLogin(page, 'redaktion');
    // a playlist to take the slide into
    const name = `Vorlagen-Seite ${rand()}`;
    await page.goto('/inhalte/playlists/neu');
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByRole('button', { name: 'Weiter: Folien' }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

    await page.goto('/inhalte/vorlagen');
    await expect(page.getByRole('heading', { level: 1, name: 'Vorlagen' })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Vorlagen' });
    await expect(nav.getByRole('link', { name: /Produktion im Fokus/ }).first()).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expectNoSeriousA11yViolations(page);

    // the frame shows the real "Fokus" slide of the production
    const stelle = page.getByText(/^\d+ von \d+:/);
    await expect(stelle).toBeVisible();
    const rahmen = page.frameLocator('iframe[title^="Vorschau Querformat"]');
    const titel = rahmen.getByRole('heading', { level: 1 });
    await expect(titel).toBeVisible({ timeout: 15_000 });
    const erster = (await titel.textContent())!;
    await expect(
      page
        .getByRole('status')
        .filter({ hasText: /Hinweise|Keine Auffälligkeiten|Termine|Bild/ })
        .first(),
    ).toBeVisible();

    // page on
    await page.getByRole('link', { name: 'Nächste', exact: true }).click();
    await expect(stelle).toContainText('2 von');
    await expect(rahmen.getByRole('heading', { level: 1 })).not.toHaveText(erster, {
      timeout: 15_000,
    });

    // portrait
    await page.getByRole('radio', { name: 'Hochformat' }).check();
    await page.getByRole('button', { name: 'Anzeigen' }).click();
    await expect(
      page.frameLocator('iframe[title^="Vorschau Hochformat"]').getByTestId('vorlage-fokus'),
    ).toBeVisible({ timeout: 15_000 });

    // take the shown production into the playlist
    await page.getByRole('combobox', { name: 'Playlist' }).selectOption({ label: name });
    await page.getByRole('button', { name: /übernehmen$/ }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Folie hinzugefügt.' })).toBeVisible();
    await expect(folie(page, /Produktion im Fokus/)).toBeVisible();

    // „Heute im Spielplan“ is a page block now, no template any more
    await page.goto('/inhalte/vorlagen');
    await expect(nav.getByRole('link', { name: /Heute im Spielplan/ })).toHaveCount(0);
    // „Monatsspielplan“: the real slide, taken into the playlist
    await nav.getByRole('link', { name: /Monatsspielplan/ }).click();
    await expect(
      page.frameLocator('iframe[title^="Vorschau"]').getByTestId('vorlage-monat'),
    ).toBeVisible({ timeout: 15_000 });
    // divisions as pills, venues in the dialog
    const sparten = page.getByRole('group', { name: 'Sparten' });
    await expect(sparten).toBeVisible();
    await expect(
      page.getByText(/Gezeigt wird, was in einer gewählten Spielstätte liegt/),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Spielstätten wählen' }).click();
    await expect(page.getByRole('dialog', { name: 'Spielstätten wählen' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('dialog').getByRole('button', { name: 'Abbrechen' }).click();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('combobox', { name: 'Playlist' }).selectOption({ label: name });
    await page.getByRole('button', { name: 'Übernehmen' }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(folie(page, /Monatsspielplan/)).toBeVisible();

    await page.goto('/inhalte/vorlagen');
    await nav.getByRole('link', { name: /automatisch/ }).click();
    const anzahl = page.getByRole('spinbutton', { name: 'Höchstens Produktionen' });
    await expect(anzahl).toBeVisible();
    // the format switch (icon and word per button) must not run into the field next to it
    const format = await page.getByRole('group', { name: 'Format' }).boundingBox();
    const feld = await anzahl.boundingBox();
    expect(format && feld).toBeTruthy();
    const ueberlappt =
      format!.x < feld!.x + feld!.width &&
      feld!.x < format!.x + format!.width &&
      format!.y < feld!.y + feld!.height &&
      feld!.y < format!.y + format!.height;
    expect(ueberlappt).toBe(false);
    await expectNoSeriousA11yViolations(page);
  });
});
