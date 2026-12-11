import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { logout, ssoLogin } from './helpers.ts';

// Template slides in a playlist (spec 7.4) with the data of the invented Spielplan-API
// (server/spielplan-api.ts): „Produktion X“ with image and three performances.
const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

/** IT creates a group in area „Öffentlich“ (without display groups) and logs out again. */
async function gruppeAnlegen(page: Page, project: string): Promise<string> {
  const gruppe = `Gruppe ${project} ${rand()}`;
  await ssoLogin(page, 'it');
  await page.goto('/bildschirme/gruppen');
  await page.getByLabel('Name', { exact: true }).fill(gruppe);
  await page.getByRole('combobox', { name: 'Bereich' }).selectOption({ label: 'Öffentlich' });
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByRole('row', { name: new RegExp(gruppe) })).toBeVisible();
  await logout(page);
  return gruppe;
}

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
    const orte = page.getByRole('group', { name: 'Spielstätten' });
    const ort = (await orte.getByRole('checkbox').first().getAttribute('value'))!;
    await orte.getByRole('checkbox').first().check();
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
    await expect(
      page.getByRole('group', { name: 'Spielstätten' }).getByRole('checkbox', { name: ort }),
    ).toBeChecked();
    await expect(page.getByText('Produktionen ausschließen (1)')).toBeVisible();
    await expect(page.getByRole('checkbox', { name: /Produktion X/ })).toBeChecked();
    await expectNoSeriousA11yViolations(page);
  });

  test('Gruppe ohne Anzeigegruppen: Prüfung und Playlist warnen', async ({ page }, info) => {
    test.setTimeout(90_000);
    const gruppe = await gruppeAnlegen(page, info.project.name);
    await ssoLogin(page, 'redaktion');
    const name = `Fokus ${rand()}`;
    await page.goto('/inhalte/playlists/neu');
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByRole('button', { name: 'Weiter: Folien' }).click();
    await page.getByRole('link', { name: 'Produktion im Fokus' }).click();
    await page
      .getByRole('combobox', { name: 'Produktion' })
      .selectOption({ label: 'Produktion X – Oper in drei Akten (3 Termine)' });
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Folie hinzugefügt.' })).toBeVisible();
    await page.getByRole('link', { name: 'Weiter: Zuweisen' }).click();
    await page.getByRole('checkbox', { name: new RegExp(gruppe) }).check();
    await page.getByRole('button', { name: 'Zuweisen und weiter' }).click();

    const text = `Die Gruppe „${gruppe}“ zeigt keine Anzeigegruppe der Spielplan-API`;
    await expect(page.getByRole('region', { name: 'Hinweise' })).toContainText(text);
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('link', { name: 'Folien bearbeiten' }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(page.getByText(text)).toBeVisible();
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
