import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { logout, openNav, ssoLogin } from './helpers.ts';

test.describe('Anmeldeseite', () => {
  test('zeigt Firmenkonto als Hauptweg und lokales Konto dahinter; keine schweren Verstöße', async ({
    page,
  }) => {
    await page.goto('/anmelden');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Bei Infobildschirme anmelden' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Mit Firmenkonto anmelden' })).toBeVisible();
    await expect(page.getByLabel('E-Mail-Adresse')).toBeHidden();
    // no internal structure before sign-in
    await expect(page.getByText('Bereich C')).toHaveCount(0);
    await expect(page.getByText('oder', { exact: true })).toBeVisible();
    await expect(page.getByText('Für eingeladene Partner und den Notzugang der IT.')).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await page.getByRole('button', { name: 'Mit lokalem Konto anmelden' }).click();
    await expect(page.getByLabel('E-Mail-Adresse')).toBeFocused();
    await expect(page.getByLabel('E-Mail-Adresse')).toHaveAttribute('autocomplete', 'username');
    await expect(page.getByLabel('Passwort')).toHaveAttribute('autocomplete', 'current-password');
    await expectNoSeriousA11yViolations(page);
  });

  test('Zustände „abgemeldet“ und „Sitzung abgelaufen“', async ({ page }) => {
    await page.goto('/anmelden?abgemeldet=1');
    await expect(page.getByRole('heading', { level: 1, name: 'Du bist abgemeldet' })).toBeVisible();
    await expect(page.getByText('Beim Firmenkonto bleibst du angemeldet.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Wieder anmelden' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await page.goto('/anmelden?abgelaufen=1');
    await expect(page.getByRole('heading', { level: 1, name: 'Erneut anmelden' })).toBeVisible();
    await expect(page.getByText('Deine Sitzung ist abgelaufen')).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test('Bild steht bei „Bewegung reduzieren“ still', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/anmelden');
    const animation = await page
      .locator('.sg-login__slide-b')
      .evaluate((el) => getComputedStyle(el).animationName);
    expect(animation).toBe('none');
  });
});

test.describe('Anmeldung per Firmenkonto (SSO-Mock)', () => {
  test('IT meldet sich an, sieht die Verwaltung und meldet sich ab', async ({ page }) => {
    await ssoLogin(page, 'it');
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
    await openNav(page);
    await page.getByRole('link', { name: 'Verwaltung' }).click();
    await expect(page).toHaveURL(/\/verwaltung\/benutzer$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Benutzer' })).toBeVisible();
    await expect(page.getByRole('link', { name: '[Name IT]' })).toBeVisible();
    await logout(page);
    await page.goto('/');
    await expect(page).toHaveURL(/\/anmelden$/);
  });

  test('ohne passende Gruppe gibt es keinen Zugang', async ({ page }) => {
    await ssoLogin(page, 'ohne');
    await expect(page).toHaveURL(/fehler=keine_rolle/);
    await expect(page.getByRole('alert')).toContainText('keine Rolle zugewiesen');
  });

  test('nach abgelaufener Sitzung geht es nach der Anmeldung auf derselben Seite weiter', async ({
    page,
    context,
  }) => {
    await ssoLogin(page, 'it');
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
    // Replace the session cookie with an unknown token, as after expiry on the server.
    const [cookie] = (await context.cookies()).filter((c) => c.name === '__Host-signage');
    await context.addCookies([{ ...cookie!, value: 'abgelaufen-abgelaufen-abgelaufen-abgelau' }]);
    await page.goto('/verwaltung/gruppen');
    await expect(page).toHaveURL(/\/anmelden\?weiter=%2Fverwaltung%2Fgruppen&abgelaufen=1/);
    await expect(page.getByRole('heading', { level: 1, name: 'Erneut anmelden' })).toBeVisible();
    await page.getByRole('link', { name: 'Mit Firmenkonto anmelden' }).click();
    await page.getByRole('link', { name: 'Als [Name IT] anmelden' }).click();
    await expect(page).toHaveURL(/\/verwaltung\/gruppen$/);
    await expect(page.getByRole('heading', { level: 1, name: 'SSO-Gruppen' })).toBeVisible();
  });

  test('Sitzungs-Cookie ist HttpOnly, Secure und SameSite=Lax', async ({ page, context }) => {
    await ssoLogin(page, 'it');
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
    const cookie = (await context.cookies()).find((c) => c.name === '__Host-signage');
    expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/' });
  });
});
