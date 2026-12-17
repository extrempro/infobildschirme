import type { Manifest, MonatFolie, SpielplanTermin } from '@infobildschirme/manifest';
import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../tests/a11y.ts';
import { agent, beispiel, PLAYLIST, type AgentZustand, type Ausrichtung } from './agent.ts';

// Template „Monatsspielplan“ (spec 7.4) against example manifests. 13.01.2027 is a Wednesday;
// Europe/Berlin is UTC+1.
const um = (uhrzeit: string, tag = '2027-01-13') => new Date(`${tag}T${uhrzeit}:00+01:00`);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const MONAT = id(611);

function folie(e: Partial<MonatFolie> = {}): MonatFolie {
  return { id: MONAT, art: 'vorlage', vorlage: 'monat', dauer_ms: 10_000, leer: 'hinweis', ...e };
}

/** n performances from 14.1. on, two a day, alternating productions. */
function termine(n: number): SpielplanTermin[] {
  return Array.from({ length: n }, (_, i) => {
    const tag = 14 + Math.floor(i / 2);
    const datum =
      tag <= 31
        ? `2027-01-${String(tag).padStart(2, '0')}`
        : `2027-02-${String(tag - 31).padStart(2, '0')}`;
    return {
      id: `m${i}`,
      produktion: i % 2 === 0 ? id(401) : id(402),
      beginn: um(i % 2 === 0 ? '16:30' : '19:30', datum).toISOString(),
      ende: null,
      spielstaette: 'Spielstätte A',
      kartenstatus: null,
      hinweis: null,
      sparte: i % 2 === 0 ? 'Sparte A' : 'Sparte B',
      oberzeile: i === 0 ? 'Reihe A' : null,
      preis: i % 3 === 0 ? null : i % 3 === 1 ? { min: 7, max: 122 } : { min: 12, max: 12 },
      einfuehrung:
        i === 1 ? { beginn: um('18:45', '2027-01-14').toISOString(), art: 'Einführung' } : null,
    };
  });
}

function manifest(ausrichtung: Ausrichtung, f: MonatFolie, t: SpielplanTermin[]): Manifest {
  const m = structuredClone(beispiel(ausrichtung).manifest);
  m.playlists = [{ id: PLAYLIST, name: 'Foyer', folien: [f] }];
  m.spielplan = {
    stand: '2027-01-13T07:00:00.000Z',
    produktionen: [
      { id: id(401), titel: 'Produktion X', untertitel: '[Name]', leitung: [], bild: null },
      {
        id: id(402),
        titel: 'Produktion Y mit langem Titel',
        untertitel: null,
        leitung: [],
        bild: null,
      },
    ],
    termine: t,
  };
  m.darstellung = {
    farben: ['#8a3b12'],
    kopf: [{ sparte: null, links: 'Haus', rechts: 'Sparte A | Sparte B' }],
    fuss: 'www.example.com',
    schriften: { titel: null, text: null },
  };
  return m;
}

async function starten(page: Page, z: AgentZustand, m: Manifest, zeit = um('10:00')) {
  z.manifest = m;
  await page.clock.install({ time: zeit });
  await page.goto('/');
}

test.describe('Monatsspielplan', () => {
  let ausrichtung: Ausrichtung;
  test.beforeEach(({ page: _page }, info) => {
    ausrichtung = info.project.name as Ausrichtung;
  });

  test('zeigt Termine bis Monatsende mit Sparte, Preis, Einführung; blättert Seiten', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, z, manifest(ausrichtung, folie(), termine(30)));
    const m = page.getByTestId('vorlage-monat');
    await expect(m).toBeVisible();
    await expect(m.getByTestId('kopf')).toHaveText(/Haus\s*Sparte A\s*Sparte B/);
    // small form: without „www.“
    await expect(m.getByTestId('fuss')).toHaveText('example.com');
    const seite = m.getByTestId('monat-seite');
    await expect(seite.getByRole('heading', { level: 2, name: 'JANUAR 2027' })).toBeVisible();
    const erster = seite.locator('[data-termin="m0"]');
    await expect(erster).toContainText('Do 14');
    await expect(erster).toContainText('16:30');
    await expect(erster).toContainText('Sparte A');
    await expect(erster).toContainText('Reihe A');
    const zweiter = seite.locator('[data-termin="m1"]');
    await expect(zweiter).toContainText('€ 7 – 122');
    await expect(zweiter).toContainText('Spielstätte A · Einführung 18:45');
    // the same day is named once
    await expect(zweiter.locator('.tag')).toHaveText('');
    // to the end of January only (more than a week left): no February
    await expect(m.locator('[data-termin="m36"]')).toHaveCount(0);
    // several pages: page 1 of n, every row inside the screen
    const zahl = m.getByTestId('monat-seitenzahl');
    await expect(zahl).toHaveText(/^\s*1 \/ \d+$/);
    const n = Number((await zahl.textContent())!.trim().split(' ').pop());
    expect(n).toBeGreaterThan(1);
    // a circle beside the page number fills once per page
    await expect(m.getByTestId('monat-uhr')).toBeVisible();
    const viewport = page.viewportSize()!;
    for (const r of await seite.locator('.zeile').all()) {
      const b = (await r.boundingBox())!;
      expect(b.y + b.height).toBeLessThanOrEqual(viewport.height);
      expect(b.x + b.width).toBeLessThanOrEqual(viewport.width + 0.5);
    }
    await expect(seite.getByTestId('monat-spalte')).toHaveCount(ausrichtung === 'hoch' ? 1 : 3);
    // margin: portrait 40 px above and below (exception), otherwise 5 % of the height
    const rand = ausrichtung === 'hoch' ? 40 : viewport.height * 0.05;
    const kopf = (await m.getByTestId('kopf').boundingBox())!;
    const unten = (await m.locator('.unten').boundingBox())!;
    expect(kopf.y).toBeCloseTo(rand, 0);
    expect(viewport.height - (unten.y + unten.height)).toBeCloseTo(rand, 0);
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: `test-results/monat-${ausrichtung}.png` });
    await page.clock.runFor(10_500);
    await expect(zahl).toHaveText(`2 / ${n}`);
  });

  test('füllt eine fast leere Seite mit ganzen Tagen des Folgemonats; ohne Termine ein Hinweis', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    // 30.1.: only four performances left in January (i = 32 … 35)
    await starten(page, z, manifest(ausrichtung, folie(), termine(60)), um('10:00', '2027-01-30'));
    const m = page.getByTestId('vorlage-monat');
    const seite = m.getByTestId('monat-seite');
    await expect(seite.getByRole('heading', { level: 2, name: 'JANUAR 2027' })).toBeVisible();
    await expect(seite.getByRole('heading', { level: 2, name: 'FEBRUAR 2027' })).toBeVisible();
    // February only fills this page: no second page, whole days (two performances each)
    await expect(m.getByTestId('monat-seitenzahl')).toHaveCount(0);
    const ids = await seite
      .locator('[data-termin]')
      .evaluateAll((e) => e.map((x) => Number(x.getAttribute('data-termin')!.slice(1))));
    expect(ids[0]).toBe(32);
    expect(ids.length % 2).toBe(0);
    expect(ids.length).toBeGreaterThan(4);
    const viewport = page.viewportSize()!;
    for (const r of await seite.locator('.zeile').all()) {
      const b = (await r.boundingBox())!;
      expect(b.y + b.height).toBeLessThanOrEqual(viewport.height);
    }
    await page.screenshot({ path: `test-results/monat-aufgefuellt-${ausrichtung}.png` });

    const z2 = await agent(page, ausrichtung);
    await starten(page, z2, manifest(ausrichtung, folie(), []));
    await expect(page.getByTestId('monat-leer')).toHaveText(
      'Keine Vorstellungen in diesem Zeitraum.',
    );
  });

  test('QR-Code neben der Web-Adresse', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    const mf = manifest(ausrichtung, folie(), termine(4));
    mf.darstellung!.qr = true;
    await starten(page, z, mf);
    const m = page.getByTestId('vorlage-monat');
    // small form: without „www.“
    await expect(m.getByTestId('fuss')).toHaveText('example.com');
    const qr = m.getByTestId('qr');
    await expect(qr).toBeVisible();
    const b = (await qr.boundingBox())!;
    expect(b.width).toBeCloseTo(b.height, 0);
    await expectNoSeriousA11yViolations(page);
  });
});
