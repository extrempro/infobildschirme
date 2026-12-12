import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin } from './helpers.ts';

// Feedback and protection against leaving (from 0.56.0): a failed save says so in a toast and
// moves the focus to the field; unsaved changes ask before the page is left.
test.describe('Rückmeldung und Verlassen', () => {
  test('Fehler als Toast mit Fokus; Verlassen fragt bei Änderungen', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    await page.goto('/inhalte/playlists/neu');
    const name = page.getByLabel('Name', { exact: true });

    // nothing entered: toast, focus on the field
    await page.getByRole('button', { name: 'Weiter: Folien' }).click();
    await expect(
      page
        .getByRole('status')
        .filter({ hasText: 'Nicht gespeichert – prüfe die markierten Felder.' }),
    ).toBeVisible();
    await expect(name).toBeFocused();

    // changed: leaving asks
    await name.fill('Entwurf, nicht gespeichert');
    await page
      .getByRole('navigation', { name: 'Pfad' })
      .getByRole('link', { name: 'Playlists' })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Seite verlassen?' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Deine Änderungen gehen verloren.');
    await expect(dialog.getByRole('button', { name: 'Bleiben' })).toBeFocused();
    await expectNoSeriousA11yViolations(page);
    await dialog.getByRole('button', { name: 'Bleiben' }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/inhalte\/playlists\/neu$/);
    await expect(name).toHaveValue('Entwurf, nicht gespeichert');

    await page
      .getByRole('navigation', { name: 'Pfad' })
      .getByRole('link', { name: 'Playlists' })
      .click();
    await dialog.getByRole('button', { name: 'Verlassen' }).click();
    await expect(page).toHaveURL(/\/inhalte\/playlists$/);
  });

  test('ohne Änderungen und nach dem Speichern fragt nichts', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    await page.goto('/inhalte/playlists/neu');
    await page.getByLabel('Name', { exact: true }).focus();
    await page
      .getByRole('navigation', { name: 'Pfad' })
      .getByRole('link', { name: 'Playlists' })
      .click();
    await expect(page).toHaveURL(/\/inhalte\/playlists$/);

    // „Abbrechen“ discards without asking
    await page.goto('/inhalte/playlists/neu');
    await page.getByLabel('Name', { exact: true }).fill('Verworfen');
    await page.getByRole('link', { name: 'Abbrechen' }).click();
    await expect(page).toHaveURL(/\/inhalte\/playlists$/);

    await page.goto('/inhalte/playlists/neu');
    await page.getByLabel('Name', { exact: true }).fill(`Gespeichert ${Date.now()}`);
    await page.getByRole('button', { name: 'Weiter: Folien' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Playlist angelegt.' })).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Pfad' })
      .getByRole('link', { name: 'Playlists' })
      .click();
    await expect(page).toHaveURL(/\/inhalte\/playlists$/);
  });
});
