import { expect, test, type Page } from '@playwright/test';
import { simPlayer, zufallsCode } from '../../apps/server/tests/support/sim-player.ts';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { openNav, ssoLogin, gruppeAnlegenSeite, standortAnlegen } from './helpers.ts';

const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

/** IT creates location and group in area „Öffentlich“; returns their names. */
async function stammdaten(page: Page, project: string) {
  const standort = `Standort ${project} ${rand()}`;
  const gruppe = `Gruppe ${project} ${rand()}`;
  await standortAnlegen(page, standort, `st-${rand()}`);
  await expectNoSeriousA11yViolations(page);

  await gruppeAnlegenSeite(page, gruppe, 'Öffentlich');
  await expectNoSeriousA11yViolations(page);
  return { standort, gruppe };
}

test.describe('Bildschirme koppeln und steuern', () => {
  test('Neu koppeln (gleiche Hardware) und Gerät tauschen (anderes Gerät)', async ({
    page,
    request,
  }, info) => {
    await ssoLogin(page, 'it');
    const { standort, gruppe } = await stammdaten(page, info.project.name);
    const anfragen = async (csr: string, kennung: string, code = zufallsCode()) => {
      const r = await request.post('/api/player/v1/kopplung', {
        data: { code, csr, geraetekennung: kennung },
      });
      expect(r.status()).toBe(201);
      return { code, token: ((await r.json()) as { abholToken: string }).abholToken };
    };
    const abholen = async (abholToken: string) =>
      (
        (await (
          await request.post('/api/player/v1/kopplung/abholen', { data: { abholToken } })
        ).json()) as { status: string }
      ).status;

    // first pairing
    const player = await simPlayer();
    const erste = await anfragen(player.csrPem, player.kennung);
    await page.goto('/bildschirme/koppeln');
    await page.getByLabel('Code vom Display').fill(erste.code);
    await page.getByRole('button', { name: 'Gerät suchen' }).click();
    const name = `Kasse ${rand()}`;
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByLabel('Querformat', { exact: true }).check();
    await page.getByRole('combobox', { name: 'Standort' }).selectOption({ label: standort });
    await page
      .getByRole('combobox', { name: 'Gruppe' })
      .selectOption({ label: `${gruppe} (Öffentlich)` });
    await page.getByRole('button', { name: 'Koppeln', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    const detail = page.url();
    const bereich = page.getByRole('region', { name: 'Neu koppeln und Gerät tauschen' });
    await expect(bereich.getByTestId('kopplung-noetig')).toHaveCount(0);

    // the same device asks again (e.g. certificate expired)
    const wieder = await simPlayer();
    const zweite = await anfragen(wieder.csrPem, player.kennung);
    await page.reload();
    await expect(bereich.getByTestId('kopplung-noetig')).toContainText(
      'gleiche Hardware wie bisher',
    );
    await expect(page.getByText('Warnung:').locator('..')).toContainText('Kopplung nötig');
    await page.goto('/');
    await expect(page.getByRole('region', { name: 'Braucht Aufmerksamkeit' })).toContainText(
      `${name} (S-`,
    );
    await page.goto(detail);
    await expectNoSeriousA11yViolations(page);
    await bereich.getByRole('button', { name: 'Neu koppeln' }).click();
    await page
      .getByRole('dialog', { name: `${name} neu koppeln?` })
      .getByRole('button', { name: 'Neu koppeln' })
      .click();
    await expect(page.getByRole('status').filter({ hasText: 'Neu gekoppelt.' })).toBeVisible();
    expect(await abholen(zweite.token)).toBe('bestaetigt');
    await expect(bereich.getByTestId('kopplung-noetig')).toHaveCount(0);

    // swap: wrong code, then the code of another device
    await bereich.getByLabel('Code vom neuen Gerät').fill('ZZZZZZ');
    await bereich.getByRole('button', { name: 'Gerät tauschen' }).click();
    await expect(bereich.getByRole('alert')).toContainText('Zu diesem Code wartet kein Gerät');
    await expect(bereich.getByLabel('Code vom neuen Gerät')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    const anderes = await simPlayer();
    const dritte = await anfragen(anderes.csrPem, anderes.kennung);
    await bereich.getByLabel('Code vom neuen Gerät').fill(dritte.code);
    await bereich.getByRole('button', { name: 'Gerät tauschen' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Gerät getauscht.' })).toBeVisible();
    expect(await abholen(dritte.token)).toBe('bestaetigt');
    await expect(
      page
        .getByRole('region', { name: 'Gerät und Zertifikat' })
        .getByText(`${anderes.kennung.slice(0, 12)}…`),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test('Gerät fragt an, IT koppelt per Code, Gerät holt sein Zertifikat ab', async ({
    page,
    request,
  }, info) => {
    await ssoLogin(page, 'it');
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
    const { standort, gruppe } = await stammdaten(page, info.project.name);

    // The player asks to be paired.
    const player = await simPlayer();
    const code = zufallsCode();
    const anfrage = await request.post('/api/player/v1/kopplung', {
      data: { code, csr: player.csrPem, geraetekennung: player.kennung },
    });
    expect(anfrage.status()).toBe(201);
    const { abholToken } = (await anfrage.json()) as { abholToken: string };
    const warten = await request.post('/api/player/v1/kopplung/abholen', { data: { abholToken } });
    expect(await warten.json()).toEqual({ status: 'wartend' });

    // IT enters the code (lower case with space works too).
    await page.goto('/bildschirme/koppeln');
    await expectNoSeriousA11yViolations(page);
    await page
      .getByLabel('Code vom Display')
      .fill(`${code.slice(0, 3).toLowerCase()} ${code.slice(3)}`);
    await page.getByRole('button', { name: 'Gerät suchen' }).click();
    await expect(page.getByRole('heading', { name: '2. Gerät prüfen' })).toBeVisible();
    await expect(page.getByText(`${player.kennung.slice(0, 12)}…`)).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    const name = `Foyer ${rand()}`;
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByLabel('Hochformat, um 90° gedreht').check();
    await page.getByRole('combobox', { name: 'Standort' }).selectOption({ label: standort });
    await page
      .getByRole('combobox', { name: 'Gruppe' })
      .selectOption({ label: `${gruppe} (Öffentlich)` });
    await page.getByRole('button', { name: 'Koppeln', exact: true }).click();

    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(page.locator('.sg-chip')).toHaveText('Noch nie verbunden');
    await expect(
      page.getByRole('status').filter({ hasText: 'Bildschirm gekoppelt.' }),
    ).toBeVisible();
    await expect(page.getByText('1080 × 1920')).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    // Rename (IT): the short name stays, the new name is the heading right away
    await page.getByRole('button', { name: 'Umbenennen' }).click();
    const feld = page
      .getByRole('region', { name: 'Umbenennen' })
      .getByLabel('Name', { exact: true });
    await expect(feld).toBeFocused();
    await feld.fill('');
    await page
      .getByRole('region', { name: 'Umbenennen' })
      .getByRole('button', { name: 'Speichern' })
      .click();
    await expect(page.getByText('Gib einen Namen ein.')).toBeVisible();
    await expect(feld).toHaveAttribute('aria-invalid', 'true');
    const neuerName = `${await page.getByRole('heading', { level: 1 }).innerText()} Ost`;
    await feld.fill(neuerName);
    // leaving with an unsaved name asks first
    await page
      .getByRole('navigation', { name: 'Pfad' })
      .getByRole('link', { name: 'Bildschirme' })
      .click();
    const frage = page.getByRole('dialog', { name: 'Seite verlassen?' });
    await expect(frage).toBeVisible();
    await frage.getByRole('button', { name: 'Bleiben' }).click();
    await page
      .getByRole('region', { name: 'Umbenennen' })
      .getByRole('button', { name: 'Speichern' })
      .click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Bildschirm umbenannt.' }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: neuerName })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Umbenennen' })).toBeHidden();
    // and back (the later steps use the original name)
    await page.getByRole('button', { name: 'Umbenennen' }).click();
    await expect(feld).toHaveValue(neuerName);
    await feld.fill(neuerName.replace(/ Ost$/, ''));
    await page
      .getByRole('region', { name: 'Umbenennen' })
      .getByRole('button', { name: 'Speichern' })
      .click();
    await expect(
      page.getByRole('heading', { level: 1, name: neuerName.replace(/ Ost$/, '') }),
    ).toBeVisible();

    // Mounting: shown and changeable (IT); the other portrait variant if upside down.
    const montage = page.getByRole('region', { name: 'Montage' });
    await expect(montage.getByLabel('Hochformat, um 90° gedreht')).toBeChecked();
    await montage.getByLabel('Hochformat, um 270° gedreht').check();
    await montage.getByRole('button', { name: 'Speichern' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Das Gerät dreht die Anzeige' }),
    ).toBeVisible();
    // stays chosen right after saving, without reload (no form reset)
    await expect(montage.getByLabel('Hochformat, um 270° gedreht')).toBeChecked();
    await montage.getByRole('button', { name: 'Speichern' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Das Gerät dreht die Anzeige' }),
    ).toBeVisible();
    await expect(montage.getByLabel('Hochformat, um 270° gedreht')).toBeChecked();
    await page.reload();
    await expect(montage.getByLabel('Hochformat, um 270° gedreht')).toBeChecked();
    await expect(page.getByText('Hochformat, um 270° gedreht').first()).toBeVisible();

    // Input of the display (0.110.0): learn by default, set, stays after saving
    const eingangKarte = page.getByRole('region', { name: 'Eingang am Display' });
    const eingang = eingangKarte.getByRole('combobox', { name: 'Eingang' });
    await expect(eingang).toHaveValue('');
    await eingang.selectOption('HDMI 2');
    await eingangKarte.getByRole('button', { name: 'Speichern' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'hält das Display auf HDMI 2' }),
    ).toBeVisible();
    await expect(eingang).toHaveValue('HDMI 2');
    await page.reload();
    await expect(eingang).toHaveValue('HDMI 2');
    await expectNoSeriousA11yViolations(page);

    // Group: the IT moves the screen; the schedule page lists it under the new group.
    const detail = page.url();
    const zweite = `${gruppe} B`;
    await gruppeAnlegenSeite(page, zweite, 'Öffentlich');
    await page.goto(detail);
    const bereichGruppe = page.getByRole('region', { name: 'Gruppe', exact: true });
    const wert = await bereichGruppe.locator('option', { hasText: zweite }).getAttribute('value');
    await bereichGruppe.getByLabel('Gruppe des Bildschirms').selectOption(wert!);
    await bereichGruppe.getByRole('button', { name: 'Speichern' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: `die Zeitpläne von „${zweite}“` }),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.goto('/zeitplaene');
    await expect(page.getByRole('row', { name: new RegExp(zweite) })).toContainText('1 Bildschirm');
    await page.getByRole('link', { name: zweite, exact: true }).click();
    await expect(page.getByText(`${name} (S-`)).toBeVisible();
    await page.goto(detail);

    // The player fetches its certificate exactly once.
    const abgeholt = (await (
      await request.post('/api/player/v1/kopplung/abholen', { data: { abholToken } })
    ).json()) as Record<string, string>;
    expect(abgeholt.status).toBe('bestaetigt');
    expect(abgeholt.zertifikat).toContain('BEGIN CERTIFICATE');
    expect(abgeholt.wurzel).toContain('BEGIN CERTIFICATE');
    expect(abgeholt.gateway).toMatch(/^wss:\/\//);
    const nochmal = await request.post('/api/player/v1/kopplung/abholen', { data: { abholToken } });
    expect(nochmal.status()).toBe(410);

    // Command
    await page.getByRole('button', { name: 'Identifizieren' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Befehl gesendet.' })).toBeVisible();
    await expect(page.getByRole('row', { name: /Identifizieren/ })).toBeVisible();

    // List by group: the name opens the screen
    await page.goto('/bildschirme');
    await expect(page.getByRole('link', { name, exact: true })).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    // Lock
    await page.getByRole('link', { name, exact: true }).click();
    await page.getByRole('button', { name: 'Gerät sperren' }).click();
    await expect(page.getByRole('dialog', { name: 'Gerät sperren?' })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Sperren' }).click();
    await expect(page.locator('.sg-chip')).toHaveText('Gesperrt');
    await expect(page.getByRole('button', { name: 'Identifizieren' })).toHaveCount(0);

    // Retire: gone from the list, detail page 404
    await page.getByRole('button', { name: 'Bildschirm ausmustern' }).click();
    await expect(page.getByRole('dialog', { name: 'Bildschirm ausmustern?' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('dialog').getByRole('button', { name: 'Ausmustern' }).click();
    await expect(page).toHaveURL(/\/bildschirme\?ausgemustert/);
    await expect(
      page.getByRole('status').filter({ hasText: 'Bildschirm ausgemustert.' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name, exact: true })).toHaveCount(0);
    expect((await page.goto(detail))?.status()).toBe(404);
  });

  test('ungültige Anfragen des Agents werden abgewiesen', async ({ request }) => {
    const player = await simPlayer();
    const falscherCode = await request.post('/api/player/v1/kopplung', {
      data: { code: 'O0I1L!', csr: player.csrPem, geraetekennung: player.kennung },
    });
    expect(falscherCode.status()).toBe(400);
    const kaputteCsr = await request.post('/api/player/v1/kopplung', {
      data: { code: zufallsCode(), csr: 'x'.repeat(200), geraetekennung: player.kennung },
    });
    expect(kaputteCsr.status()).toBe(400);
    const unbekannt = await request.post('/api/player/v1/kopplung/abholen', {
      data: { abholToken: 'a'.repeat(43) },
    });
    expect(unbekannt.status()).toBe(404);
  });

  test('Code ohne wartendes Gerät gibt einen Hinweis', async ({ page }) => {
    await ssoLogin(page, 'it');
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
    await page.goto('/bildschirme/koppeln');
    await page.getByLabel('Code vom Display').fill('ZZZZZZ');
    await page.getByRole('button', { name: 'Gerät suchen' }).click();
    await expect(page.getByRole('alert')).toContainText('Zu diesem Code wartet kein Gerät');
    await expect(page.getByLabel('Code vom Display')).toHaveAttribute('aria-invalid', 'true');
  });
});

test.describe('Bildschirme: Rechte der Redaktion', () => {
  test('sieht die Liste, aber weder Koppeln noch Gruppen und erreicht sie nicht per URL', async ({
    page,
  }) => {
    await ssoLogin(page, 'redaktion');
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();
    await openNav(page);
    await page.getByRole('link', { name: 'Bildschirme', exact: true }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'Bildschirme' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Bildschirm koppeln' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Koppeln', exact: true })).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);
    await expect(page.getByRole('link', { name: 'Flotte', exact: true })).toHaveCount(0);
    for (const path of [
      '/bildschirme/koppeln',
      '/bildschirme/gruppen',
      '/bildschirme/flotte',
      '/bildschirme/flotte/export',
      '/verwaltung/standorte',
    ]) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(403);
    }
  });
});
