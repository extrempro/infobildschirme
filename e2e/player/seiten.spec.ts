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
        untertitel: 'Oper in drei Akten',
        leitung: [{ rolle: 'Inszenierung', namen: ['[Name]'] }],
        bild: { datei: bild, nachweis: '[Name]', alt: 'Szene auf der Bühne' },
      },
      { id: Y, titel: 'Produktion Y', untertitel: 'Ballett', leitung: [], bild: null },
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

  test('Haupt + Seite + Fuß: Bild, Termine und Fußleiste; hochkant untereinander', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(ausrichtung, []);
    m.playlists[0]!.folien = [
      seite(1, 'seite_fuss', [
        { art: 'medium', medium: 'bild', datei: m.dateien[0]!.sha256 },
        {
          art: 'baustein',
          baustein: 'termine',
          spielstaette: null,
          sparte: null,
          produktion: null,
          kartenstatus: true,
        },
        { art: 'fuss', vorstellung: true, uhr: true, adresse: false, logo: false },
      ]),
    ];
    await starten(page, z, m);
    await expect(page.getByTestId('folie-seite')).toBeVisible();
    await expect(page.getByTestId('zone-haupt').locator('img')).toBeVisible();
    const liste = page.getByTestId('baustein-termine');
    await expect(liste).toContainText('Produktion Y');
    await expect(liste).toContainText('Ausverkauft');
    await expect(page.getByTestId('fuss-uhr')).toContainText('10:00');
    await expect(page.getByTestId('fuss-vorstellung')).toContainText('Heute 18:00');
    await expect(page.getByTestId('fuss-vorstellung')).toContainText('Produktion Y');

    const haupt = await box(page, 'zone-haupt');
    const neben = await box(page, 'zone-seite');
    const fuss = await box(page, 'zone-fuss');
    if (ausrichtung === 'quer') {
      expect(neben.x).toBeGreaterThan(haupt.x + haupt.width - 2);
      expect(Math.abs(neben.y - haupt.y)).toBeLessThan(2);
    } else {
      expect(neben.y).toBeGreaterThan(haupt.y + haupt.height - 2);
      expect(Math.abs(neben.x - haupt.x)).toBeLessThan(2);
    }
    expect(fuss.y).toBeGreaterThan(neben.y + neben.height - 2);
    await expectNoSeriousA11yViolations(page);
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

  test('Ausrichtung von Text und Fußleiste; Vorstellung fehlt bei gleicher Produktion (0.86.0)', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    await starten(
      page,
      z,
      manifest(ausrichtung, [
        seite(7, 'fuss', [
          { ...text('Garderobe im Erdgeschoss'), ausrichtung: 'mitte', senkrecht: 'unten' },
          {
            art: 'fuss',
            vorstellung: true,
            uhr: true,
            adresse: false,
            logo: false,
            verteilung: 'mitte',
          },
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
    const fuss = page.getByTestId('seite-fuss');
    await expect(fuss).toHaveCSS('justify-content', 'center');
    await expect(page.getByTestId('fuss-vorstellung')).toContainText('Produktion Y');
    await expectNoSeriousA11yViolations(page);

    // the production of today's performance is on the page: the foot leaves it out
    z.manifest = manifest(ausrichtung, [
      seite(8, 'fuss', [
        { art: 'baustein', baustein: 'produktion', produktion: Y },
        { art: 'fuss', vorstellung: true, uhr: true, adresse: false, logo: false },
      ]),
    ]);
    await page.goto('/');
    await expect(page.getByTestId('fuss-uhr')).toBeVisible();
    await expect(page.getByTestId('fuss-vorstellung')).toHaveCount(0);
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
