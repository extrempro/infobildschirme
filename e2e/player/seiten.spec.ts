import type { Manifest, SeiteFolie, SpielplanTermin } from '@infobildschirme/manifest';
import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../tests/a11y.ts';
import { agent, beispiel, PLAYLIST, type AgentZustand, type Ausrichtung } from './agent.ts';

// Slides „Seite“ (spec 7.3): grids with zones, media, text and live blocks against example
// manifests. 13.01.2027 is a Wednesday; Europe/Berlin is UTC+1.
const um = (uhrzeit: string, tag = '2027-01-13') => new Date(`${tag}T${uhrzeit}:00+01:00`);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const X = id(401);
const Y = id(402);

const termin = (
  nr: string,
  produktion: string,
  beginn: string,
  e: Partial<SpielplanTermin> = {},
): SpielplanTermin => ({
  id: nr,
  produktion,
  beginn: new Date(beginn).toISOString(),
  ende: null,
  spielstaette: 'Großes Haus',
  kartenstatus: null,
  hinweis: null,
  ...e,
});

const seite = (
  n: number,
  raster: SeiteFolie['raster'],
  zonen: SeiteFolie['zonen'],
): SeiteFolie => ({
  id: id(600 + n),
  art: 'seite',
  dauer_ms: 20_000,
  raster,
  zonen,
});
const text = (titel: string) =>
  ({ art: 'text', oberzeile: 'Hinweis', titel, text: 'Bitte beachten.', hinweis: null }) as const;

function manifest(ausrichtung: Ausrichtung, folien: SeiteFolie[]): Manifest {
  const m = structuredClone(beispiel(ausrichtung).manifest);
  const bild = m.dateien[0]!.sha256;
  m.playlists = [{ id: PLAYLIST, name: 'Foyer', folien }];
  m.spielplan = {
    stand: '2027-01-13T07:00:00.000Z',
    produktionen: [
      {
        id: X,
        titel: 'Produktion X',
        untertitel: 'Stück in drei Akten',
        leitung: [{ rolle: 'Inszenierung', namen: ['[Name]'] }],
        bild: { datei: bild, nachweis: '[Name]', alt: 'Szene auf der Bühne' },
      },
      { id: Y, titel: 'Produktion Y', untertitel: 'Sparte B', leitung: [], bild: null },
    ],
    termine: [
      termin('101', X, '2027-01-13T19:30:00+01:00', { hinweis: 'Premiere' }),
      termin('102', X, '2027-01-16T19:00:00+01:00'),
      termin('103', X, '2027-01-17T16:00:00+01:00', { kartenstatus: 'Ausverkauft' }),
      termin('201', Y, '2027-01-13T18:00:00+01:00', { spielstaette: 'Studio' }),
    ],
  };
  return m;
}

async function starten(page: Page, z: AgentZustand, m: Manifest, zeit = um('10:00')) {
  z.manifest = m;
  await page.clock.install({ time: zeit });
  await page.goto('/');
}

const box = async (page: Page, testid: string) => (await page.getByTestId(testid).boundingBox())!;

test.describe('Seiten', () => {
  let ausrichtung: Ausrichtung;
  test.beforeEach(({ page: _page }, info) => {
    ausrichtung = info.project.name as Ausrichtung;
  });

  test('Haupt + Seite: Bild und Termine nebeneinander, hochkant untereinander', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(ausrichtung, []);
    m.playlists[0]!.folien = [
      seite(1, 'seite', [
        { art: 'medium', medium: 'bild', datei: m.dateien[0]!.sha256 },
        {
          art: 'baustein',
          baustein: 'termine',
          spielstaette: null,
          sparte: null,
          produktion: null,
          kartenstatus: true,
        },
      ]),
    ];
    await starten(page, z, m);
    await expect(page.getByTestId('folie-seite')).toBeVisible();
    await expect(page.getByTestId('zone-haupt').locator('img')).toBeVisible();
    const liste = page.getByTestId('baustein-termine');
    await expect(liste).toContainText('Produktion Y');
    await expect(liste).toContainText('Ausverkauft');
    // without a foot strip of the playlist the page has the whole screen
    await expect(page.getByTestId('fussleiste')).toHaveCount(0);

    const haupt = await box(page, 'zone-haupt');
    const neben = await box(page, 'zone-seite');
    if (ausrichtung === 'quer') {
      expect(neben.x).toBeGreaterThan(haupt.x + haupt.width - 2);
      expect(Math.abs(neben.y - haupt.y)).toBeLessThan(2);
    } else {
      expect(neben.y).toBeGreaterThan(haupt.y + haupt.height - 2);
      expect(Math.abs(neben.x - haupt.x)).toBeLessThan(2);
    }
    await expectNoSeriousA11yViolations(page);
  });

  test('Fußleiste der Playlist: unter allen Folien, bleibt beim Wechsel, Vorstellung nie leer (0.88.0)', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(ausrichtung, [
      // shows production Y: the foot names the next other performance
      seite(9, 'vollbild', [{ art: 'baustein', baustein: 'produktion', produktion: Y }]),
      // lists today: the foot names the next one after today
      seite(10, 'vollbild', [
        { art: 'baustein', baustein: 'heute', spielstaette: null, leer: 'hinweis' },
      ]),
    ]);
    m.playlists[0]!.fuss = { plaetze: ['logo', 'vorstellung', 'uhr'] };
    await starten(page, z, m);
    const fuss = page.getByTestId('fussleiste');
    await expect(fuss).toBeVisible();
    await expect(page.getByTestId('fussleiste-uhr')).toContainText('10:00');
    const vorstellung = page.getByTestId('fussleiste-vorstellung');
    await expect(vorstellung).toContainText('Heute 19:30');
    await expect(vorstellung).toContainText('Produktion X');
    await expect(fuss.locator('[data-platz="mitte"]')).toHaveAttribute(
      'data-inhalt',
      'vorstellung',
    );
    // the slides play above the strip, nothing overlaps
    const buehne = await box(page, 'wiedergabe');
    const leiste = await box(page, 'fussleiste');
    expect(buehne.y + buehne.height).toBeLessThanOrEqual(leiste.y + 1);
    expect(leiste.width).toBeGreaterThan(buehne.width - 2);
    await expectNoSeriousA11yViolations(page);

    // the strip stays during the change (same element), its content follows the slide
    await fuss.evaluate((el) => el.setAttribute('data-merker', '1'));
    await page.clock.runFor(21_000);
    await expect(page.getByTestId('vorlage-heute')).toBeVisible();
    await expect(vorstellung).toContainText('Sa 16.1. 19:00');
    await expect(fuss).toHaveAttribute('data-merker', '1');
  });

  test('Fußleiste mit Texten: Symbol, Wechsel nach der Uhr, Stufen, Lauftext (0.89.0)', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(ausrichtung, [seite(11, 'vollbild', [text('Garderobe')])]);
    m.playlists[0]!.fuss = {
      plaetze: ['logo', 'text', 'uhr'],
      texte: [
        { text: 'Garderobe oben', symbol: 'garderobe', wichtig: false, bis: null },
        {
          text: 'Kantine heute bis 14 Uhr geöffnet, danach Automaten',
          symbol: null,
          wichtig: false,
          bis: null,
        },
      ],
      takt_s: 10,
    };
    await starten(page, z, m);
    const leiste = page.getByTestId('fussleiste');
    const t = page.getByTestId('fussleiste-text');
    await expect(t).toContainText('Garderobe oben');
    await expect(t).toHaveAttribute('data-stufe', '1');
    await expect(leiste.getByTestId('fussleiste-symbol')).toHaveAttribute(
      'aria-label',
      'Garderobe',
    );
    await expect(page.getByTestId('fussleiste-zaehler')).toHaveText('1/2');
    await expectNoSeriousA11yViolations(page);

    // after 10 s the next text – too long for the place: with no running text the brake „…“
    await page.clock.runFor(10_000);
    await expect(t).toContainText('Kantine heute');
    await expect(page.getByTestId('fussleiste-zaehler')).toHaveText('2/2');
    // landscape: fits; portrait: too long for a place, with no running text the brake „…“
    await expect(t).toHaveAttribute('data-modus', ausrichtung === 'quer' ? 'passt' : 'knapp');

    // the strip allows running texts: it runs
    z.manifest = structuredClone(m);
    z.manifest.playlists[0]!.fuss = { ...m.playlists[0]!.fuss!, lauftext: true };
    await page.goto('/');
    await expect(page.getByTestId('fussleiste-text')).toContainText('Kantine heute');
    if (ausrichtung === 'hoch') {
      await expect(page.getByTestId('fussleiste-text')).toHaveAttribute('data-modus', 'lauf');
    }
  });

  test('Wichtig: Band über der ganzen Leiste in der Farbe aus der Darstellung (0.89.0)', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(ausrichtung, [seite(12, 'vollbild', [text('Garderobe')])]);
    m.darstellung = {
      farben: ['#2f5bd3'],
      kopf: [],
      fuss: null,
      schriften: { titel: null, text: null },
      ...m.darstellung,
      wichtig: '#7a2e0e',
    };
    m.playlists[0]!.fuss = {
      plaetze: ['logo', 'vorstellung', 'uhr'],
      texte: [
        { text: 'Garderobe oben', symbol: null, wichtig: false, bis: null },
        {
          text: 'Einlass heute über den Seiteneingang',
          symbol: 'einlass',
          wichtig: true,
          bis: '2027-01-13',
        },
      ],
      takt_s: 10,
    };
    await starten(page, z, m);
    const leiste = page.getByTestId('fussleiste');
    await expect(leiste).toHaveAttribute('data-wichtig', 'true');
    await expect(leiste).toHaveCSS('background-color', 'rgb(122, 46, 14)');
    await expect(page.getByTestId('fussleiste-text')).toContainText('Einlass heute');
    await expect(page.getByTestId('fussleiste-uhr')).toBeVisible();
    // no change while it is important, no counter
    await expect(page.getByTestId('fussleiste-zaehler')).toHaveCount(0);
    await page.clock.runFor(20_000);
    await expect(page.getByTestId('fussleiste-text')).toContainText('Einlass heute');
    await expectNoSeriousA11yViolations(page);

    // the next day it is over: the places come back
    await page.clock.setSystemTime(um('10:00', '2027-01-14'));
    await page.clock.runFor(2_000);
    await expect(leiste).toHaveAttribute('data-wichtig', 'false');
    await expect(page.getByTestId('fussleiste-vorstellung')).toBeVisible();
  });

  test('Halb / halb: Produktion und nächste Premiere mit Tagen', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(
      page,
      z,
      manifest(ausrichtung, [
        seite(2, 'halb', [
          { art: 'baustein', baustein: 'produktion', produktion: X },
          {
            art: 'baustein',
            baustein: 'premiere',
            produktion: X,
            beginn: new Date('2027-01-13T19:30:00+01:00').toISOString(),
          },
        ]),
      ]),
      um('10:00', '2027-01-10'),
    );
    const p = page.getByTestId('baustein-produktion');
    await expect(p).toContainText('Produktion X');
    await expect(p).toContainText('Großes Haus');
    const pr = page.getByTestId('baustein-premiere');
    await expect(pr).toContainText('Nächste Premiere');
    await expect(page.getByTestId('premiere-tage')).toHaveText(/3\s*Tage bis zur Premiere/);
    await expectNoSeriousA11yViolations(page);
  });

  test('Woche mit spielfreien Tagen neben Text', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(
      page,
      z,
      manifest(ausrichtung, [
        seite(3, 'seite', [
          text('Garderobe im Erdgeschoss'),
          { art: 'baustein', baustein: 'woche', woche: 'diese' },
        ]),
      ]),
    );
    await expect(page.getByTestId('zone-text')).toContainText('Garderobe im Erdgeschoss');
    const w = page.getByTestId('baustein-woche');
    await expect(w).toContainText('Mi 13.1.');
    await expect(w).toContainText('So 17.1.');
    await expect(w).toContainText('spielfrei');
    await expectNoSeriousA11yViolations(page);
  });

  test('Woche: schmal mit dem Tag als Kopfzeile, breit als Tabelle; der Status bleibt im Rahmen', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(ausrichtung, [
      seite(8, 'seite', [
        { art: 'medium', medium: 'bild', datei: beispiel(ausrichtung).manifest.dateien[0]!.sha256 },
        { art: 'baustein', baustein: 'woche', woche: 'diese' },
      ]),
    ]);
    m.spielplan!.produktionen[0]!.titel = 'Führung durch das Haus am Vormittag';
    m.spielplan!.termine[0] = {
      ...m.spielplan!.termine[0]!,
      hinweis: null,
      kartenstatus: 'Ausverkauft',
    };
    await starten(page, z, m);
    const w = page.getByTestId('baustein-woche');
    const notiz = w.getByText('Ausverkauft').first();
    await expect(notiz).toBeVisible();
    const rahmen = (await w.boundingBox())!;
    const n = (await notiz.boundingBox())!;
    expect(n.x + n.width).toBeLessThanOrEqual(rahmen.x + rahmen.width + 0.5);

    // landscape: the side column is narrow – the day is a heading above the time, the
    // note a line of its own under the title; portrait: the zone is wide – a table row
    const zeile = w.locator('li').first();
    const tag = (await zeile.locator('.tag').boundingBox())!;
    const zeit = (await zeile.locator('.zeit').boundingBox())!;
    const titel = (await zeile.locator('.name').boundingBox())!;
    if (ausrichtung === 'quer') {
      expect(tag.y + tag.height).toBeLessThanOrEqual(zeit.y + 0.5);
      expect(n.x).toBeLessThan(titel.x + 2);
      await expect(zeile.locator('.punkt')).toBeHidden();
    } else {
      expect(tag.x + tag.width).toBeLessThanOrEqual(zeit.x + 0.5);
      expect(Math.abs(tag.y - zeit.y)).toBeLessThan(4);
    }
    await expectNoSeriousA11yViolations(page);
  });

  test('Logo in der Fußleiste: 80 % der Höhe, Seitenverhältnis bleibt', async ({ page }) => {
    for (const breit of [false, true]) {
      const z = await agent(page, ausrichtung);
      z.status.logo = true;
      z.status.logoBreit = breit;
      const m = manifest(ausrichtung, [
        seite(11, 'vollbild', [{ art: 'baustein', baustein: 'produktion', produktion: X }]),
      ]);
      m.playlists[0]!.fuss = { plaetze: ['logo', 'leer', 'uhr'] };
      await starten(page, z, m);
      const fuss = page.getByTestId('fussleiste');
      const img = fuss.locator('img');
      await expect(img).toBeVisible();
      const leiste = (await fuss.boundingBox())!;
      const l = (await img.boundingBox())!;
      const [nb, nh] = await img.evaluate((e: HTMLImageElement) => [
        e.naturalWidth,
        e.naturalHeight,
      ]);
      // tall enough: well over half of the strip
      expect(l.height).toBeGreaterThan(leiste.height * 0.6);
      if (!breit) {
        // a round logo keeps its proportions (before: squeezed to 60 % of its width)
        expect(Math.abs(l.width / l.height - nb! / nh!)).toBeLessThan(0.02);
      } else {
        // a wide word mark uses the place instead of a third of its height
        expect(l.width).toBeGreaterThan(leiste.width * 0.25);
      }
      expect(l.x + l.width).toBeLessThanOrEqual(leiste.x + leiste.width / 2);
    }
  });

  test('Ausrichtung von Text (0.86.0)', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(
      page,
      z,
      manifest(ausrichtung, [
        seite(7, 'vollbild', [
          { ...text('Garderobe im Erdgeschoss'), ausrichtung: 'mitte', senkrecht: 'unten' },
        ]),
      ]),
    );
    const t = page.getByTestId('zone-text');
    await expect(t).toHaveAttribute('data-ausrichtung', 'mitte');
    await expect(t).toHaveCSS('text-align', 'center');
    // the title sits at the bottom of the zone
    const zone = await box(page, 'zone-haupt');
    const titel = await t.getByRole('heading').boundingBox();
    expect(titel!.y + titel!.height).toBeGreaterThan(zone.y + zone.height * 0.6);
    await expectNoSeriousA11yViolations(page);
  });

  test('Heute im Vollbild wie bisher; „überspringen“ lässt die leere Seite aus', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    const heute = (leer: 'hinweis' | 'ueberspringen') =>
      ({ art: 'baustein', baustein: 'heute', spielstaette: null, leer }) as const;
    await starten(page, z, manifest(ausrichtung, [seite(4, 'vollbild', [heute('hinweis')])]));
    await expect(page.getByTestId('vorlage-heute')).toContainText('Produktion Y');
    await expect(page.getByTestId('vorlage-heute')).toContainText('Produktion X');

    // in the evening nothing is left: the skipping page gives way to the text page
    await page.clock.setSystemTime(um('20:00'));
    z.manifest = manifest(ausrichtung, [
      seite(5, 'vollbild', [heute('ueberspringen')]),
      seite(6, 'vollbild', [text('Danke für Ihren Besuch')]),
    ]);
    await page.goto('/');
    await expect(page.getByTestId('zone-text')).toContainText('Danke für Ihren Besuch');
    await expect(page.getByTestId('vorlage-heute')).toHaveCount(0);
  });
});
