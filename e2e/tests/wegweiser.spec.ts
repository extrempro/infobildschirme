import { expect, test, type Page } from '@playwright/test';
import { simPlayer, zufallsCode } from '../../apps/server/tests/support/sim-player.ts';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin } from './helpers.ts';

// Wayfinding (from 0.57.0): create, structure with levels and symbols, switch for all screens
// and one screen, schedules, assignment on the screen page, preview, deleting locked.
const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

async function bildschirmKoppeln(page: Page, request: Page['request'], projekt: string) {
  const standort = `Standort ${projekt} ${rand()}`;
  const gruppe = `Gruppe ${projekt} ${rand()}`;
  await page.goto('/verwaltung/standorte');
  await page.getByLabel('Name', { exact: true }).fill(standort);
  await page.getByLabel('Kürzel').fill(`st-${rand()}`);
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByRole('row', { name: new RegExp(standort) })).toBeVisible();
  await page.goto('/bildschirme/gruppen');
  await page.getByLabel('Name', { exact: true }).fill(gruppe);
  await page.getByRole('combobox', { name: 'Bereich' }).selectOption({ label: 'Öffentlich' });
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByRole('row', { name: new RegExp(gruppe) })).toBeVisible();
  const player = await simPlayer();
  const code = zufallsCode();
  const anfrage = await request.post('/api/player/v1/kopplung', {
    data: { code, csr: player.csrPem, geraetekennung: player.kennung },
  });
  expect(anfrage.status()).toBe(201);
  await page.goto('/bildschirme/koppeln');
  await page.getByLabel('Code vom Display').fill(code);
  await page.getByRole('button', { name: 'Gerät suchen' }).click();
  const name = `Treppe ${rand()}`;
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Hochformat, um 90° gedreht').check();
  await page.getByRole('combobox', { name: 'Standort' }).selectOption({ label: standort });
  await page
    .getByRole('combobox', { name: 'Gruppe' })
    .selectOption({ label: `${gruppe} (Öffentlich)` });
  await page.getByRole('button', { name: 'Koppeln' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  return { name, url: page.url() };
}

const toast = (page: Page, text: string | RegExp) =>
  expect(page.getByRole('status').filter({ hasText: text })).toBeVisible();

test.describe('Wegweiser', () => {
  test('anlegen, Aufbau, schalten, Zeitplan, Bildschirm zuordnen, abweichen, löschen', async ({
    page,
  }, info) => {
    test.setTimeout(150_000);
    await ssoLogin(page, 'it');
    const bildschirm = await bildschirmKoppeln(page, page.request, info.project.name);

    await page.goto('/inhalte/wegweiser');
    await expect(page.getByRole('heading', { level: 1, name: 'Wegweiser' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    const name = `Foyer ${rand()}`;
    await page.getByRole('link', { name: 'Wegweiser anlegen' }).click();
    await expectNoSeriousA11yViolations(page);
    await page.getByLabel('Name', { exact: true }).fill(name);
    const bereich = page.getByRole('combobox', { name: 'Bereich' });
    if (await bereich.count()) await bereich.selectOption({ label: 'Öffentlich' });
    await page.getByRole('button', { name: 'Weiter zum Aufbau' }).click();

    // structure: the first level exists, a second one is added
    await expect(
      page.getByRole('heading', { level: 1, name: `Aufbau von „${name}“` }),
    ).toBeVisible();
    await toast(page, 'Wegweiser angelegt.');
    const ebenen = page.getByTestId('ebene');
    await expect(ebenen).toHaveCount(1);
    await ebenen.nth(0).getByLabel('Titel', { exact: true }).fill('2. Rang');
    await ebenen.nth(0).getByRole('group', { name: 'Links' }).getByLabel('Bar').check();
    await ebenen.nth(0).getByRole('group', { name: 'Rechts' }).getByLabel('WC').check();
    await page.getByRole('button', { name: 'Ebene hinzufügen' }).click();
    await expect(ebenen).toHaveCount(2);
    await expect(ebenen.nth(1).getByLabel('Titel', { exact: true })).toBeFocused();
    // empty title: error at the field
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(ebenen.nth(1).getByLabel('Titel', { exact: true })).toBeFocused();
    await ebenen.nth(1).getByLabel('Titel', { exact: true }).fill('Eingang');
    await ebenen.nth(1).getByLabel('Titel auf Englisch (optional)').fill('Entrance');
    await ebenen.nth(1).getByRole('group', { name: 'Links' }).getByLabel('Garderobe').check();
    await ebenen.nth(1).getByRole('group', { name: 'Mitte' }).getByLabel('Information').check();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: 'Speichern' }).click();

    // switching page
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await toast(page, 'Aufbau gespeichert.');
    const vorschau = page.frameLocator(`iframe[title="Live-Vorschau von ${name}"]`);
    await page.getByTestId('live-vorschau').scrollIntoViewIfNeeded();
    await expect(vorschau.getByTestId('wegweiser')).toBeVisible({ timeout: 20_000 });
    await expect(vorschau.getByTestId('wegweiser-garderobe')).toHaveAttribute('data-an', 'true');
    await expectNoSeriousA11yViolations(page);

    const garderobe = page.getByTestId('symbol-Eingang-garderobe');
    const garderobeKipp = garderobe.getByRole('button', {
      name: 'Garderobe (Eingang, links)',
      exact: true,
    });
    await expect(garderobeKipp).toHaveAttribute('aria-pressed', 'true');
    await garderobeKipp.click();
    await toast(page, /Garderobe \(Eingang, links\): aus/);
    await expect(garderobeKipp).toHaveAttribute('aria-pressed', 'false');
    // the preview only runs while it is on screen (on the phone it is far up)
    await page.getByTestId('live-vorschau').scrollIntoViewIfNeeded();
    await expect(vorschau.getByTestId('wegweiser-garderobe')).toHaveAttribute('data-an', 'false', {
      timeout: 10_000,
    });

    // schedule: the bar only at fixed times; then it follows the schedule
    await page.getByRole('button', { name: 'Zeitplan hinzufügen' }).click();
    await page.getByRole('combobox', { name: 'Symbol' }).selectOption({ label: 'Bar (links)' });
    await page.getByLabel('Von').fill('18:00');
    await page.getByLabel('Bis').fill('17:00');
    await page.getByRole('button', { name: 'Zeitplan anlegen' }).click();
    await expect(page.getByLabel('Bis')).toBeFocused();
    await expect(page.getByText('Das Ende muss nach dem Anfang liegen.')).toBeVisible();
    await page.getByLabel('Bis').fill('00:00');
    await page.getByRole('button', { name: 'Zeitplan anlegen' }).click();
    await toast(page, 'Zeitplan angelegt.');
    await expect(page.getByText('täglich 18:00–24:00')).toBeVisible();
    const bar = page.getByTestId('symbol-2. Rang-bar');
    await expect(bar).toContainText('· Zeitplan');
    await expect(bar.getByRole('button', { name: /Zeitplan folgen/ })).toHaveCount(0);
    // by hand: the schedule is left until „Zeitplan folgen“
    await bar.getByRole('button', { name: /^Bar · Zeitplan \(2\. Rang, links\)$/ }).click();
    await toast(page, /Bar \(2\. Rang, links\): (an|aus)/);
    await expect(bar).not.toContainText('· Zeitplan');
    await bar.getByRole('button', { name: /Zeitplan folgen/ }).click();
    await toast(page, 'folgt dem Zeitplan');
    await expect(bar).toContainText('· Zeitplan');

    // the screen shows the wayfinding view (Verwaltung)
    await page.goto(bildschirm.url);
    await page
      .getByRole('combobox', { name: 'Was zeigt der Bildschirm?' })
      .selectOption({ label: `Wegweiser „${name}“` });
    await page
      .getByRole('region', { name: 'Anzeige' })
      .getByRole('button', { name: 'Speichern' })
      .click();
    await toast(page, `dauerhaft den Wegweiser „${name}“`);

    // only this screen: the WC off; „angleichen“ removes it
    await page.goto('/inhalte/wegweiser');
    await page
      .getByRole('row', { name: new RegExp(name) })
      .getByRole('cell')
      .first()
      .click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

    // shutdown time: like the group (shown), none, own
    const ab = page.getByRole('region', { name: 'Abschaltzeit' });
    await expect(ab.getByLabel('Wie die Gruppe')).toBeChecked();
    await expect(ab.getByTestId('abschalt-gruppen')).toContainText('keine Abschaltzeit');
    await ab.getByLabel('Keine Abschaltzeit (immer an)').check();
    await expect(ab.getByText('kostet Strom und Lebensdauer')).toBeVisible();
    await ab.getByRole('button', { name: 'Abschaltzeit speichern' }).click();
    await toast(page, 'immer an');
    await ab.getByLabel('Eigene Zeit').check();
    await ab.getByLabel('Aus ab').fill('23:00');
    await ab.getByLabel('An um').fill('23:00');
    await ab.getByRole('button', { name: 'Abschaltzeit speichern' }).click();
    await expect(ab.getByText('müssen sich unterscheiden')).toBeVisible();
    await ab.getByLabel('An um').fill('06:30');
    await ab.getByLabel('Am Wochenende ganz aus').check();
    await ab.getByRole('button', { name: 'Abschaltzeit speichern' }).click();
    await toast(page, 'Abschaltzeit gespeichert.');
    await page.reload();
    await expect(ab.getByLabel('Eigene Zeit')).toBeChecked();
    await expect(ab.getByLabel('An um')).toHaveValue('06:30');
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('combobox', { name: 'Gilt für' }).selectOption({ label: bildschirm.name });
    await page.getByRole('button', { name: 'Anzeigen' }).click();
    await expect(
      page.getByText(`So zeigt „${bildschirm.name}“ den Wegweiser jetzt.`),
    ).toBeVisible();
    const wc = page.getByTestId('symbol-2. Rang-wc');
    const wcKipp = wc.getByRole('button', { name: 'WC (2. Rang, rechts)', exact: true });
    await expect(wcKipp).toHaveAttribute('aria-pressed', 'true');
    await expect(wc.getByRole('button', { name: /wie alle/i })).toHaveCount(0);
    await wcKipp.click();
    await toast(page, new RegExp(`WC \\(2\\. Rang, rechts\\) auf „${bildschirm.name}“: aus`));
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: `/tmp/kompakt-${info.project.name}.png`, fullPage: true });
    await expect(wcKipp).toHaveAttribute('aria-pressed', 'false');
    await expect(wc.getByRole('button', { name: /wie alle/i })).toBeVisible();
    await page.getByRole('button', { name: `„${bildschirm.name}“ angleichen` }).click();
    await toast(page, 'Angeglichen.');
    await expect(wcKipp).toHaveAttribute('aria-pressed', 'true');

    // in use: not deletable
    await page.getByRole('button', { name: 'Wegweiser löschen' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Löschen' }).click();
    await expect(page.getByRole('alert')).toContainText(`läuft noch auf „${bildschirm.name}“`);
  });

  test('Aufbau: Verlassen mit Änderungen fragt nach', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    await page.goto('/inhalte/wegweiser/neu');
    const name = `Verlassen ${rand()}`;
    await page.getByLabel('Name', { exact: true }).fill(name);
    const bereich = page.getByRole('combobox', { name: 'Bereich' });
    if (await bereich.count()) await bereich.selectOption({ index: 0 });
    await page.getByRole('button', { name: 'Weiter zum Aufbau' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: `Aufbau von „${name}“` }),
    ).toBeVisible();
    // loaded anew (right after sending a form, its redirect may leave for a few seconds)
    await page.reload();
    await page.getByTestId('ebene').first().getByLabel('Titel', { exact: true }).fill('Parkett');
    await page.getByRole('link', { name: 'Zurück zum Schalten' }).click();
    const dialog = page.getByRole('dialog', { name: 'Seite verlassen?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Verlassen' }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    // a click into a cell without link opens the detail page
    await page.goto('/inhalte/wegweiser');
    await page
      .getByRole('row', { name: new RegExp(name) })
      .getByRole('cell')
      .nth(1)
      .click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  });
});
