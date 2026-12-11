import type { Layout, Manifest } from '@infobildschirme/manifest';
import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../tests/a11y.ts';
import { agent, type AgentZustand, type Ausrichtung } from './agent.ts';

// Layouts and zones (spec 7.3) against example manifests. 13.01.2027 is a Wednesday;
// Europe/Berlin is UTC+1.
const um = (uhrzeit: string, tag = '2027-01-13') => new Date(`${tag}T${uhrzeit}:00+01:00`);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function mitZonen(z: AgentZustand, layout: Layout): Manifest {
  const m = structuredClone(z.manifest as Manifest);
  m.layout = layout;
  const termin = (n: number, tag: string, zeit: string, produktion: string) => ({
    id: `z${n}`,
    produktion,
    beginn: um(zeit, tag).toISOString(),
    ende: null,
    spielstaette: 'Spielstätte A',
    kartenstatus: null,
    hinweis: null,
  });
  m.spielplan = {
    stand: '2027-01-13T07:00:00.000Z',
    produktionen: [
      { id: id(401), titel: 'Produktion X', untertitel: null, leitung: [], bild: null },
      { id: id(402), titel: 'Produktion Y', untertitel: null, leitung: [], bild: null },
    ],
    termine: [
      termin(1, '2027-01-13', '19:30', id(401)),
      termin(2, '2027-01-14', '18:00', id(402)),
      termin(3, '2027-01-16', '19:00', id(401)),
    ],
  };
  m.darstellung = {
    farben: ['#8a3b12'],
    kopf: [],
    fuss: 'www.example.com',
    qr: true,
    schriften: { titel: null, text: null },
  };
  return m;
}

async function starten(page: Page, z: AgentZustand, m: Manifest, zeit = um('10:00')) {
  z.manifest = m;
  await page.clock.install({ time: zeit });
  await page.goto('/');
}

/** Box of an element, which must lie inside the viewport. */
async function imBild(page: Page, testid: string) {
  const b = (await page.getByTestId(testid).boundingBox())!;
  const v = page.viewportSize()!;
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(v.width + 0.5);
  expect(b.y + b.height).toBeLessThanOrEqual(v.height + 0.5);
  return b;
}

test.describe('Layouts und Zonen', () => {
  let ausrichtung: Ausrichtung;
  test.beforeEach(({ page: _page }, info) => {
    ausrichtung = info.project.name as Ausrichtung;
  });

  test('Haupt + Seitenleiste + Fußleiste: Playlist, Heute im Spielplan, Uhr, Vorstellung, Adresse', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    const m = mitZonen(z, {
      art: 'seitenleiste',
      zonen: [
        { id: 'haupt' },
        { id: 'seite', inhalt: 'heute' },
        { id: 'fuss', uhr: true, vorstellung: true, web: true, logo: true },
      ],
    });
    await starten(page, z, m, um('19:00'));
    await expect(page.getByTestId('zonen')).toHaveAttribute('data-layout', 'seitenleiste');
    // the playlist plays in the main zone
    const haupt = await imBild(page, 'zone-haupt');
    const buehne = (await page.getByTestId('wiedergabe').boundingBox())!;
    expect(buehne.width).toBeLessThanOrEqual(haupt.width + 0.5);
    expect(buehne.height).toBeLessThanOrEqual(haupt.height + 0.5);
    // side: today's performances
    const seite = page.getByTestId('zone-seite');
    await expect(seite.getByRole('heading', { name: 'Heute im Spielplan' })).toBeVisible();
    await expect(seite).toContainText('19:30');
    await expect(seite).toContainText('Produktion X');
    await imBild(page, 'zone-seite');
    // foot: clock, next performance, address with QR code
    const fuss = page.getByTestId('zone-fuss');
    await expect(fuss.getByTestId('fuss-uhr')).toContainText('19:00');
    await expect(fuss.getByTestId('fuss-vorstellung')).toContainText('Heute 19:30');
    await expect(fuss.getByTestId('fuss-vorstellung')).toContainText('Produktion X');
    await expect(fuss.getByTestId('fuss')).toHaveText('www.example.com');
    await expect(fuss.getByTestId('qr')).toBeVisible();
    const f = await imBild(page, 'zone-fuss');
    const qr = (await fuss.getByTestId('qr').boundingBox())!;
    expect(qr.height).toBeLessThanOrEqual(f.height);
    // side and foot do not overlap the main zone
    expect(haupt.y + haupt.height).toBeLessThanOrEqual(f.y + 1);
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: `test-results/zonen-seitenleiste-${ausrichtung}.png` });
    // after the performance has started it disappears from foot and side
    await page.clock.runFor(31 * 60_000);
    await expect(fuss.getByTestId('fuss-vorstellung')).toHaveCount(0);
    await expect(seite).toContainText('Heute keine weiteren Vorstellungen.');
  });

  test('Medien + Infos: Woche in der Seitenleiste; Vollbild + Fußleiste nur mit Uhr', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    await starten(
      page,
      z,
      mitZonen(z, {
        art: 'geteilt',
        zonen: [
          { id: 'haupt' },
          { id: 'seite', inhalt: 'woche' },
          { id: 'fuss', uhr: true, vorstellung: false, web: false, logo: false },
        ],
      }),
    );
    const seite = page.getByTestId('zone-seite');
    await expect(seite.getByRole('heading', { name: 'Die nächsten Tage' })).toBeVisible();
    await expect(seite.getByRole('heading', { name: 'Heute' })).toBeVisible();
    await expect(seite.getByRole('heading', { name: 'Morgen' })).toBeVisible();
    await expect(seite).toContainText('Sa 16.1.');
    // the halves are about equal
    const haupt = (await page.getByTestId('zone-haupt').boundingBox())!;
    const s = (await seite.boundingBox())!;
    if (ausrichtung === 'quer') expect(Math.abs(haupt.width - s.width)).toBeLessThan(4);
    else expect(Math.abs(haupt.height - s.height)).toBeLessThan(4);
    await page.screenshot({ path: `test-results/zonen-geteilt-${ausrichtung}.png` });

    const z2 = await agent(page, ausrichtung);
    await starten(
      page,
      z2,
      mitZonen(z2, {
        art: 'vollbild_fuss',
        zonen: [
          { id: 'haupt' },
          { id: 'fuss', uhr: true, vorstellung: false, web: false, logo: false },
        ],
      }),
    );
    await expect(page.getByTestId('zone-seite')).toHaveCount(0);
    await expect(page.getByTestId('fuss-uhr')).toBeVisible();
    await expect(page.getByTestId('fuss')).toHaveCount(0);
  });

  test('Vorlagen passen sich der Hauptzone an (Fokus, Monatsspielplan)', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    for (const art of ['seitenleiste', 'geteilt'] as const) {
      const m = mitZonen(z, {
        art,
        zonen: [
          { id: 'haupt' },
          { id: 'seite', inhalt: 'heute' },
          { id: 'fuss', uhr: true, vorstellung: false, web: true, logo: false },
        ],
      });
      m.spielplan!.produktionen[0] = {
        ...m.spielplan!.produktionen[0]!,
        untertitel: 'Oper in drei Akten',
        sparte: 'Oper',
        besetzung: 'Mit [Name 1], [Name 2]',
      };
      m.playlists[0]!.folien = [
        {
          id: id(611),
          art: 'vorlage',
          vorlage: 'fokus',
          dauer_ms: 60_000,
          produktion: id(401),
          termine: 60,
          bild: false,
          besetzung: true,
          leer: 'zeigen',
          titel: 'Kammerkonzert der Orchesterakademie',
          untertitel: null,
        },
      ];
      await starten(page, z, m);
      const f = page.getByTestId('vorlage-fokus');
      await expect(f).toBeVisible();
      const haupt = (await page.getByTestId('zone-haupt').boundingBox())!;
      const titel = (await f.getByRole('heading', { level: 1 }).boundingBox())!;
      expect(titel.x).toBeGreaterThanOrEqual(haupt.x);
      expect(titel.x + titel.width).toBeLessThanOrEqual(haupt.x + haupt.width + 0.5);
      expect(titel.y + titel.height).toBeLessThanOrEqual(haupt.y + haupt.height + 0.5);
      // the address stands once, in the foot
      await expect(page.getByTestId('fuss')).toHaveCount(1);
      await expect(page.getByTestId('zone-fuss').getByTestId('fuss')).toBeVisible();
      await page.screenshot({ path: `test-results/zonen-fokus-${art}-${ausrichtung}.png` });
    }
  });

  test('Notfall und Abschaltzeit liegen über allen Zonen', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    const m = mitZonen(z, {
      art: 'seitenleiste',
      zonen: [
        { id: 'haupt' },
        { id: 'seite', inhalt: 'uhr' },
        { id: 'fuss', uhr: true, vorstellung: false, web: false, logo: false },
      ],
    });
    m.notfall = {
      id: id(901),
      text: 'Bitte verlassen Sie das Gebäude.',
      seit: um('09:00').toISOString(),
    };
    await starten(page, z, m);
    await expect(page.getByTestId('notfall')).toBeVisible();
    await expect(page.getByTestId('zonen')).toHaveCount(0);
    delete m.notfall;
    await starten(page, z, m, um('23:30'));
    await expect(page.getByTestId('aus')).toBeVisible();
    await expect(page.getByTestId('zonen')).toHaveCount(0);
  });
});
