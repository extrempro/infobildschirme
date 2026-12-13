import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { gruppeAnlegenSeite, ssoLogin } from './helpers.ts';

// Moving and copying to another area (0.75.0): IT only, on the detail pages.
const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

async function playlistAnlegen(page: Page, name: string) {
  await page.goto('/inhalte/playlists/neu');
  await page.getByLabel('Name', { exact: true }).fill(name);
  const bereich = page.getByRole('combobox', { name: 'Bereich' });
  if (await bereich.count()) await bereich.selectOption({ label: 'Öffentlich' });
  await page.getByRole('button', { name: 'Weiter: Folien' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  return page.url().split('?')[0]!;
}

test.describe('In anderen Bereich', () => {
  test('IT kopiert und verschiebt eine Playlist', async ({ page }) => {
    await ssoLogin(page, 'it');
    const name = `Umzug ${rand()}`;
    const original = await playlistAnlegen(page, name);
    const karte = page.getByRole('region', { name: 'In anderen Bereich' });
    await expect(karte).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    // copy: the copy opens, the original stays
    await karte.getByRole('combobox', { name: 'Zielbereich' }).selectOption({ label: 'Intern' });
    await karte.getByRole('button', { name: 'Kopieren' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'In den Bereich kopiert.' }),
    ).toBeVisible();
    await expect(page).not.toHaveURL(original);
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

    // move the original: with confirmation, afterwards it is gone in the old area
    await page.goto(original);
    await karte.getByRole('combobox', { name: 'Zielbereich' }).selectOption({ label: 'Intern' });
    await karte.getByRole('button', { name: 'Verschieben' }).click();
    const dialog = page.getByRole('dialog', { name: 'In anderen Bereich verschieben?' });
    await expect(dialog).toContainText('„Intern“');
    await dialog.getByRole('button', { name: 'Verschieben' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'In den Bereich verschoben.' }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: `${name} (Kopie)` })).toBeVisible();
    const alt = await page.goto(original);
    expect(alt?.status()).toBe(404);
  });

  test('eingeplante Playlist: Verschieben gesperrt mit Begründung', async ({ page }, info) => {
    await ssoLogin(page, 'it');
    const gruppe = `Umzug ${info.project.name} ${rand()}`;
    await gruppeAnlegenSeite(page, gruppe, 'Öffentlich');
    const name = `Eingeplant ${rand()}`;
    await playlistAnlegen(page, name);
    await page.getByRole('link', { name: 'Im Zeitplan zuweisen' }).click();
    await page.getByRole('link', { name: gruppe, exact: true }).click();
    const panel = page.getByRole('region', { name: 'Eintrag hinzufügen' });
    await panel.getByLabel('Von', { exact: true }).fill('08:00');
    await panel.getByLabel('Bis', { exact: true }).fill('09:00');
    await panel.getByRole('button', { name: 'Eintrag anlegen' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Eintrag angelegt.' })).toBeVisible();
    await page.goto('/inhalte/playlists');
    await page.getByRole('link', { name, exact: true }).click();
    const karte = page.getByRole('region', { name: 'In anderen Bereich' });
    await expect(karte).toContainText('Verschieben geht erst');
    await expect(karte).toContainText('Ist im Zeitplan der Gruppen');
    await expect(karte.getByRole('button', { name: 'Verschieben' })).toHaveCount(0);
    await expect(karte.getByRole('button', { name: 'Kopieren' })).toBeVisible();
  });

  test('die Redaktion sieht die Karte nicht', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    const name = `Redaktion ${rand()}`;
    await playlistAnlegen(page, name);
    await expect(page.getByRole('region', { name: 'In anderen Bereich' })).toHaveCount(0);
  });
});
