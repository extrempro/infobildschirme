import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin } from './helpers.ts';

// Verwaltung › Darstellung (decision 12/2026): colours, head per section, foot, fonts, logo.
// Placeholders only; the settings are global, so every step sets them completely.
test.describe('Verwaltung › Darstellung', () => {
  test.describe.configure({ mode: 'serial' });

  test('IT setzt Farben, Kopf und Fuß; zu helle Farben werden abgelehnt', async ({ page }) => {
    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/darstellung');
    await expect(page).toHaveTitle('Darstellung – Verwaltung – Infobildschirme');
    await expectNoSeriousA11yViolations(page);

    await page.getByLabel('Farben (eine je Zeile, #rrggbb)').fill('#123456\n#ffd700');
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByRole('alert')).toContainText('#ffd700 ist auf Weiß zu schwach');

    await page.getByLabel('Farben (eine je Zeile, #rrggbb)').fill('#123456\n#8a3b12');
    await page.getByLabel('Links vom Logo: Allgemein').fill('Haus');
    await page.getByLabel('Rechts vom Logo: Allgemein').fill('Bereich A | Bereich B');
    // QR code without a web address: error
    await page.getByLabel('Web-Adresse unten rechts (optional)').fill('');
    await page.getByLabel('QR-Code neben der Web-Adresse zeigen').check();
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByRole('alert')).toContainText(
      'Für den QR-Code brauchst du eine Web-Adresse.',
    );
    await page.getByLabel('Web-Adresse unten rechts (optional)').fill('www.example.com');
    await page.getByLabel('QR-Code neben der Web-Adresse zeigen').check();
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Darstellung gespeichert.' }),
    ).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Farben (eine je Zeile, #rrggbb)')).toHaveValue(
      '#123456\n#8a3b12',
    );
    await expect(page.getByRole('list', { name: 'Gespeicherte Farben' })).toContainText(
      '#8a3b12 · Kontrast',
    );
    await expect(page.getByLabel('Rechts vom Logo: Allgemein')).toHaveValue(
      'Bereich A | Bereich B',
    );
    await expect(page.getByLabel('Web-Adresse unten rechts (optional)')).toHaveValue(
      'www.example.com',
    );
    await expect(page.getByLabel('QR-Code neben der Web-Adresse zeigen')).toBeChecked();
    await expectNoSeriousA11yViolations(page);

    // colour of important foot texts (0.89.0): white text has to be readable on it
    const wichtig = page.getByLabel('Farbe des Bands (optional)');
    await wichtig.fill('#f5a623');
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByRole('alert')).toContainText('Weiße Schrift auf #f5a623 ist zu schwach');
    await wichtig.fill('#7a2e0e');
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Darstellung gespeichert.' }),
    ).toBeVisible();
    await page.reload();
    await expect(wichtig).toHaveValue('#7a2e0e');
    await wichtig.fill('');
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Darstellung gespeichert.' }),
    ).toBeVisible();
  });

  test('IT lädt eine Schrift hoch und entfernt sie; anderes als WOFF2 wird abgelehnt', async ({
    page,
  }) => {
    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/darstellung');
    const feld = page.getByLabel('Datei für Titelschrift');
    await feld.setInputFiles({
      name: 'schrift.woff2',
      mimeType: 'font/woff2',
      buffer: Buffer.from('keine Schrift, nur Text'.repeat(10)),
    });
    const hochladen = page
      .locator('form')
      .filter({ has: feld })
      .getByRole('button', { name: 'Hochladen' });
    await hochladen.click();
    await expect(page.getByRole('alert')).toContainText('keine WOFF2-Datei');
    await expect(feld).toHaveAttribute('aria-invalid', 'true');

    await feld.setInputFiles({
      name: 'schrift.woff2',
      mimeType: 'font/woff2',
      buffer: Buffer.concat([Buffer.from('wOF2'), Buffer.alloc(200, 7)]),
    });
    await hochladen.click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Schrift gespeichert.' }),
    ).toBeVisible();
    await expect(page.getByText(/eigene Schrift \(1 KB\)/)).toBeVisible();
    await page.getByRole('button', { name: 'Entfernen' }).click();
    await page
      .getByRole('dialog', { name: 'Titelschrift entfernen?' })
      .getByRole('button', { name: 'Entfernen' })
      .click();
    await expect(page.getByRole('status').filter({ hasText: 'Schrift entfernt.' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Entfernen' })).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);
  });

  test('IT lädt ein Logo hoch, der Worker rechnet es um; anderes wird abgelehnt', async ({
    page,
  }) => {
    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/darstellung');
    const feld = page.getByLabel('Logodatei');
    const hochladen = page
      .locator('form')
      .filter({ has: feld })
      .getByRole('button', { name: 'Hochladen' });
    await feld.setInputFiles({
      name: 'logo.png',
      mimeType: 'image/png',
      buffer: Buffer.from('kein Bild, nur Text'.repeat(10)),
    });
    await hochladen.click();
    await expect(page.getByRole('alert')).toContainText('kein SVG, PNG oder WebP');
    await expect(feld).toHaveAttribute('aria-invalid', 'true');

    await feld.setInputFiles({
      name: 'logo.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="#123456"/></svg>',
      ),
    });
    await hochladen.click();
    await expect(page.getByRole('status').filter({ hasText: 'Logo hochgeladen.' })).toBeVisible();
    // the worker converts it in the background; the page shows it once it is done
    const vorschau = page.getByTestId('logo-vorschau');
    await expect(async () => {
      await page.reload();
      await expect(vorschau).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 30_000 });
    expect(await vorschau.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1024);
    await expectNoSeriousA11yViolations(page);

    await page.getByRole('button', { name: 'Entfernen' }).click();
    await page
      .getByRole('dialog', { name: 'Logo entfernen?' })
      .getByRole('button', { name: 'Entfernen' })
      .click();
    await expect(page.getByRole('status').filter({ hasText: 'Logo entfernt.' })).toBeVisible();
    await expect(page.getByTestId('logo-status')).toHaveText('Kein Logo hinterlegt.');
  });

  test('die Redaktion sieht die Seite nicht', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    const r = await page.goto('/verwaltung/darstellung');
    expect(r?.status()).toBe(403);
  });
});
