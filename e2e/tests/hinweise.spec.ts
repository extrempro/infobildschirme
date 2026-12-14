import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin } from './helpers.ts';

// Notes (0.76.0): editors release a playlist, the staff put short notes into it.
const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
const toast = (page: Page, text: string) =>
  expect(page.getByRole('status').filter({ hasText: text })).toBeVisible();

async function freigegebenePlaylist(page: Page, name: string) {
  await page.goto('/inhalte/playlists/neu');
  await page.getByLabel('Name', { exact: true }).fill(name);
  const bereich = page.getByRole('combobox', { name: 'Bereich' });
  if (await bereich.count()) await bereich.selectOption({ label: 'Öffentlich' });
  await page.getByRole('button', { name: 'Weiter: Folien' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  const url = page.url().split('?')[0]!;
  const einstellungen = page.getByRole('region', { name: 'Einstellungen' });
  await einstellungen.getByRole('checkbox', { name: 'Für Hinweise freigeben' }).check();
  await einstellungen.getByRole('button', { name: 'Speichern' }).click();
  await toast(page, 'Gespeichert.');
  await expect(
    einstellungen.getByRole('checkbox', { name: 'Für Hinweise freigeben' }),
  ).toBeChecked();
  // saving again keeps the unchanged tick (no form reset)
  await einstellungen.getByRole('button', { name: 'Speichern' }).click();
  await toast(page, 'Gespeichert.');
  await expect(
    einstellungen.getByRole('checkbox', { name: 'Für Hinweise freigeben' }),
  ).toBeChecked();
  return url;
}

test.describe('Hinweise', () => {
  test('Redaktion gibt frei; Hinweis anlegen, ändern, löschen', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    const playlist = `Foyer ${rand()}`;
    const url = await freigegebenePlaylist(page, playlist);

    await page.goto('/inhalte/hinweise');
    await expect(page.getByRole('heading', { level: 1, name: 'Hinweise' })).toBeVisible();
    const karte = page.getByRole('region', { name: new RegExp(playlist) });
    await expect(karte).toContainText('Noch keine Hinweise');
    await expectNoSeriousA11yViolations(page);

    // empty title: message at the field, toast, focus
    await karte.getByRole('link', { name: 'Hinweis anlegen' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Hinweis anlegen' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: 'Anlegen' }).click();
    await toast(page, 'Nicht gespeichert – prüfe die markierten Felder.');
    await expect(page.getByLabel('Titel')).toBeFocused();
    await expect(page.getByText('Gib einen Titel ein.')).toBeVisible();

    const titel = `Garderobe ${rand()}`;
    await page.getByLabel('Titel').fill(titel);
    await page.getByLabel('Text (freiwillig)').fill('Bitte die untere Garderobe nutzen.');
    await page.getByRole('radio', { name: 'Garderobe' }).check();
    // alignment
    await page
      .getByRole('group', { name: 'Ausrichtung' })
      .getByRole('radio', { name: 'Mitte' })
      .check();
    await page
      .getByRole('group', { name: 'Senkrecht' })
      .getByRole('radio', { name: 'Unten' })
      .check();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: 'Anlegen' }).click();
    await expect(page).toHaveURL(/\/inhalte\/hinweise\?gespeichert=neu$/);
    await toast(page, 'Hinweis angelegt.');
    await expect(karte.getByRole('link', { name: titel })).toBeVisible();
    await expect(karte).toContainText('gilt bis');

    // the playlist shows the note as a slide with a link to it
    await page.goto(url);
    await expect(page.getByRole('link', { name: `Hinweis: ${titel}` })).toBeVisible();

    // edit: values stay, leaving asks
    await page.getByRole('link', { name: `Hinweis: ${titel}` }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Hinweis bearbeiten' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Garderobe' })).toBeChecked();
    await expect(
      page.getByRole('group', { name: 'Ausrichtung' }).getByRole('radio', { name: 'Mitte' }),
    ).toBeChecked();
    await expect(
      page.getByRole('group', { name: 'Senkrecht' }).getByRole('radio', { name: 'Unten' }),
    ).toBeChecked();
    await expectNoSeriousA11yViolations(page);
    await page.getByLabel('Text (freiwillig)').fill('Geändert');
    await page
      .getByRole('navigation', { name: 'Pfad' })
      .getByRole('link', { name: 'Hinweise' })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Seite verlassen?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Bleiben' }).click();
    await page.getByRole('radio', { name: 'Kein Symbol' }).check();
    await page.getByRole('button', { name: 'Speichern' }).click();
    await toast(page, 'Hinweis gespeichert.');
    await expect(karte).toContainText('Geändert');
    await expect(karte).not.toContainText('Garderobe ·');

    // delete with confirmation
    await karte.getByRole('button', { name: `Hinweis „${titel}“ löschen` }).click();
    await page
      .getByRole('dialog', { name: 'Hinweis löschen?' })
      .getByRole('button', { name: 'Löschen' })
      .click();
    await toast(page, 'Hinweis gelöscht.');
    await expect(karte.getByRole('link', { name: titel })).toHaveCount(0);
  });

  test('Rolle „Hinweise schreiben“: nur Hinweise (Ansicht als)', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    const playlist = `Kasse ${rand()}`;
    const url = await freigegebenePlaylist(page, playlist);
    await page.context().clearCookies();

    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/ansicht');
    const rolle = page.getByRole('region', { name: 'Als Rolle' });
    await rolle.getByLabel('Rolle').selectOption({ label: 'Hinweise schreiben' });
    await rolle.getByLabel('Bereich').selectOption({ label: 'Öffentlich' });
    await rolle.getByRole('button', { name: 'Ansicht starten' }).click();

    await expect(page).toHaveURL(/\/inhalte\/hinweise$/);
    await expect(page.getByRole('region', { name: new RegExp(playlist) })).toBeVisible();
    for (const n of ['Übersicht', 'Bildschirme', 'Inhalte', 'Zeitpläne', 'Verwaltung']) {
      await expect(page.getByRole('link', { name: n, exact: true })).toHaveCount(0);
    }
    await expect(
      page.getByRole('navigation', { name: 'Pfad' }).getByRole('link', { name: 'Inhalte' }),
    ).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);

    for (const pfad of [
      url,
      '/inhalte/medien',
      '/inhalte/playlists',
      '/zeitplaene',
      '/bildschirme',
    ]) {
      const r = await page.goto(pfad);
      expect(r?.status(), pfad).toBe(403);
    }
  });
});
