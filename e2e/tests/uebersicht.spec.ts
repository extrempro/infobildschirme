import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin } from './helpers.ts';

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
    await expect(page.getByRole('heading', { name: 'Noch keine Bildschirme' })).toBeVisible();
    // Version of the app in the footer, only after login
    await expect(page.getByRole('contentinfo')).toHaveText(/^Infobildschirme \d+\.\d+\.\d+$/);
    await expectNoSeriousA11yViolations(page);
  });

  test('IT sieht die Warnung zur Zwischen-CA; Gateway und Manifest hat der Worker ausgestellt', async ({
    page,
  }) => {
    await ssoLogin(page, 'it');
    const warnung = page.getByRole('region', { name: 'Zertifikate prüfen' });
    // The worker reports the certificates right after its start.
    await expect(async () => {
      await page.reload();
      await expect(warnung).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 30_000 });
    await expect(warnung).toContainText(/Zwischen-CA läuft am \d{1,2}\.\d{1,2}\.\d{4} ab/);
    await expect(warnung).not.toContainText('Gateway-Zertifikat');
    await expect(warnung).not.toContainText('Manifest-Signatur');
    await expectNoSeriousA11yViolations(page);
  });

  test('Redaktion sieht keine Warnung zu Zertifikaten', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Zertifikate prüfen' })).toHaveCount(0);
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
