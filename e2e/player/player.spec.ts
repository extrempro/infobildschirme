import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../tests/a11y.ts';
import { FOLIE, PLAYLIST, agent, type Ausrichtung } from './agent.ts';

// 13.01.2027 is a Wednesday; local time Europe/Berlin (UTC+1).
const um = (uhrzeit: string, tag = '2027-01-13') => new Date(`${tag}T${uhrzeit}:00+01:00`);

async function starten(page: Page, zeit: Date) {
  await page.clock.install({ time: zeit });
  await page.goto('/');
}

/** The slide on top (the previous one stays below it during the soft change). */
const oben = (page: Page) => page.getByTestId('wiedergabe').locator('.folie').last();

test.describe('Player-Oberfläche', () => {
  let ausrichtung: Ausrichtung;
  test.beforeEach(({ page: _page }, info) => {
    ausrichtung = info.project.name as Ausrichtung;
  });

  test('wechselt die Folien in der Reihenfolge der Playlist und beginnt von vorn', async ({
    page,
  }) => {
    await agent(page, ausrichtung);
    await starten(page, um('10:00'));
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);
    await expect(oben(page).locator('img')).toHaveJSProperty('complete', true);

    // Image A stays 10 seconds.
    await page.clock.runFor(9_000);
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);
    await page.clock.runFor(1_100);
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.b);
    // After the soft change only the new slide is left.
    await page.clock.runFor(500);
    await expect(page.getByTestId('wiedergabe').locator('.folie')).toHaveCount(1);

    await page.clock.runFor(5_000);
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.c);
    if (ausrichtung === 'quer') {
      // The video plays without sound; when it ends, the playlist starts over.
      const video = oben(page).locator('video');
      await expect(video).toHaveJSProperty('muted', true);
      await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a, { timeout: 15_000 });
    } else {
      await page.clock.runFor(8_100);
      await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);
    }
  });

  test('versetzte Gruppe: nach der Uhr, jeder Bildschirm eine Folie weiter', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    const folien = z.manifest!.playlists[0]!.folien;
    const ids = folien.map((f) => f.id);
    const dauern = folien.map((f) => f.dauer_ms);
    const zeit = um('10:00');
    // Position in the cycle aligned to the clock (same rule as the player)
    const summe = dauern.reduce((a, b) => a + b, 0);
    let t = zeit.getTime() % summe;
    let k = 0;
    while (t >= dauern[k]!) t -= dauern[k++]!;
    z.manifest!.bildschirm.versatz = 1;
    await starten(page, zeit);
    await expect(oben(page)).toHaveAttribute('data-folie', ids[(k + 1) % ids.length]!);
    // changes together with the others when the slot ends, not after its own duration
    await page.clock.runFor(dauern[k]! - t + 200);
    await expect(oben(page)).toHaveAttribute('data-folie', ids[(k + 2) % ids.length]!);
  });

  test('Kopplung nötig: spielt weiter und zeigt den Code klein im Sicherheitsrand', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    z.status.zustand = 'neu_koppeln';
    z.status.code = 'AB3K7M';
    await starten(page, um('10:00'));
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);
    const hinweis = page.getByTestId('neu-koppeln');
    await expect(hinweis).toHaveText(/Kopplung nötig · Code AB3\s?K7M/);
    const box = (await hinweis.boundingBox())!;
    const v = page.viewportSize()!;
    expect(box.x).toBeGreaterThanOrEqual(v.width * 0.05 - 1);
    expect(box.y + box.height).toBeLessThanOrEqual(v.height * 0.95 + 1);
    await expect(page.getByTestId('koppeln')).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);
  });

  test('zeigt beim Start den Startbildschirm, bis der Agent geantwortet hat', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    let antworten: () => void = () => undefined;
    const antwort = new Promise<void>((r) => (antworten = r));
    await page.route('**/api/status', async (route) => {
      await antwort;
      return route.fulfill({ json: z.status });
    });
    await starten(page, um('10:00'));
    await expect(page.getByTestId('start')).toBeVisible();
    await expect(page.getByTestId('start')).toContainText('Anzeige startet');
    // White like the boot splash, not dark.
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(
      'rgb(255, 255, 255)',
    );
    antworten();
    await expect(page.getByTestId('start')).toHaveCount(0);
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);
  });

  test('nimmt den Startbildschirm auch weg, wenn der Agent nicht antwortet', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    z.erreichbar = false;
    await starten(page, um('10:00'));
    await expect(page.getByTestId('start')).toHaveCount(0);
    await expect(page.getByTestId('rueckfall')).toBeVisible();
  });

  test('zeigt außerhalb der Einträge den Rückfall und in der Abschaltzeit nichts', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    // 22:59:50 – after the entry (until 22:00), before the shutdown (from 23:00)
    await starten(page, new Date('2027-01-13T22:59:50+01:00'));
    await expect(page.getByTestId('rueckfall')).toBeVisible();
    await expect(page.getByTestId('rueckfall')).toContainText('22:59');
    await expect.poll(() => z.lebenszeichen.at(-1)).toBe('rueckfall');

    await page.clock.runFor(11_000);
    await expect(page.getByTestId('aus')).toBeVisible();
    await expect(page.getByTestId('rueckfall')).toHaveCount(0);
    await expect(page.locator('img, video')).toHaveCount(0);
    // The agent learns it at once and switches the display off.
    await expect.poll(() => z.lebenszeichen.at(-1)).toBe('aus');
  });

  test('schaltet morgens wieder ein und startet die Playlist zur Uhrzeit', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, new Date('2027-01-14T05:59:55+01:00'));
    await expect(page.getByTestId('aus')).toBeVisible();
    await page.clock.runFor(6_000);
    await expect(page.getByTestId('rueckfall')).toBeVisible();
    await expect.poll(() => z.lebenszeichen.at(-1)).toBe('rueckfall');

    await page.clock.setSystemTime(new Date('2027-01-14T06:59:58+01:00'));
    await page.clock.runFor(3_000);
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);
    await expect.poll(() => z.lebenszeichen.at(-1)).toBe('playlist');
    // With the life sign the UI reports playlist and slide (diagnosis in the admin UI).
    await expect
      .poll(() => z.letzteMeldung)
      .toMatchObject({ zustand: 'playlist', folie: 1, playlist: expect.any(String) });
  });

  test('Rückfall mit Logo, Uhr und Datum, wenn es kein Manifest gibt', async ({ page }) => {
    const z = await agent(page, ausrichtung, false);
    await starten(page, um('14:05'));
    const rueckfall = page.getByTestId('rueckfall');
    await expect(rueckfall).toContainText('14:05');
    await expect(rueckfall).toContainText('Mittwoch, 13. Januar 2027');
    await expect(page.getByTestId('logo-platzhalter')).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    // The clock runs.
    await page.clock.runFor(60_000);
    await expect(rueckfall).toContainText('14:06');

    // A logo file on the device replaces the placeholder.
    z.status.logo = true;
    await page.clock.runFor(2_500);
    await expect(page.getByTestId('logo-eigenes')).toBeVisible();
  });

  test('Rückfall statt schwarzem Bild, wenn keine Datei der Playlist abspielbar ist', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    z.medien = false;
    await starten(page, um('10:00'));
    await expect(page.getByTestId('rueckfall')).toBeVisible();
    await expect.poll(() => z.lebenszeichen.at(-1)).toBe('rueckfall');
    // After a minute it tries again; the files are back.
    z.medien = true;
    await page.clock.runFor(61_000);
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);
  });

  test('überspringt eine einzelne defekte Datei', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await page.route(
      `**/medien/${(z.manifest as { playlists: { folien: { datei: string }[] }[] }).playlists[0]!.folien[1]!.datei}`,
      (r) => r.fulfill({ status: 404 }),
    );
    await starten(page, um('10:00'));
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);
    await page.clock.runFor(10_100);
    // B is broken: C follows directly.
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.c);
  });

  test('Netz weg: spielt den letzten Stand weiter', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, um('10:00'));
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);

    // Without network the agent gets no new manifest; even when the agent itself stops
    // answering, the UI keeps what it has.
    z.erreichbar = false;
    const vorher = z.statusAbfragen;
    await page.clock.runFor(10_100);
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.b);
    expect(z.statusAbfragen).toBeGreaterThan(vorher); // it keeps asking
    await page.clock.runFor(5_000);
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.c);
    await expect(page.getByTestId('rueckfall')).toHaveCount(0);

    // Back again with a new manifest: only image B is left.
    const m = structuredClone(z.manifest) as { playlists: { folien: unknown[] }[] };
    m.playlists[0]!.folien = [m.playlists[0]!.folien[1]];
    z.manifest = m;
    z.status.manifest_version = 'v2';
    z.erreichbar = true;
    await page.clock.runFor(2_500);
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.b);
    await expect(page.getByTestId('wiedergabe').locator('.folie')).toHaveCount(1);
  });

  test('behält den letzten Stand, wenn ein neues Manifest ungültig ist', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, um('10:00'));
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);
    z.manifest = { schema: 99, unsinn: true };
    z.status.manifest_version = 'kaputt';
    await page.clock.runFor(4_500);
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);
  });

  test('zeigt beim Koppeln den Code für die Verwaltung', async ({ page }) => {
    const z = await agent(page, ausrichtung, false);
    z.status.zustand = 'koppeln';
    await starten(page, um('10:00'));
    await expect(
      page.getByRole('heading', { name: 'Verbindung zum Server wird aufgebaut …' }),
    ).toBeVisible();
    z.status.code = 'AB3K7M';
    await page.clock.runFor(2_500);
    await expect(page.getByTestId('code')).toHaveText('AB3 K7M');
    await expect(
      page.getByText('In der Verwaltung unter „Bildschirme → Koppeln“ eingeben.'),
    ).toBeVisible();
    await expect.poll(() => z.lebenszeichen.at(-1)).toBe('koppeln');
    await expectNoSeriousA11yViolations(page);

    // Paired: the fallback until the first manifest arrives.
    z.status.zustand = 'bereit';
    z.status.code = undefined;
    await page.clock.runFor(2_500);
    await expect(page.getByTestId('rueckfall')).toBeVisible();
  });

  test('Identifizieren zeigt Kürzel und Namen groß und endet von selbst', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, um('10:00'));
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);
    z.status.identifizieren_bis = new Date(um('10:00').getTime() + 30_000).toISOString();
    await page.clock.runFor(2_500);
    const hinweis = page.getByTestId('identifizieren');
    await expect(hinweis).toContainText('S-03');
    await expect(hinweis).toContainText('Foyer links');
    await expectNoSeriousA11yViolations(page);
    await page.clock.runFor(30_000);
    await expect(hinweis).toHaveCount(0);
  });

  test('Notfall überdeckt alles, auch die Abschaltzeit, und endet mit dem Manifest', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, um('23:30'));
    await expect(page.getByTestId('aus')).toBeVisible();
    const ohne = z.manifest!;
    z.manifest = {
      ...ohne,
      notfall: {
        id: '00000000-0000-4000-8000-0000000000f1',
        text: 'Bitte verlassen Sie das Gebäude über die gekennzeichneten Ausgänge.',
        seit: um('23:30').toISOString(),
      },
    };
    z.status.manifest_version = 'v2';
    await page.clock.runFor(2_500);
    const notfall = page.getByTestId('notfall');
    await expect(notfall).toHaveText(
      'Bitte verlassen Sie das Gebäude über die gekennzeichneten Ausgänge.',
    );
    await expect.poll(() => z.lebenszeichen.at(-1)).toBe('notfall');
    await expectNoSeriousA11yViolations(page);
    z.manifest = ohne;
    z.status.manifest_version = 'v3';
    await page.clock.runFor(2_500);
    await expect(notfall).toHaveCount(0);
    await expect(page.getByTestId('aus')).toBeVisible();
  });

  test('Sonder-Eintrag läuft auch in der Abschaltzeit, Vorstellung verlängert sie', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    const m = z.manifest!;
    z.manifest = {
      ...m,
      abschaltzeit: { ...m.abschaltzeit!, verlaengern: true },
      zeitplan: [
        ...m.zeitplan,
        {
          id: '00000000-0000-4000-8000-0000000000e1',
          art: 'sonder',
          playlist_id: PLAYLIST,
          datum: '2027-01-14',
          von: '05:00',
          bis: '05:30',
        },
      ],
      // Performance 22:00–00:30 (local), admission 60 minutes: on until 01:00.
      vorstellungen: [
        { beginn: um('22:00').toISOString(), ende: um('00:30', '2027-01-14').toISOString() },
      ],
      einlass_minuten: 60,
    };
    await starten(page, um('00:59', '2027-01-14'));
    await expect(page.getByTestId('rueckfall')).toBeVisible();
    await page.clock.runFor(70_000);
    await expect(page.getByTestId('aus')).toBeVisible();
    await page.clock.setSystemTime(um('04:59', '2027-01-14'));
    await page.clock.runFor(61_000);
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);
    await expect.poll(() => z.lebenszeichen.at(-1)).toBe('playlist');
  });

  test('Eintrag aus dem Spielplan läuft ab Einlass bis zum Ende der Vorstellung', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    const m = z.manifest!;
    z.manifest = {
      ...m,
      zeitplan: [
        {
          id: '00000000-0000-4000-8000-0000000000e2',
          art: 'standard',
          modus: 'spielplan',
          playlist_id: PLAYLIST,
          tage: [1, 2, 3, 4, 5, 6, 7],
          gueltig_ab: null,
          gueltig_bis: null,
        },
      ],
      vorstellungen: [{ beginn: um('19:30').toISOString(), ende: um('22:30').toISOString() }],
      einlass_minuten: 45,
    };
    await starten(page, um('18:44'));
    await expect(page.getByTestId('rueckfall')).toBeVisible();
    await page.clock.runFor(61_000);
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);
    await page.clock.setSystemTime(um('22:29'));
    await page.clock.runFor(61_000);
    await expect(page.getByTestId('rueckfall')).toBeVisible();
  });

  test('Ausnahme: aus oder nur Rückfall an ganzen Tagen, eine der Gruppe geht vor', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    const m = z.manifest!;
    const ausnahme = (id: string, wirkung: 'aus' | 'rueckfall' | 'wochenplan', gruppe = false) => ({
      id: `00000000-0000-4000-8000-0000000000${id}`,
      von: '2027-01-13',
      bis: '2027-01-13',
      wirkung,
      gruppe,
    });
    z.manifest = { ...m, ausnahmen: [ausnahme('a1', 'aus')] };
    await starten(page, um('10:00'));
    await expect(page.getByTestId('aus')).toBeVisible();
    await expect.poll(() => z.lebenszeichen.at(-1)).toBe('aus');

    z.manifest = { ...m, ausnahmen: [ausnahme('a2', 'rueckfall')] };
    z.status.manifest_version = 'v2';
    await page.clock.runFor(2_500);
    await expect(page.getByTestId('rueckfall')).toBeVisible();

    // For the group „Wochenplan gilt“: the playlist plays despite the closure of the area.
    z.manifest = { ...m, ausnahmen: [ausnahme('a1', 'aus'), ausnahme('a3', 'wochenplan', true)] };
    z.status.manifest_version = 'v3';
    await page.clock.runFor(2_500);
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);

    // The next day the weekly plan applies again.
    z.manifest = { ...m, ausnahmen: [ausnahme('a1', 'aus')] };
    z.status.manifest_version = 'v4';
    await page.clock.runFor(2_500);
    await expect(page.getByTestId('aus')).toBeVisible();
    await page.clock.setSystemTime(um('10:00', '2027-01-14'));
    await page.clock.runFor(61_000);
    await expect(page.getByTestId('wiedergabe')).toBeVisible();
    await expect.poll(() => z.lebenszeichen.at(-1)).toBe('playlist');
  });

  test('Testbild zeigt Kürzel und Pixel und endet von selbst', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, um('10:00'));
    z.status.testbild_bis = new Date(um('10:00').getTime() + 60_000).toISOString();
    await page.clock.runFor(2_500);
    const bild = page.getByTestId('testbild');
    await expect(bild).toContainText('Testbild · S-03 · Foyer links');
    await expect(bild).toContainText(/\d+ × \d+ Pixel/);
    await expectNoSeriousA11yViolations(page);
    await page.clock.runFor(60_000);
    await expect(bild).toHaveCount(0);
  });

  test('Nach einem Update erscheint die helle Prüfseite auch in der Abschaltzeit', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, um('23:30'));
    z.status.pruefseite_bis = new Date(um('23:30').getTime() + 30_000).toISOString();
    await page.clock.runFor(2_500);
    const seite = page.getByTestId('pruefseite');
    await expect(seite).toContainText('Update wird geprüft');
    const farbe = await seite.evaluate((e) => getComputedStyle(e).backgroundColor);
    expect(Math.min(...(farbe.match(/\d+/g) ?? ['0']).slice(0, 3).map(Number))).toBeGreaterThan(
      200,
    );
    await expectNoSeriousA11yViolations(page);
    await page.clock.runFor(30_000);
    await expect(seite).toHaveCount(0);
  });

  test('Strg+Alt+I zeigt die Prüfkette und schließt sie wieder', async ({ page }) => {
    const z = await agent(page, ausrichtung, false);
    z.status.zustand = 'koppeln';
    await starten(page, um('10:00'));
    const info = page.getByTestId('info');
    await expect(info).toHaveCount(0);
    await page.keyboard.press('Control+Alt+KeyI');
    await expect(info).toContainText('player-1f3e');
    await expect(page.getByTestId('info-uhr')).toHaveText('13.01.2027 10:00 · synchronisiert');
    await expect(page.getByTestId('info-geraet')).toHaveText(
      'Gerät Hersteller A Mini-PC X · Display steuerbar per RS232',
    );
    // Opening runs the active tests once.
    await expect.poll(() => z.pruefungen).toBe(1);
    await expect(page.getByTestId('schritt-netz')).toHaveAttribute('data-zustand', 'ok');
    const anmeldung = page.getByTestId('schritt-vpnanmeldung');
    await expect(anmeldung).toHaveAttribute('data-zustand', 'fehler');
    await expect(anmeldung).toContainText('Anmeldedaten ungültig oder abgelaufen (4 Versuche)');
    await expect(page.getByTestId('tun-vpnanmeldung')).toHaveText(
      'Was tun: Anmeldedaten und Server-Adresse im Anmeldeskript prüfen, Image neu bauen',
    );
    // State in words for screen readers, not only the symbol.
    await expect(anmeldung).toContainText('Fehler:');
    await expect(page.getByTestId('schritt-gateway')).toContainText('nicht geprüft');
    await expect(page.getByTestId('info-verlauf')).toContainText(
      '09:58 Prüfung: VPN-Anmeldung: fehlgeschlagen',
    );
    await expect(info).toContainText('geprüft 10:00');
    // no rotation: not mentioned
    await expect(info).not.toContainText('Drehung');
    await expectNoSeriousA11yViolations(page);

    // T tests again; afterwards the chain shows the new state.
    z.diagnose = {
      ...z.diagnose,
      drehung: 270,
      pruefung: {
        schritte: [
          { id: 'netz', name: 'Netzwerk', zustand: 'ok', text: 'enp2s0 verbunden (Kabel)' },
          { id: 'verwaltung', name: 'Verwaltung', zustand: 'ok', text: 'erreichbar (HTTP 200)' },
          { id: 'kopplung', name: 'Kopplung', zustand: 'ok', text: 'gekoppelt' },
          { id: 'gateway', name: 'Gateway', zustand: 'ok', text: 'verbunden' },
        ],
      },
    };
    await page.keyboard.press('t');
    await expect.poll(() => z.pruefungen).toBe(2);
    await expect(page.getByTestId('schritt-gateway')).toHaveAttribute('data-zustand', 'ok');
    await expect(page.getByTestId('schritt-vpnanmeldung')).toHaveCount(0);
    await expect(info).toContainText('Drehung 270°');

    // While open, the chain is tested again every 30 s.
    await page.clock.runFor(31_000);
    await expect.poll(() => z.pruefungen).toBe(3);

    await page.keyboard.press('Control+Alt+KeyI');
    await expect(info).toHaveCount(0);
    await page.keyboard.press('Control+Alt+KeyI');
    await expect(info).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(info).toHaveCount(0);

    // Closes by itself after a minute without keys.
    await page.keyboard.press('Control+Alt+KeyI');
    await expect(info).toBeVisible();
    await page.clock.runFor(61_000);
    await expect(info).toHaveCount(0);
  });

  test('Geräte-Info sagt es, wenn der Agent nicht antwortet', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, um('10:00'));
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);
    z.erreichbar = false;
    await page.keyboard.press('Control+Alt+KeyI');
    await expect(page.getByRole('alert')).toHaveText('Der Agent antwortet nicht.');
    // The playback below goes on.
    await expect(oben(page)).toBeVisible();
  });

  test('Befehl „Seite neu laden“ lädt die Oberfläche neu', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, um('10:00'));
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);
    const geladen = page.waitForEvent('load');
    z.status.neu_laden = 1;
    await page.clock.runFor(2_500);
    await geladen;
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);
  });

  test('lädt nach einem Agent-Update die neue Oberfläche und meldet ihre Version', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    const vorher = z.status.agent;
    await starten(page, um('10:00'));
    await expect.poll(() => z.letzteMeldung).toMatchObject({ agent: vorher });
    const geladen = page.waitForEvent('load');
    z.status.agent = 'infobildschirme-agent/99.0.0';
    await page.clock.runFor(2_500);
    await geladen;
    await expect
      .poll(() => z.letzteMeldung)
      .toMatchObject({ agent: 'infobildschirme-agent/99.0.0' });
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);
  });

  test('hält den Sicherheitsrand ein und scrollt nicht', async ({ page }) => {
    await agent(page, ausrichtung, false);
    await starten(page, um('10:00'));
    const viewport = page.viewportSize()!;
    const uhr = await page.getByTestId('rueckfall').locator('.uhr').boundingBox();
    expect(uhr!.x).toBeGreaterThanOrEqual(viewport.width * 0.05 - 1);
    expect(uhr!.x + uhr!.width).toBeLessThanOrEqual(viewport.width * 0.95 + 1);
    const scroll = await page.evaluate(() => [
      document.documentElement.scrollWidth > innerWidth,
      document.documentElement.scrollHeight > innerHeight,
    ]);
    expect(scroll).toEqual([false, false]);
  });
});
