import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { einzelstueck, logout, ssoLogin } from './helpers.ts';

// Campaigns (spec 7.5) with the invented Spielplan-API (server/spielplan-api.ts):
// „Produktion X“ with upcoming performances.
const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
const inTagen = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** IT creates a group in area „Öffentlich“ and logs out again. */
async function gruppeAnlegen(page: Page, project: string): Promise<string> {
  const gruppe = `Kampagnen ${project} ${rand()}`;
  await ssoLogin(page, 'it');
  await page.goto('/bildschirme/gruppen');
  await page.getByLabel('Name', { exact: true }).fill(gruppe);
  await page.getByRole('combobox', { name: 'Bereich' }).selectOption({ label: 'Öffentlich' });
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByRole('row', { name: new RegExp(gruppe) })).toBeVisible();
  await logout(page);
  return gruppe;
}

/** Picks „Produktion X“ (the option text carries the number of dates). */
async function produktionWaehlen(page: Page): Promise<void> {
  const feld = page.getByRole('combobox', { name: 'Produktion' });
  const wert = await feld
    .locator('option', { hasText: 'Produktion X' })
    .first()
    .getAttribute('value');
  await feld.selectOption(wert!);
}

test.describe('Kampagnen', () => {
  test('Assistent: anlegen, Material hochladen, Hinweise, veröffentlichen, beenden', async ({
    page,
  }, info) => {
    test.setTimeout(120_000);
    const gruppe = await gruppeAnlegen(page, info.project.name);
    await ssoLogin(page, 'redaktion');
    await page.goto('/inhalte/kampagnen');
    await expect(page.getByRole('heading', { level: 1, name: 'Kampagnen' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('link', { name: 'Kampagne anlegen' }).click();

    // Step 1: production and period
    await expect(page.getByRole('heading', { level: 1, name: 'Kampagne anlegen' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: 'Weiter: Material' }).click();
    await expect(page.getByText('Wähle eine Produktion.').first()).toBeVisible();
    await produktionWaehlen(page);
    await page.getByRole('button', { name: 'Weiter: Material' }).click();

    // Step 2: material – without anything the form says what is missing
    await expect(page.getByRole('heading', { level: 2, name: 'Querformat' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: 'Speichern und weiter' }).click();
    await expect(page.getByText('Wähle das Querformat oder lade es hoch.').first()).toBeVisible();
    await page.getByLabel('Neue Datei hochladen').setInputFiles(einzelstueck('motiv-a.png'));
    const quer = page.getByRole('combobox', { name: 'Trailer oder Plakat im Querformat' });
    await expect(quer).not.toHaveValue('', { timeout: 20_000 });
    await page.getByRole('radio', { name: /Nicht zeigen/ }).check();
    await page.getByLabel('Rechte bis').fill(inTagen(90));
    await page.getByRole('button', { name: 'Speichern und weiter' }).click();

    // Step 3: strip below the picture
    await expect(page.getByRole('radio', { name: 'Eigener Text' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('radio', { name: 'Eigener Text' }).check();
    await page.getByRole('button', { name: 'Speichern und weiter' }).click();
    await expect(page.getByText('Gib den Text der Einblendung ein.').first()).toBeVisible();
    await page.getByLabel('Text der Einblendung').fill('Tickets an der Kasse');
    await page.getByRole('button', { name: 'Speichern und weiter' }).click();

    // Step 4: where and how often
    await expect(page.getByRole('group', { name: 'Bildschirmgruppen' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: 'Speichern und weiter' }).click();
    await expect(page.getByText('Wähle mindestens eine Gruppe.').first()).toBeVisible();
    await page.getByRole('checkbox', { name: new RegExp(gruppe) }).check();
    await page.getByRole('radio', { name: 'jede 2. Folie' }).check();
    await page.getByRole('radio', { name: 'ab 16 Uhr' }).check();
    await page.getByRole('button', { name: 'Speichern und weiter' }).click();

    // Step 5: summary, hints, publish
    await expect(page.getByRole('heading', { level: 2, name: 'Zusammenfassung' })).toBeVisible();
    await expect(page.getByText('Tickets an der Kasse').first()).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('radio', { name: 'Sofort' }).check();
    await page.getByRole('button', { name: 'Veröffentlichen' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Kampagne veröffentlicht.' }),
    ).toBeVisible();

    // End by hand with confirmation; the list shows it as ended.
    await page.getByRole('button', { name: 'Kampagne beenden' }).click();
    const dialog = page.getByRole('dialog', { name: 'Kampagne beenden?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Beenden' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Kampagnen' })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Kampagne beendet.' })).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: 'Produktion X' }).first()).toContainText(
      'Beendet',
    );
  });

  test('Entwurf löschen', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    await page.goto('/inhalte/kampagnen/neu');
    await produktionWaehlen(page);
    await page.getByRole('button', { name: 'Weiter: Material' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Querformat' })).toBeVisible();
    await page.getByRole('link', { name: /Prüfen/ }).click();
    await expect(page.getByText('Das Querformat fehlt.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Veröffentlichen' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Entwurf löschen' }).click();
    await page
      .getByRole('dialog', { name: 'Entwurf löschen?' })
      .getByRole('button', { name: 'Löschen' })
      .click();
    await expect(page.getByRole('status').filter({ hasText: 'Entwurf gelöscht.' })).toBeVisible();
  });
});
