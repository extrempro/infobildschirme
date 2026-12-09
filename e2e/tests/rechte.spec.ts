import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { openNav, ssoLogin } from './helpers.ts';

test.describe('Rechte: Redaktion', () => {
  test('sieht keine Verwaltung in der Navigation, nur den eigenen Bereich', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
    await openNav(page);
    await expect(page.getByRole('link', { name: 'Übersicht' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Verwaltung' })).toHaveCount(0);
    await expect(page.locator('.bereich-fest')).toHaveText('Öffentlich');
    await expectNoSeriousA11yViolations(page);
  });

  test('erreicht Verwaltungsseiten auch nicht per URL', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
    for (const path of [
      '/verwaltung',
      '/verwaltung/benutzer',
      '/verwaltung/einladungen',
      '/verwaltung/gruppen',
      '/verwaltung/datenquelle',
      '/verwaltung/updates',
      '/verwaltung/benutzer/00000000-0000-4000-8000-000000000000',
    ]) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(403);
      await expect(page.getByRole('heading', { level: 1, name: 'Kein Zugriff' })).toBeVisible();
    }
  });

  test('kann Aktionen der Verwaltung nicht direkt aufrufen', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
    const origin = new URL(page.url()).origin;
    const res = await page.request.post('/verwaltung/einladungen?/einladen', {
      headers: { origin, 'x-sveltekit-action': 'true' },
      form: {
        anzeigename: 'x',
        email: 'x@example.com',
        rolle: 'redaktion',
        bereich: '00000000-0000-4000-8000-000000000000',
      },
    });
    const body = await res.text();
    expect(body).toContain('403');
    expect(body).not.toContain('Einladung erstellt');
  });

  test('kann keine Updates hochladen', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
    const origin = new URL(page.url()).origin;
    const res = await page.request.post('/verwaltung/updates/hochladen?name=paket.tar', {
      headers: { origin, 'content-type': 'application/octet-stream' },
      data: Buffer.from('kein Paket'),
    });
    expect(res.status()).toBe(403);
  });
});
