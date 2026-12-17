import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin, gruppeAnlegenSeite } from './helpers.ts';

test.describe('Übersicht', () => {
  test('ohne Anmeldung geht es zur Anmeldeseite', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/anmelden$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    // No version for strangers
    await expect(page.getByText(/Infobildschirme \d+\.\d+\.\d+/)).toHaveCount(0);
  });

  test('zeigt nach der Anmeldung Überschrift, Hinweis und Navigation; keine schweren Verstöße', async ({
    page,
  }) => {
    await ssoLogin(page, 'it');
    await expect(page).toHaveTitle('Übersicht – Infobildschirme');
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Braucht Aufmerksamkeit' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Kampagnen' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'System' })).toBeVisible();
    await expect(page.getByTestId('zahl-online')).toHaveText(/^\d+ von \d+$/);
    // Version of the app in the footer, only after login
    await expect(page.getByRole('contentinfo')).toHaveText(/^Infobildschirme \d+\.\d+\.\d+$/);
    await expectNoSeriousA11yViolations(page);
  });

  test('IT sieht die Warnung zur Zwischen-CA; Gateway und Manifest hat der Worker ausgestellt', async ({
    page,
  }) => {
    await ssoLogin(page, 'it');
    const warnung = page.getByRole('region', { name: 'Braucht Aufmerksamkeit' });
    // The worker reports the certificates right after its start.
    await expect(async () => {
      await page.reload();
      await expect(warnung).toContainText('Zwischen-CA', { timeout: 1000 });
    }).toPass({ timeout: 30_000 });
    await expect(warnung).toContainText(/Zwischen-CA läuft am \d{1,2}\.\d{1,2}\.\d{4} ab/);
    await expect(warnung).not.toContainText('Gateway-Zertifikat');
    await expect(warnung).not.toContainText('Manifest-Signatur');
    await expectNoSeriousA11yViolations(page);
  });

  test('Einrichtung: Schritte überspringen und wieder aufnehmen, Liste aus- und einblenden', async ({
    page,
  }) => {
    await ssoLogin(page, 'it');
    const karte = page.getByRole('region', { name: 'Einrichtung' });
    await expect(karte).toBeVisible();
    await expect(page.getByTestId('einrichtung-stand')).toHaveText(/^\d+ von 11 erledigt$/);
    // Login via the identity provider works in the test, so the step is done.
    await expect(page.getByTestId('einrichtung-anmeldung')).toContainText('Erledigt');
    await expectNoSeriousA11yViolations(page);

    // the first open step; which one depends on the test data
    const offen = karte.getByRole('listitem').filter({ hasText: 'Offen' }).first();
    const id = await offen.getAttribute('data-testid');
    const schritt = page.getByTestId(id!);
    await expect(schritt).toContainText('Offen');
    await schritt.getByRole('button', { name: 'Überspringen' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Schritt übersprungen.' }),
    ).toBeVisible();
    await expect(schritt).toContainText('Übersprungen');
    await schritt.getByRole('button', { name: 'Wieder aufnehmen' }).click();
    await expect(schritt).toContainText('Offen');

    // Hidden for the whole IT; the row under „System“ shows it again.
    await karte.getByRole('button', { name: 'Ausblenden' }).click();
    await expect(karte).toHaveCount(0);
    const zeile = page.getByTestId('system-einrichtung');
    await expect(zeile).toContainText('Ausgeblendet');
    await page.reload();
    await expect(karte).toHaveCount(0);
    await zeile.getByRole('button', { name: 'Einblenden' }).click();
    await expect(karte).toBeVisible();
    await expect(
      page.getByRole('status').filter({ hasText: 'Einrichtung eingeblendet.' }),
    ).toBeVisible();
  });

  test('Einrichtung: ein Schritt der App führt mit „… öffnen“ zur Seite', async ({ page }) => {
    await ssoLogin(page, 'it');
    await page.getByTestId('einrichtung-zertifikate').waitFor();
    const schritt = page.getByTestId('einrichtung-sicherung');
    if (await schritt.getByText('Erledigt').count()) test.skip(true, 'Sicherung schon vorhanden');
    await schritt.getByRole('link', { name: 'Datensicherung öffnen' }).click();
    await expect(page).toHaveURL(/\/verwaltung\/datensicherung$/);
  });

  test('Redaktion sieht keine Einrichtung', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Einrichtung' })).toHaveCount(0);
  });

  test('Redaktion sieht keine Zertifikate, keine Geräte und kein System', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Braucht Aufmerksamkeit' })).not.toContainText(
      'Zwischen-CA',
    );
    await expect(page.getByRole('region', { name: 'System' })).toHaveCount(0);
    await expect(page.getByTestId('zahl-online')).toHaveCount(0);
    await expect(page.getByTestId('zahl-kampagnen')).toBeVisible();
    // notes running now, with a link to the list (0.102.0)
    await expect(page.getByTestId('zahl-hinweise')).toHaveText(/^\d+$/);
    await expect(
      page
        .getByRole('listitem')
        .filter({ has: page.getByTestId('zahl-hinweise') })
        .getByRole('link'),
    ).toHaveAttribute('href', '/inhalte/hinweise');
    // gaps of today: count and the first group, or „Alles geplant“
    await expect(page.getByTestId('zahl-luecken')).toBeVisible();
    await expect(page.getByRole('list', { name: /^Player der Gruppe/ })).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);
  });

  test('Heute je Gruppe: Zeitleiste mit Satz, Link zur Woche', async ({ page }, info) => {
    await ssoLogin(page, 'it');
    const gruppe = `0 Übersicht ${info.project.name} ${Date.now().toString(36)}`;
    await gruppeAnlegenSeite(page, gruppe, 'Intern');

    await page.goto('/');
    const heute = page.getByRole('region', { name: 'Heute je Gruppe' });
    const zeile = heute.getByTestId('gruppe-heute').filter({ hasText: gruppe });
    await expect(zeile).toBeVisible();
    // without schedule entries the fallback plays; the sentence says it in words
    await expect(zeile).toContainText(/Jetzt: /);
    await expect(zeile.getByRole('list', { name: `Player der Gruppe ${gruppe}` })).toBeAttached();
    await expectNoSeriousA11yViolations(page);
    await zeile.getByRole('link', { name: gruppe }).click();
    await expect(page).toHaveURL(/\/zeitplaene\/[0-9a-f-]{36}$/);
  });

  test('Sprunglink führt per Tastatur zum Inhalt', async ({ page }) => {
    await ssoLogin(page, 'it');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Zum Inhalt springen' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#inhalt')).toBeFocused();
  });

  test('sendet Sicherheits-Header und CSP', async ({ request }) => {
    const res = await request.get('/anmelden');
    const h = res.headers();
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['x-frame-options']).toBe('DENY');
    expect(h['content-security-policy']).toContain("default-src 'self'");
    expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
  });

  test('kein Seitwärts-Scrollen bei 320 px Breite (Reflow)', async ({ page }) => {
    await ssoLogin(page, 'it');
    await page.setViewportSize({ width: 320, height: 640 });
    for (const path of ['/', '/verwaltung/benutzer', '/anmelden']) {
      await page.goto(path);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow, path).toBe(false);
    }
  });

  test('Favicon ist eingebunden und ohne Anmeldung abrufbar', async ({ page, request }) => {
    await page.goto('/anmelden');
    await expect(page.locator('link[rel="icon"][type="image/svg+xml"]')).toHaveAttribute(
      'href',
      /favicon\.svg$/,
    );
    for (const pfad of ['/favicon.svg', '/favicon-32.png', '/apple-touch-icon.png']) {
      const r = await request.get(pfad);
      expect(r.status(), pfad).toBe(200);
    }
  });
});
