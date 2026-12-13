import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin } from './helpers.ts';

// Verwaltung › Darstellung (decision 12/2026): colours, head per section, foot, fonts, logo.
// Placeholders only; the settings are global, so every step sets them completely.
test.describe('Verwaltung › Darstellung', () => {
  test.describe.configure({ mode: 'serial' });

  test('IT setzt Farben, Kopf, Adresse und Wichtig; Vorschau und Kontrastvorschlag (0.90.0)', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/darstellung');
    await expect(page).toHaveTitle('Darstellung – Verwaltung – Infobildschirme');
    await expect(page.getByTestId('darstellung-stand')).toHaveText('Alles gespeichert');
    await expectNoSeriousA11yViolations(page);

    // remove all colours (settings are global: start from a known state)
    const farben = page.getByRole('list', { name: 'Farben' });
    while ((await farben.getByRole('button', { name: /entfernen$/ }).count()) > 0) {
      await farben
        .getByRole('button', { name: /entfernen$/ })
        .first()
        .click();
    }
    // a colour too light: refused, with a darker one of the same hue to take over
    await page.getByRole('button', { name: 'Farbe hinzufügen' }).click();
    const neu = page.getByLabel('Neue Farbe', { exact: true });
    await neu.fill('#ffd700');
    await expect(page.getByTestId('neue-farbe-pruefung')).toContainText('Zu schwach auf Weiß');
    await expect(page.getByRole('button', { name: 'Hinzufügen', exact: true })).toBeDisabled();
    await page.getByRole('button', { name: /^Vorschlag #[0-9a-f]{6} übernehmen/ }).click();
    await expect(page.getByTestId('neue-farbe-pruefung')).toContainText('Kontrast');
    const vorschlag = await neu.inputValue();
    await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
    await page.getByRole('button', { name: 'Farbe hinzufügen' }).click();
    await neu.fill('#123456');
    await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
    await expect(farben.getByTestId('farbe')).toHaveCount(2);

    // the preview follows: the chosen colour on the title, the head words
    await farben.getByRole('button', { name: `Farbe ${vorschlag} in der Vorschau zeigen` }).click();
    await expect(page.getByTestId('vorschau-titel')).toBeVisible();
    await page.getByLabel('Links vom Logo: Allgemein').fill(`Haus ${Date.now() % 10_000}`);
    await expect(page.getByTestId('darstellung-stand')).toHaveText('Ungespeicherte Änderungen');
    await page.getByLabel('Rechts vom Logo: Allgemein').fill('Bereich A | Bereich B');
    await expect(page.getByTestId('darstellung-vorschau')).toContainText('Bereich A | Bereich B');

    // QR code without a web address: error
    await page.getByLabel('Adresse (optional)').fill('');
    await page.getByLabel('QR-Code daneben').check();
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByRole('alert')).toContainText(
      'Für den QR-Code brauchst du eine Web-Adresse.',
    );
    await page.getByLabel('Adresse (optional)').fill('www.example.com');
    await page.getByLabel('QR-Code daneben').check();

    // colour of important foot texts: white text has to be readable
    const wichtig = page.getByLabel('Farbe des Bands (optional)', { exact: true });
    await wichtig.fill('#f5a623');
    await expect(page.getByTestId('wichtig-pruefung')).toContainText(
      'Zu schwach mit weißer Schrift',
    );
    await wichtig.fill('#7a2e0e');
    await page.getByLabel('Zeigen als').selectOption({ label: 'Fußleiste mit wichtigem Text' });
    await expect(page.getByTestId('vorschau-wichtig')).toHaveCSS(
      'background-color',
      'rgb(122, 46, 14)',
    );
    await page.getByRole('radio', { name: 'Hoch' }).check();
    await expectNoSeriousA11yViolations(page);

    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Darstellung gespeichert.' }),
    ).toBeVisible();
    await expect(page.getByTestId('darstellung-stand')).toHaveText('Alles gespeichert');
    await page.reload();
    await expect(farben.getByTestId('farbe')).toHaveCount(2);
    await expect(farben).toContainText('#123456');
    await expect(page.getByLabel('Rechts vom Logo: Allgemein')).toHaveValue(
      'Bereich A | Bereich B',
    );
    await expect(page.getByLabel('Adresse (optional)')).toHaveValue('www.example.com');
    await expect(page.getByLabel('QR-Code daneben')).toBeChecked();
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
    await page.getByRole('button', { name: 'Entfernen', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Titelschrift entfernen?' })
      .getByRole('button', { name: 'Entfernen' })
      .click();
    await expect(page.getByRole('status').filter({ hasText: 'Schrift entfernt.' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Entfernen', exact: true })).toHaveCount(0);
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

    await page.getByRole('button', { name: 'Entfernen', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Logo entfernen?' })
      .getByRole('button', { name: 'Entfernen' })
      .click();
    await expect(page.getByRole('status').filter({ hasText: 'Logo entfernt.' })).toBeVisible();
    await expect(page.getByTestId('logo-status')).toHaveText('Kein Logo');
  });

  test('die Redaktion sieht die Seite nicht', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    const r = await page.goto('/verwaltung/darstellung');
    expect(r?.status()).toBe(403);
  });
});
