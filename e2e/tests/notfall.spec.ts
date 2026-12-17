import { expect, test } from '@playwright/test';
import { simPlayer, zufallsCode } from '../../apps/server/tests/support/sim-player.ts';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin, gruppeAnlegenSeite, standortAnlegen } from './helpers.ts';

const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

test.describe('Notfall', () => {
  test('IT pflegt Texte, löst einen Notfall für eine Gruppe aus und beendet ihn', async ({
    page,
    request,
  }, info) => {
    await ssoLogin(page, 'it');
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();

    // Template text
    const titel = `Räumung ${info.project.name} ${rand()}`;
    await page.goto('/verwaltung/notfall-texte');
    await expect(page).toHaveTitle('Notfall-Texte – Verwaltung – Infobildschirme');
    await page.getByLabel('Titel').fill(titel);
    await page
      .getByLabel('Text auf den Bildschirmen')
      .fill('Bitte verlassen Sie das Gebäude über die gekennzeichneten Ausgänge.');
    await page.getByRole('button', { name: 'Anlegen' }).click();
    await expect(page.getByRole('row', { name: new RegExp(titel) })).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    // A screen in its own group
    const standort = `Standort ${rand()}`;
    const gruppe = `Notfallgruppe ${rand()}`;
    await standortAnlegen(page, standort, `st-${rand()}`);
    await gruppeAnlegenSeite(page, gruppe, 'Öffentlich');
    const player = await simPlayer();
    const code = zufallsCode();
    expect(
      (
        await request.post('/api/player/v1/kopplung', {
          data: { code, csr: player.csrPem, geraetekennung: player.kennung },
        })
      ).status(),
    ).toBe(201);
    await page.goto('/bildschirme/koppeln');
    await page.getByLabel('Code vom Display').fill(code);
    await page.getByRole('button', { name: 'Gerät suchen' }).click();
    const name = `Notfall-Test ${rand()}`;
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByRole('combobox', { name: 'Standort' }).selectOption({ label: standort });
    await page
      .getByRole('combobox', { name: 'Gruppe' })
      .selectOption({ label: `${gruppe} (Öffentlich)` });
    await page.getByRole('button', { name: 'Koppeln', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

    // Trigger via the button in the header
    await page.getByRole('link', { name: 'Notfall', exact: true }).click();
    await expect(page).toHaveTitle('Notfall – Infobildschirme');
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('combobox', { name: 'Bereich' }).selectOption({ label: 'Öffentlich' });
    // only the field of the chosen target and text shows (0.129.0)
    await expect(page.getByRole('combobox', { name: 'Gruppe' })).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: 'Standort' })).toHaveCount(0);
    await expect(page.getByLabel('Text der Meldung')).toHaveCount(0);
    await page.getByLabel('Ein Standort').check();
    await expect(page.getByRole('combobox', { name: 'Standort' })).toBeVisible();
    await page.getByLabel('Eine Gruppe').check();
    await expect(page.getByRole('combobox', { name: 'Standort' })).toHaveCount(0);
    await page
      .getByRole('combobox', { name: 'Gruppe' })
      .selectOption({ label: `${gruppe} (Öffentlich)` });
    await page.getByLabel(new RegExp(titel)).check();
    await page.getByRole('button', { name: 'Weiter zur Prüfung' }).click();
    const pruefung = page.getByRole('status').filter({ hasText: '1 Bildschirme' });
    await expect(pruefung).toContainText(name);
    await expect(pruefung).toContainText('nicht verbunden');
    await expect(
      page.getByRole('img', { name: /Vorschau der Meldung: Bitte verlassen Sie das Gebäude/ }),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: 'Notfall jetzt auslösen' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Notfall ausgelöst für 1 Bildschirme.' }),
    ).toBeVisible();

    // Banner on every page; the active emergency is listed
    const aktiv = page.getByRole('region', { name: 'Aktive Notfälle' });
    await expect(aktiv).toContainText(`Gruppe „${gruppe}“ (Öffentlich)`);
    await page.goto('/');
    await expect(page.getByText('Notfall aktiv:').first()).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    // End
    await page.getByRole('link', { name: 'Zum Notfall' }).click();
    const eintrag = aktiv.getByRole('listitem').filter({ hasText: gruppe });
    await eintrag.getByRole('button', { name: 'Notfall beenden' }).click();
    await page
      .getByRole('dialog', { name: 'Notfall beenden?' })
      .getByRole('button', { name: 'Beenden' })
      .click();
    await expect(page.getByRole('status').filter({ hasText: 'Notfall beendet.' })).toBeVisible();
    await expect(aktiv.getByRole('listitem').filter({ hasText: gruppe })).toHaveCount(0);

    // Free text needs content
    await page.getByLabel('Eigener Text', { exact: true }).check();
    await page.getByRole('button', { name: 'Weiter zur Prüfung' }).click();
    await expect(page.getByRole('alert')).toContainText('Gib einen Text ein');
  });

  test('Redaktion sieht keinen Notfall-Knopf und erreicht die Seite nicht', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Notfall', exact: true })).toHaveCount(0);
    expect((await page.goto('/notfall'))?.status()).toBe(403);
    expect((await page.goto('/verwaltung/notfall-texte'))?.status()).toBe(403);
  });
});
