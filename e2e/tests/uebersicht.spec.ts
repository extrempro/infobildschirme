import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';

test.describe('Übersicht (leere Verwaltung)', () => {
  test('zeigt die Startseite mit Überschrift und Hinweis', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('Übersicht – Infobildschirme');
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Noch keine Bildschirme' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  });

  test('hat keine schweren Verstöße gegen die Barrierefreiheit', async ({ page }) => {
    await page.goto('/');
    await expectNoSeriousA11yViolations(page);
  });

  test('Sprunglink führt per Tastatur zum Inhalt', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Zum Inhalt springen' });
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#inhalt')).toBeFocused();
  });

  test('sendet Sicherheits-Header und CSP', async ({ request }) => {
    const res = await request.get('/');
    const h = res.headers();
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['x-frame-options']).toBe('DENY');
    expect(h['content-security-policy']).toContain("default-src 'self'");
    expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
  });

  test('kein Seitwärts-Scrollen bei 320 px Breite (Reflow)', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
