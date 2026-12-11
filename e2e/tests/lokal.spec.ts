import { expect, test, type Page } from '@playwright/test';
import { generate } from 'otplib';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { invite, logout, ssoLogin, uniqueEmail } from './helpers.ts';

const PASSWORT = 'ein langer satz als passwort';

async function setPassword(page: Page, link: string) {
  await page.goto(link);
  await expect(page.getByRole('heading', { level: 1, name: 'Zugang einrichten' })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await page.getByLabel('Neues Passwort').fill(PASSWORT);
  await page.getByLabel('Passwort wiederholen').fill(PASSWORT);
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Zweiten Faktor einrichten' }),
  ).toBeVisible();
}

async function localPassword(page: Page, email: string) {
  await page.goto('/anmelden');
  await page.getByRole('button', { name: 'Mit lokalem Konto anmelden' }).click();
  await page.getByLabel('E-Mail-Adresse').fill(email);
  await page.getByLabel('Passwort').fill(PASSWORT);
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Anmeldung bestätigen' })).toBeVisible();
}

/** Code for the next time step: the step of the setup must not be accepted twice. */
const nextCode = (secret: string) =>
  generate({ secret, epoch: Math.floor(Date.now() / 1000) + 30 });

test.describe('Lokales Konto mit Authenticator-App (TOTP)', () => {
  test('Einladung, Einrichtung, Anmeldung mit TOTP; falscher Code wird abgewiesen', async ({
    page: it,
    browser,
  }, info) => {
    const email = uniqueEmail('totp', info.project.name);

    await ssoLogin(it, 'it');
    await expect(it.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
    const link = await invite(it, { name: '[Name Extern]', email });
    await expectNoSeriousA11yViolations(it);

    // The invited person works in a separate browser context.
    const ctx = await browser.newContext(info.project.use);
    const page = await ctx.newPage();
    await setPassword(page, link);
    await expectNoSeriousA11yViolations(page);

    const secret = (await page.locator('.schluessel').innerText()).replace(/\s+/g, '');
    await page.getByLabel('Code aus der App').fill(await generate({ secret }));
    await page.getByRole('button', { name: 'Einrichten und anmelden' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
    await expect(page.locator('.bereich-fest')).toHaveText('Bereich C');

    // The link works only once.
    await page.goto(link);
    await expect(page.getByRole('heading', { level: 1, name: 'Link nicht gültig' })).toBeVisible();
    await page.goto('/');
    await logout(page);

    await localPassword(page, email);
    await expectNoSeriousA11yViolations(page);
    await page.getByLabel('Code aus der Authenticator-App').fill('000000');
    await page.getByRole('button', { name: 'Bestätigen' }).click();
    await expect(page.getByRole('alert')).toContainText('Du hast noch 2 Versuche');
    await expect(page.getByLabel('Code aus der Authenticator-App')).toHaveAttribute(
      'aria-invalid',
      'true',
    );

    await page.getByLabel('Code aus der Authenticator-App').fill(await nextCode(secret));
    await page.getByRole('button', { name: 'Bestätigen' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();

    await page.goto('/konto');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Konto und Sicherheit' }),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await ctx.close();
  });

  test('falsches Passwort und unbekannte E-Mail geben dieselbe Meldung', async ({ page }) => {
    await page.goto('/anmelden?lokal=1');
    await page.getByLabel('E-Mail-Adresse').fill('niemand@example.com');
    await page.getByLabel('Passwort').fill('falsch falsch falsch');
    await page.getByRole('button', { name: 'Weiter' }).click();
    await expect(page.getByRole('alert')).toHaveText('E-Mail-Adresse oder Passwort stimmen nicht.');
    await expectNoSeriousA11yViolations(page);
  });
});

test.describe('Lokales Konto mit Passkey', () => {
  test('Einladung, Passkey einrichten, Anmeldung mit Passkey', async ({
    page: it,
    browser,
  }, info) => {
    const email = uniqueEmail('passkey', info.project.name);

    await ssoLogin(it, 'it');
    await expect(it.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
    const link = await invite(it, {
      name: '[Name Partner]',
      email,
      rolle: 'Redaktion',
      bereich: 'Öffentlich',
    });

    const ctx = await browser.newContext(info.project.use);
    const page = await ctx.newPage();
    // Virtual authenticator of Chromium (platform authenticator with user verification).
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });

    await setPassword(page, link);
    await page.getByRole('button', { name: 'Passkey einrichten' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
    await expect(page.locator('.bereich-fest')).toHaveText('Öffentlich');
    await logout(page);

    await localPassword(page, email);
    await expect(page.getByLabel('Code aus der Authenticator-App')).toHaveCount(0);
    await page.getByRole('button', { name: 'Mit Passkey bestätigen' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
    await ctx.close();
  });
});

test.describe('Verwaltung', () => {
  test('Benutzer, Detail, Einladungen und SSO-Gruppen ohne schwere Verstöße; Zuordnung anlegen und entfernen', async ({
    page,
  }) => {
    await ssoLogin(page, 'it');
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();

    await page.goto('/verwaltung/benutzer');
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('link', { name: '[Name IT]' }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: '[Name IT]' })).toBeVisible();
    await expect(page.getByText('Verwaltung (IT) (aus SSO-Gruppe)')).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await page.goto('/verwaltung/einladungen');
    await expectNoSeriousA11yViolations(page);

    await page.goto('/verwaltung/gruppen');
    await expect(page.getByText('ergibt immer')).toBeVisible();
    const gruppe = `grp-test-${info()}`;
    await page.getByLabel('Gruppe (Kennung im Identity Provider)').fill(gruppe);
    await page.getByRole('combobox', { name: 'Rolle' }).selectOption({ label: 'Notfall auslösen' });
    await page.getByRole('combobox', { name: 'Bereich' }).selectOption({ label: 'Intern' });
    await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Zuordnung gespeichert.' }),
    ).toBeVisible();
    await expect(page.getByRole('row', { name: new RegExp(gruppe) })).toContainText(
      'Notfall auslösen · Intern',
    );
    await expectNoSeriousA11yViolations(page);
    await page
      .getByRole('button', { name: `Zuordnung entfernen: ${gruppe}, Notfall auslösen · Intern` })
      .click();
    await expect(page.getByRole('row', { name: new RegExp(gruppe) })).toHaveCount(0);
  });
});

function info() {
  return `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}
