import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin } from './helpers.ts';

// Verwaltung › Protokoll (spec 12.1). Every login writes an entry, so the log is never empty here.
test.describe('Verwaltung › Protokoll', () => {
  test('IT filtert, öffnet Details und exportiert als Excel', async ({ page }) => {
    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/protokoll');
    await expect(page).toHaveTitle('Protokoll – Verwaltung – Infobildschirme');
    await expect(page.getByRole('table')).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    const filter = page.getByRole('region', { name: 'Filter' });
    await filter.getByLabel('Art').selectOption('anmeldung');
    await filter.getByLabel('Ergebnis').selectOption('ok');
    await filter.getByRole('button', { name: 'Anzeigen' }).click();
    await expect(page).toHaveURL(/modul=anmeldung/);
    await expect(page.getByRole('status').filter({ hasText: /\d+\s+Eintr(ag|äge)/ })).toBeVisible();
    const zeilen = page.getByRole('table').locator('tbody tr');
    await expect(zeilen.first()).toContainText('anmeldung');

    const erste = zeilen.first().locator('details');
    if ((await erste.count()) > 0) {
      await erste.locator('summary').click();
      await expect(erste.locator('li').first()).toBeVisible();
    }
    await expectNoSeriousA11yViolations(page);

    const download = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Als Excel exportieren' }).click();
    expect((await download).suggestedFilename()).toMatch(/^protokoll-.*\.xlsx$/);

    // the export is itself in the log
    await page.goto('/verwaltung/protokoll?modul=protokoll');
    await expect(page.getByRole('table').locator('tbody tr').first()).toContainText('exportiert');

    await filter.getByLabel('Suche').fill('gibt-es-nicht-xyz');
    await filter.getByRole('button', { name: 'Anzeigen' }).click();
    await expect(page.getByText('Keine Einträge für diesen Filter.')).toBeVisible();
  });

  test('die Redaktion erreicht die Seite nicht', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    const r = await page.goto('/verwaltung/protokoll');
    expect(r?.status()).toBe(403);
  });
});
