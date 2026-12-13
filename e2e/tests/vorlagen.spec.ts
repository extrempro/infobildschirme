import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin } from './helpers.ts';

// Template slides in a playlist (spec 7.4) with the data of the invented Spielplan-API
// (server/spielplan-api.ts): „Produktion X“ with image and three performances.
const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

test.describe('Vorlagen in Playlists', () => {
  test('Redaktion legt Fokus an, ändert sie und sieht Hinweise', async ({ page }) => {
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

    await expectNoSeriousA11yViolations(page);
  });

  test('Redaktion legt eine automatische Auswahl an und ändert sie', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    const name = `Auswahl ${rand()}`;
    await page.goto('/inhalte/playlists/neu');
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByRole('button', { name: 'Weiter: Folien' }).click();
    await page.getByRole('link', { name: 'Produktionen im Fokus (automatisch)' }).click();
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Neue Folie: Produktionen im Fokus (automatisch)',
      }),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    const anzahl = page.getByLabel('Höchstens so viele Produktionen');
    await anzahl.fill('0');
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await expect(anzahl).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByText('Wähle mindestens 1 Produktion.')).toBeVisible();

    await anzahl.fill('3');
    // venues in the dialog (from 0.77.0)
    await page.getByRole('button', { name: 'Spielstätten wählen' }).click();
    const dlg = page.getByRole('dialog', { name: 'Spielstätten wählen' });
    await expect(dlg.getByLabel('Suchen')).toBeFocused();
    await expectNoSeriousA11yViolations(page);
    const ersterOrt = dlg.getByRole('checkbox').first();
    const ort = (await ersterOrt.locator('xpath=..').innerText()).trim();
    await ersterOrt.check();
    await dlg.getByRole('button', { name: 'Übernehmen' }).click();
    await expect(dlg).toBeHidden();
    await expect(page.getByRole('list', { name: 'Gewählte Spielstätten' })).toContainText(ort);
    await page.getByLabel('Nächste Vorstellung innerhalb von').selectOption('14');
    await page.getByText(/^Produktionen ausschließen/).click();
    await page.getByRole('checkbox', { name: /Produktion X/ }).check();
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Folie hinzugefügt.' })).toBeVisible();
    const zeile = page.getByRole('row', {
      name: new RegExp(`Produktionen im Fokus \\(automatisch\\): bis zu 3 · ${ort} · 14 Tage`),
    });
    await expect(zeile).toBeVisible();

    await zeile.getByRole('link', { name: /Produktionen im Fokus/ }).click();
    await expect(page.getByLabel('Höchstens so viele Produktionen')).toHaveValue('3');
    await expect(page.getByRole('list', { name: 'Gewählte Spielstätten' })).toContainText(ort);
    await page.getByRole('button', { name: 'Spielstätten wählen' }).click();
    await expect(
      page
        .getByRole('dialog', { name: 'Spielstätten wählen' })
        .getByRole('checkbox', { name: ort, exact: true }),
    ).toBeChecked();
    await page.keyboard.press('Escape');
    await expect(page.getByText('Produktionen ausschließen (1)')).toBeVisible();
    await expect(page.getByRole('checkbox', { name: /Produktion X/ })).toBeChecked();
    await expectNoSeriousA11yViolations(page);
  });

  test('Fokus mit Spielstätten: Auswahl bleibt nach dem Speichern (0.73.0)', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    const name = `Fokus ${rand()}`;
    await page.goto('/inhalte/playlists/neu');
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByRole('button', { name: 'Weiter: Folien' }).click();
    await page.getByRole('link', { name: 'Produktion im Fokus' }).click();
    await expect(page.getByText(/^Keine gewählt: alle( \d+ Spielstätten)?$/)).toBeVisible();
    // Sparten only for the month and the selection
    await expect(page.getByRole('group', { name: 'Sparten' })).toHaveCount(0);
    await page
      .getByRole('combobox', { name: 'Produktion' })
      .selectOption({ label: 'Produktion X – Oper in drei Akten (3 Termine)' });
    await page.getByRole('button', { name: 'Spielstätten wählen' }).click();
    const dlg = page.getByRole('dialog', { name: 'Spielstätten wählen' });
    // search narrows the list; Escape discards the draft
    await dlg.getByLabel('Suchen').fill('stätte a');
    await expect(dlg.getByRole('checkbox')).toHaveCount(1);
    await dlg.getByRole('checkbox', { name: 'Spielstätte A', exact: true }).check();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('list', { name: 'Gewählte Spielstätten' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Spielstätten wählen' }).click();
    await dlg.getByRole('checkbox', { name: 'Spielstätte A', exact: true }).check();
    await dlg.getByRole('button', { name: 'Übernehmen' }).click();
    await expectNoSeriousA11yViolations(page);
    // unsaved choice: leaving asks
    await page.getByRole('navigation', { name: 'Pfad' }).getByRole('link', { name: name }).click();
    const frage = page.getByRole('dialog', { name: 'Seite verlassen?' });
    await expect(frage).toBeVisible();
    await frage.getByRole('button', { name: 'Bleiben' }).click();
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Folie hinzugefügt.' })).toBeVisible();
    await page.getByRole('link', { name: /Produktion im Fokus: Produktion X/ }).click();
    await expect(page.getByRole('list', { name: 'Gewählte Spielstätten' })).toHaveText(
      /Spielstätte A/,
    );
    await expect(page.getByText('Bitte prüfen:')).toHaveCount(0);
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
