import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { gruppeAnlegenSeite, logout, ssoLogin } from './helpers.ts';

// „Versetzt abspielen“ per group (0.95.0): the Redaktion switches it on the group's schedule;
// the group page and the list show it.
const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

test('Redaktion schaltet eine Gruppe auf versetzt', async ({ page }, info) => {
  await ssoLogin(page, 'it');
  const name = `Versetzt ${info.project.name} ${rand()}`;
  await gruppeAnlegenSeite(page, name, 'Öffentlich');
  const gruppenSeite = page.url();
  await expect(page.getByRole('region', { name: 'Wiedergabe' })).toContainText('Alle gleich');
  await logout(page);

  await ssoLogin(page, 'redaktion');
  await page.goto(gruppenSeite.replace('/bildschirme/gruppen/', '/zeitplaene/'));
  const karte = page.getByRole('region', { name: 'Wiedergabe' });
  await expect(karte).toContainText('Alle gleich');
  await karte.getByRole('button', { name: 'Wiedergabe ändern' }).click();
  await karte.getByRole('checkbox', { name: /Versetzt abspielen/ }).check();
  await expect(karte).toContainText('Die Gruppe hat noch keine Bildschirme.');
  await expectNoSeriousA11yViolations(page);

  // leaving with an unsaved choice asks first
  await page.getByRole('navigation', { name: 'Pfad' }).getByRole('link').first().click();
  const frage = page.getByRole('dialog', { name: 'Seite verlassen?' });
  await expect(frage).toBeVisible();
  await frage.getByRole('button', { name: 'Bleiben' }).click();

  await karte.getByRole('button', { name: 'Wiedergabe speichern' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Wiedergabe gespeichert.' }),
  ).toBeVisible();
  await expect(karte).toContainText('Versetzt');
  await expect(karte.getByRole('button', { name: 'Wiedergabe ändern' })).toBeVisible();
  // the choice is kept when opening again
  await karte.getByRole('button', { name: 'Wiedergabe ändern' }).click();
  await expect(karte.getByRole('checkbox', { name: /Versetzt abspielen/ })).toBeChecked();
  await karte.getByRole('button', { name: 'Abbrechen' }).click();
  await logout(page);

  await ssoLogin(page, 'it');
  await page.goto(gruppenSeite);
  await expect(page.getByRole('region', { name: 'Wiedergabe' })).toContainText('Versetzt');
  await page.goto('/bildschirme/gruppen');
  const eintrag = page.getByRole('listitem').filter({ has: page.getByRole('link', { name }) });
  await expect(eintrag).toContainText('Versetzt');
  await expectNoSeriousA11yViolations(page);
});
