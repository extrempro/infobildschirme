import { expect, test } from '@playwright/test';
import { simPlayer, zufallsCode } from '../../apps/server/tests/support/sim-player.ts';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin, gruppeAnlegenSeite } from './helpers.ts';

const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

// Großansicht und Wandansicht (spec 6.4). The worker builds the manifest after pairing.
test.describe('Großansicht und Wand', () => {
  test('IT öffnet die Großansicht mit Vorschau und Screenshot und sieht die Wand', async ({
    page,
    request,
  }, info) => {
    await ssoLogin(page, 'it');
    const standort = `Standort ${info.project.name} ${rand()}`;
    const gruppe = `Gruppe ${info.project.name} ${rand()}`;
    await page.goto('/verwaltung/standorte');
    await page.getByLabel('Name', { exact: true }).fill(standort);
    await page.getByLabel('Kürzel').fill(`st-${rand()}`);
    await page.getByRole('button', { name: 'Anlegen' }).click();
    await expect(page.getByRole('row', { name: new RegExp(standort) })).toBeVisible();
    await gruppeAnlegenSeite(page, gruppe, 'Öffentlich');
    const player = await simPlayer();
    const code = zufallsCode();
    const anfrage = await request.post('/api/player/v1/kopplung', {
      data: { code, csr: player.csrPem, geraetekennung: player.kennung },
    });
    expect(anfrage.status()).toBe(201);
    await page.goto('/bildschirme/koppeln');
    await page.getByLabel('Code vom Display').fill(code);
    await page.getByRole('button', { name: 'Gerät suchen' }).click();
    const name = `Wand-Test ${rand()}`;
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByLabel('Hochformat, um 90° gedreht').check();
    await page.getByRole('combobox', { name: 'Standort' }).selectOption({ label: standort });
    await page
      .getByRole('combobox', { name: 'Gruppe' })
      .selectOption({ label: `${gruppe} (Öffentlich)` });
    await page.getByRole('button', { name: 'Koppeln' }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

    // Large view from the detail page; the preview appears once the worker built the manifest.
    await page.getByRole('link', { name: 'Großansicht öffnen' }).click();
    await expect(page).toHaveTitle(`Großansicht ${name} – Bildschirme – Infobildschirme`);
    const seite = page.url().replace(/\/gross.*$/, '');
    // back to the screen as a button in the title row (from 0.74.1)
    await expect(page.getByRole('link', { name: 'Bildschirm öffnen' })).toHaveAttribute(
      'href',
      new URL(seite).pathname,
    );
    const vorschau = page.locator(`iframe[title^="Vorschau von ${name}"]`);
    await expect(async () => {
      await page.reload();
      await expect(vorschau).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 30_000 });
    await expect(
      page.frameLocator(`iframe[title^="Vorschau von ${name}"]`).getByTestId('rueckfall'),
    ).toBeVisible();
    // display frame around the preview (from 0.80.0), not in full screen
    const geraet = page.getByTestId('geraet');
    await expect(geraet).toBeVisible();
    expect(await geraet.evaluate((e) => getComputedStyle(e).boxShadow)).not.toBe('none');
    // full screen of the frame and back (from 0.56.0)
    await page.getByRole('button', { name: 'Vollbild', exact: true }).click();
    await expect
      .poll(() => page.evaluate(() => document.fullscreenElement?.getAttribute('data-testid')))
      .toBe('vollbild-flaeche');
    expect(await geraet.evaluate((e) => getComputedStyle(e).boxShadow)).toBe('none');
    await page.getByRole('button', { name: 'Vollbild beenden' }).click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull();
    // The UI renders at 1080 × 1920 and is scaled into the frame.
    await expect(async () => {
      const f = (await vorschau.boundingBox())!;
      const r = (await vorschau.locator('..').boundingBox())!;
      expect(Math.abs(f.width - r.width)).toBeLessThan(2);
      expect(Math.abs(f.height - r.height)).toBeLessThan(2);
    }).toPass({ timeout: 5000 });
    await page.screenshot({ path: test.info().outputPath('grossansicht.png') });
    const leiste = page.getByRole('complementary', { name: 'Was läuft' });
    await expect(leiste.getByRole('heading', { name: 'Läuft jetzt' })).toBeVisible();
    await expect(leiste.getByRole('heading', { name: 'Als Nächstes' })).toBeVisible();
    await expect(leiste).toContainText('Noch nie verbunden');
    await expectNoSeriousA11yViolations(page);

    // Screenshot (is): none yet, request one
    await page
      .getByRole('navigation', { name: 'Ansicht' })
      .getByRole('link', { name: 'Screenshot' })
      .click();
    await expect(page).toHaveURL(/ansicht=screenshot/);
    await expect(page.getByText('Noch kein Screenshot.')).toBeVisible();
    await page.getByRole('button', { name: 'Neuen Screenshot anfordern' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Screenshot angefordert' }),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    // List for the editors (from 0.68.0): tiles by group, state in words, no technics
    await page.goto('/bildschirme');
    const kachel2 = page.getByRole('listitem').filter({ hasText: name });
    await expect(kachel2).toContainText('Nicht eingerichtet');
    // format as icon with word (from 0.87.0)
    await expect(kachel2.locator('[data-format="hoch"]')).toHaveText('Hoch');
    await expect(kachel2).not.toContainText('°C');
    const grossKnopf = kachel2.getByRole('link', {
      name: new RegExp(`Großansicht von ${name} öffnen$`),
    });
    await expect(grossKnopf).toHaveAttribute('href', /\/gross/);
    await expectNoSeriousA11yViolations(page);
    // from 0.74.1 a click anywhere on the card (also the image) opens the screen …
    await kachel2.locator('.bild').click({ position: { x: 10, y: 10 } });
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Diagnose öffnen' })).toBeVisible();
    await page.goto('/bildschirme');
    await kachel2.getByText('Hoch', { exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await page.goto('/bildschirme');
    // … only the button on the image opens the large view, and from there the screen again
    await grossKnopf.click();
    await expect(
      page.getByRole('heading', { level: 1, name: `Großansicht: ${name}` }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Bildschirm öffnen' }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await page.goto('/bildschirme');

    // Wall: tiles in the screen's format, the whole tile opens the large view
    await page
      .getByRole('navigation', { name: 'Darstellung' })
      .getByRole('link', { name: 'Wand' })
      .click();
    await expect(page).toHaveURL(/ansicht=wand/);
    const wand = page.getByRole('list', { name: 'Bildschirme als Wand' });
    const kachel = wand.getByRole('listitem').filter({ hasText: name });
    await expect(kachel).toContainText('Noch nie verbunden');
    await expect(kachel).toContainText('Letzter Stand');
    await expect(kachel.locator('[data-format="hoch"]')).toHaveText('Hoch');
    await expectNoSeriousA11yViolations(page);
    await kachel.getByRole('link', { name: /Großansicht öffnen$/ }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: `Großansicht: ${name}` }),
    ).toBeVisible();
  });

  test('die Redaktion sieht die Großansicht ohne Screenshot', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    await page.goto('/bildschirme?ansicht=wand');
    const erste = page
      .getByRole('list', { name: 'Bildschirme als Wand' })
      .getByRole('link')
      .first();
    if ((await erste.count()) === 0) return;
    await erste.click();
    await expect(page.getByRole('heading', { level: 1, name: /^Großansicht: / })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Ansicht' })).toHaveCount(0);
    // after paging, „Bildschirm öffnen“ leads to the screen shown (0.74.1)
    const naechster = page.getByRole('link', { name: /^Nächster: / });
    if (await naechster.count()) {
      const vorher = new URL(page.url()).pathname;
      await naechster.click();
      await expect.poll(() => new URL(page.url()).pathname).not.toBe(vorher);
      const id = new URL(page.url()).pathname.split('/')[2];
      await expect(page.getByRole('link', { name: 'Bildschirm öffnen' })).toHaveAttribute(
        'href',
        `/bildschirme/${id}`,
      );
    }
    await page.goto(`${page.url().split('?')[0]}?ansicht=screenshot`);
    await expect(page.getByRole('button', { name: 'Neuen Screenshot anfordern' })).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);
  });
});
