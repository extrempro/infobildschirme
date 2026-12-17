import type { FokusFolie, HeuteFolie, Manifest, SpielplanTermin } from '@infobildschirme/manifest';
import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../tests/a11y.ts';
import { agent, beispiel, FOLIE, PLAYLIST, type AgentZustand, type Ausrichtung } from './agent.ts';

// Templates „Produktion im Fokus“ and „Heute im Spielplan“ (spec 7.4) against example
// manifests. 13.01.2027 is a Wednesday; Europe/Berlin is UTC+1.
const um = (uhrzeit: string, tag = '2027-01-13') => new Date(`${tag}T${uhrzeit}:00+01:00`);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const X = id(401);
const Y = id(402);
const FOKUS = id(311);
const HEUTE = id(312);
const LANG =
  'Die außerordentlich lange Geschichte vom Kapitän, der sein Schiff in der Wüste verlor und es wiederfand';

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

function fokus(e: Partial<FokusFolie> = {}): FokusFolie {
  return {
    id: FOKUS,
    art: 'vorlage',
    vorlage: 'fokus',
    dauer_ms: 12_000,
    produktion: X,
    termine: 3,
    bild: true,
    leer: 'ueberspringen',
    titel: null,
    untertitel: null,
    ...e,
  };
}

function heute(e: Partial<HeuteFolie> = {}): HeuteFolie {
  return {
    id: HEUTE,
    art: 'vorlage',
    vorlage: 'heute',
    dauer_ms: 20_000,
    spielstaette: null,
    leer: 'hinweis',
    ...e,
  };
}

/** Example manifest with the given slides and a Spielplan snapshot. */
function manifest(
  ausrichtung: Ausrichtung,
  folien: Manifest['playlists'][number]['folien'],
  e: { titel?: string; termine?: SpielplanTermin[] } = {},
): Manifest {
  const m = structuredClone(beispiel(ausrichtung).manifest);
  const bild = m.dateien[0]!.sha256;
  m.playlists = [{ id: PLAYLIST, name: 'Foyer', folien }];
  m.spielplan = {
    stand: '2027-01-13T07:00:00.000Z',
    produktionen: [
      {
        id: X,
        titel: e.titel ?? 'Produktion X',
        untertitel: 'Stück in drei Akten',
        leitung: [
          { rolle: 'Musikalische Leitung', namen: ['[Name]'] },
          { rolle: 'Inszenierung', namen: ['[Name]'] },
        ],
        bild: { datei: bild, nachweis: '[Name]', alt: 'Szene auf der Bühne' },
      },
      { id: Y, titel: 'Produktion Y', untertitel: 'Sparte B', leitung: [], bild: null },
    ],
    termine: e.termine ?? [
      termin('100', X, '2027-01-12T19:00:00+01:00'),
      termin('101', X, '2027-01-13T19:30:00+01:00', {
        hinweis: 'Premiere',
        kartenstatus: 'Restkarten',
      }),
      termin('102', X, '2027-01-16T19:00:00+01:00'),
      termin('103', X, '2027-01-17T16:00:00+01:00', { kartenstatus: 'Ausverkauft' }),
      termin('104', X, '2027-01-20T19:00:00+01:00'),
      termin('201', Y, '2027-01-13T18:00:00+01:00', { spielstaette: 'Studio' }),
      termin('202', Y, '2027-01-13T09:00:00+01:00', { spielstaette: 'Studio' }),
    ],
  };
  return m;
}

async function starten(page: Page, z: AgentZustand, m: Manifest, zeit = um('10:00')) {
  z.manifest = m;
  await page.clock.install({ time: zeit });
  await page.goto('/');
}

const oben = (page: Page) => page.getByTestId('wiedergabe').locator('.folie').last();

test.describe('Vorlagen', () => {
  let ausrichtung: Ausrichtung;
  test.beforeEach(({ page: _page }, info) => {
    ausrichtung = info.project.name as Ausrichtung;
  });

  test('Fokus zeigt Produktion, Team, die nächsten Termine und das Bild mit Nachweis', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    z.status.logo = true;
    await starten(page, z, manifest(ausrichtung, [fokus()]));
    const f = page.getByTestId('vorlage-fokus');
    await expect(f.getByRole('heading', { level: 1 })).toHaveText('Produktion X');
    // short title in the largest step (112 px at 1080 px short edge)
    await expect(f).toHaveAttribute('data-titel-px', '112');
    const groesse = await f
      .getByRole('heading', { level: 1 })
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(groesse).toBeCloseTo(112 * (Math.min(...Object.values(page.viewportSize()!)) / 1080), 0);
    await expect(f).toContainText('Stück in drei Akten');
    await expect(f.locator('dl.leitung dt')).toHaveText(['Musikalische Leitung', 'Inszenierung']);
    await expect(f).toContainText('Großes Haus');
    // past performance (12.1.) hidden, at most three
    const zeilen = f.locator('[data-termin]');
    await expect(zeilen).toHaveCount(3);
    await expect(zeilen.nth(0)).toHaveText(/Premiere · Restkarten\s*Mi\s*13\.1\.\s*19:30/);
    await expect(zeilen.nth(1)).toHaveText(/Sa\s*16\.1\.\s*19:00/);
    await expect(zeilen.nth(2)).toHaveText(/Ausverkauft\s*So\s*17\.1\.\s*16:00/);
    // without a look from the server: no head words, no foot, token colour
    await expect(f.getByTestId('fuss')).toHaveCount(0);
    const bild = f.locator('img.bild');
    await expect(bild).toHaveAttribute('alt', 'Szene auf der Bühne');
    await expect(bild).toHaveJSProperty('complete', true);
    await expect(page.getByTestId('nachweis')).toHaveText('Foto: [Name]');
    await expect(f.locator('img.logo')).toBeVisible();
    // Never text on the image: credit and text lie outside the image box.
    const b = (await bild.boundingBox())!;
    for (const el of [page.getByTestId('nachweis'), f.getByRole('heading', { level: 1 })]) {
      const t = (await el.boundingBox())!;
      const ueberlappt =
        t.x < b.x + b.width && t.x + t.width > b.x && t.y < b.y + b.height && t.y + t.height > b.y;
      expect(ueberlappt).toBe(false);
    }
    if (ausrichtung === 'hoch') {
      const titel = (await f.getByRole('heading', { level: 1 }).boundingBox())!;
      expect(titel.y).toBeGreaterThan(b.y + b.height - 1);
    }
    await expectNoSeriousA11yViolations(page);
  });

  test('Fokus: langer Titel wird kleiner statt gekürzt und bleibt im Bild', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, z, manifest(ausrichtung, [fokus({ termine: 5 })], { titel: LANG }));
    const f = page.getByTestId('vorlage-fokus');
    const titel = f.getByRole('heading', { level: 1 });
    await expect(titel).toHaveText(LANG);
    await expect(f).not.toHaveAttribute('data-titel-px', '112');
    const passt = await titel.evaluate((el) => el.scrollWidth <= el.clientWidth);
    expect(passt).toBe(true);
    const viewport = page.viewportSize()!;
    const unten = (await f.locator('[data-termin]').last().boundingBox())!;
    expect(unten.y + unten.height).toBeLessThanOrEqual(viewport.height);
  });

  test('Fokus: ein langes Wort wird nicht getrennt', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    const wort = 'Der Nussknacker';
    await starten(page, z, manifest(ausrichtung, [fokus({ termine: 5 })], { titel: wort }));
    const f = page.getByTestId('vorlage-fokus');
    const titel = f.getByRole('heading', { level: 1 });
    await expect(titel).toHaveText(wort);
    // the long word sits on one line: no hyphen, no break inside it
    const zeilen = await titel.evaluate((el) => {
      const r = document.createRange();
      const t = el.firstChild!;
      const text = t.textContent ?? '';
      const start = text.indexOf('Nussknacker');
      r.setStart(t, start);
      r.setEnd(t, text.length);
      return { rechtecke: r.getClientRects().length, trennung: getComputedStyle(el).hyphens };
    });
    expect(zeilen).toEqual({ rechtecke: 1, trennung: 'manual' });
  });

  test('Fokus: Zahl bleibt beim Wort, ein langes Wort bleibt ganz', async ({ page }) => {
    // the rect count of a text range = the lines it spans
    const zeilenVon = (wort: string) =>
      page
        .getByTestId('vorlage-fokus')
        .getByRole('heading', { level: 1 })
        .evaluate((el, w) => {
          const r = document.createRange();
          const t = el.firstChild!;
          const text = t.textContent ?? '';
          const start = text.indexOf(w);
          r.setStart(t, start);
          r.setEnd(t, start + w.length);
          return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size;
        }, wort);
    const z = await agent(page, ausrichtung);
    await starten(
      page,
      z,
      manifest(ausrichtung, [fokus({ termine: 5 })], { titel: '6. Sinfoniekonzert' }),
    );
    await expect(
      page.getByTestId('vorlage-fokus').getByRole('heading', { level: 1 }),
    ).toBeVisible();
    expect(await zeilenVon('6.\u00a0Sinfoniekonzert')).toBe(1);

    const z2 = await agent(page, ausrichtung);
    const lang = 'Kammerkonzert der Orchesterakademie';
    await starten(page, z2, manifest(ausrichtung, [fokus({ termine: 5 })], { titel: lang }));
    const f = page.getByTestId('vorlage-fokus');
    await expect(f.getByRole('heading', { level: 1 })).toHaveText(lang);
    expect(await zeilenVon('Orchesterakademie')).toBe(1);
  });

  test('Fokus: Besetzung zeigt ganze Zeilen, so viele in die Spalte passen', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(ausrichtung, [fokus({ termine: 8, besetzung: true })], {
      titel: 'Der Nussknacker',
    });
    m.spielplan!.produktionen[0]!.leitung = Array.from(
      { length: ausrichtung === 'hoch' ? 2 : 4 },
      (_, i) => ({
        rolle: `Rolle ${i} und weitere Aufgaben`,
        namen: ['[Name A]', '[Name B]'],
      }),
    );
    m.spielplan!.produktionen[0]!.besetzung = `Mit ${Array.from({ length: 40 }, (_, i) => `[Name ${i}]`).join(' / ')}`;
    m.darstellung = {
      farben: ['#8a3b12'],
      kopf: [{ sparte: null, links: 'Haus', rechts: 'Allgemein' }],
      fuss: 'www.example.com',
      schriften: { titel: null, text: null },
    };
    await starten(page, z, m);
    const f = page.getByTestId('vorlage-fokus');
    const besetzung = f.getByTestId('besetzung');
    await expect(besetzung).toBeVisible();
    await expect(besetzung).toContainText(/Mit\s\[Name\s0\]/);
    const zeilen = Number(await besetzung.getAttribute('data-zeilen'));
    expect(zeilen).toBeGreaterThanOrEqual(1);
    const hoehe = await besetzung.evaluate(
      (el) => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight),
    );
    expect(Math.round(hoehe)).toBe(zeilen);
    // the clamped box ends inside the text column
    const unten = await besetzung.evaluate(
      (el) => el.parentElement!.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom,
    );
    expect(unten).toBeGreaterThanOrEqual(-0.5);
  });

  test('Fokus: Besetzung nutzt den freien Platz und kürzt nach ganzen Namen', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(ausrichtung, [fokus({ termine: 3, besetzung: true })], {
      titel: 'Der Nussknacker',
    });
    const namen = Array.from({ length: 120 }, (_, i) => `[Name ${i}]`);
    m.spielplan!.produktionen[0]!.leitung = [];
    m.spielplan!.produktionen[0]!.besetzung = `Mit ${namen.join(', ')}`;
    await starten(page, z, m);
    const besetzung = page.getByTestId('vorlage-fokus').getByTestId('besetzung');
    await expect(besetzung).toHaveText(/\[Name\s\d+\] u\.\sa\.$/);
    // Text and count in one snapshot: the template may still fit the text (e.g. once the
    // font has loaded); reading them one after the other could mix two states.
    const stand = () =>
      besetzung.evaluate((el) => ({
        text: (el.textContent ?? '').trim().replace(/\u00a0/g, ' '),
        weg: Number(el.getAttribute('data-weg')),
      }));
    const namenIn = (text: string) =>
      text
        .replace(/ u\. a\.$/, '')
        .replace(/^Mit /, '')
        .split(', ');
    // whole names in order, the rest counted
    await expect
      .poll(async () => {
        const s = await stand();
        return namenIn(s.text).length + s.weg;
      })
      .toBe(namen.length);
    const gezeigt = namenIn((await stand()).text);
    expect(gezeigt).toEqual(namen.slice(0, gezeigt.length));
    const zeilen = Number(await besetzung.getAttribute('data-zeilen'));
    // landscape: no fixed limit, the column is filled; portrait: 2 lines
    if (ausrichtung === 'quer') expect(zeilen).toBeGreaterThan(4);
    else expect(zeilen).toBe(2);
    const { hoehe, rest, ueber } = await besetzung.evaluate((el) => {
      const zeile = parseFloat(getComputedStyle(el).lineHeight);
      const spalte = el.parentElement!.getBoundingClientRect();
      const b = el.getBoundingClientRect();
      return {
        hoehe: Math.round(b.height / zeile),
        rest: (spalte.bottom - b.bottom) / zeile,
        ueber: el.scrollHeight > el.clientHeight + 2,
      };
    });
    expect(hoehe).toBe(zeilen);
    expect(ueber).toBe(false);
    expect(rest).toBeGreaterThanOrEqual(-0.05);
    if (ausrichtung === 'quer') expect(rest).toBeLessThan(1);
  });

  test('Fokus: breites Logo ohne Kopfwörter ohne leeren Streifen; Umlaute im Titel ganz', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    z.status.logo = true;
    z.status.logoBreit = true;
    const m = manifest(ausrichtung, [fokus()]);
    m.spielplan!.produktionen[0]!.titel = 'Ölberg Ärger';
    await starten(page, z, m);
    const f = page.getByTestId('vorlage-fokus');
    const logo = (await f.locator('img.logo').boundingBox())!;
    const kopf = (await f.getByTestId('kopf').boundingBox())!;
    const kurz = Math.min(page.viewportSize()!.width, page.viewportSize()!.height);
    // 15 : 1 word mark: up to 60 % wide, the height follows the image (no 100 px strip)
    expect(logo.height).toBeLessThan((100 * kurz) / 1080 - 2);
    expect(logo.width).toBeGreaterThan(kopf.width * 0.3);
    expect(kopf.height).toBeLessThanOrEqual(Math.max(logo.height, (68 * kurz) / 1080) + 2);
    // the dots of Ä/Ö/Ü above the first line stay visible: the text column clips with a margin
    const titel = f.getByRole('heading', { level: 1 });
    await expect(titel).toHaveText('Ölberg Ärger');
    const rand = await titel.evaluate((el) => {
      const s = getComputedStyle(el.parentElement!);
      return [s.overflowY, parseFloat(s.overflowClipMargin)];
    });
    expect(rand[0]).toBe('clip');
    expect(rand[1]).toBeGreaterThan(0);
  });

  test('Fokus: kurze Besetzung bleibt ganz', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(ausrichtung, [fokus({ termine: 3, besetzung: true })]);
    m.spielplan!.produktionen[0]!.besetzung = 'Mit [Name A], [Name B]';
    await starten(page, z, m);
    const besetzung = page.getByTestId('vorlage-fokus').getByTestId('besetzung');
    await expect(besetzung).toHaveText('Mit\u00a0[Name\u00a0A], [Name\u00a0B]');
    await expect(besetzung).toHaveAttribute('data-weg', '0');
  });

  test('Fokus mit Darstellung: Kopf, Farbe, Reihe, Störer, Besetzung, Fuß und „+ N“', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    z.status.logo = true;
    const viele = Array.from({ length: 30 }, (_, i) =>
      termin(
        `3${String(i).padStart(2, '0')}`,
        X,
        new Date(um('19:00').getTime() + (i + 1) * 86_400_000).toISOString(),
        {
          hinweis: i === 0 ? 'Premiere' : null,
        },
      ),
    );
    const m = manifest(ausrichtung, [fokus({ termine: 60, besetzung: true })], { termine: viele });
    m.spielplan!.produktionen[0]!.sparte = 'Sparte A';
    m.spielplan!.produktionen[0]!.reihe = 'Reihe A';
    m.spielplan!.produktionen[0]!.stoerer = 'Premiere';
    m.spielplan!.produktionen[0]!.besetzung = `Mit ${Array.from({ length: 40 }, (_, i) => `[Name ${i}]`).join(', ')}`;
    m.darstellung = {
      farben: ['#8a3b12'],
      kopf: [
        { sparte: null, links: 'Haus', rechts: 'Allgemein' },
        { sparte: 'Sparte A', links: 'Haus', rechts: 'Sparte A' },
      ],
      fuss: 'www.example.com',
      schriften: { titel: null, text: null },
    };
    await starten(page, z, m);
    const f = page.getByTestId('vorlage-fokus');
    await expect(f.getByTestId('kopf')).toHaveText(/Haus\s*Sparte A/);
    await expect(f.locator('img.logo')).toBeVisible();
    // the logo is about 1.6 times the head text: 100 px on a 1080 short side
    const logoBox = (await f.locator('img.logo').boundingBox())!;
    const kurz = Math.min(page.viewportSize()!.width, page.viewportSize()!.height);
    expect(Math.abs(logoBox.height - (100 * kurz) / 1080)).toBeLessThanOrEqual(2);
    await expect(f.getByTestId('fuss')).toHaveText('example.com');
    await expect(f.getByTestId('qr')).toHaveCount(0);
    const farbe = await f
      .getByRole('heading', { level: 1 })
      .evaluate((el) => getComputedStyle(el).color);
    expect(farbe).toBe('rgb(138, 59, 18)');
    // series above the title, „Störer“ white on the colour; its note is not repeated at the date
    await expect(f.getByTestId('reihe')).toHaveText('Reihe A');
    const stoerer = f.getByTestId('stoerer');
    await expect(stoerer).toHaveText('Premiere');
    expect(await stoerer.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
      'rgb(138, 59, 18)',
    );
    await expect(f.locator('[data-termin]').first()).not.toContainText('Premiere');
    const sb = (await stoerer.boundingBox())!;
    expect(sb.x + sb.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    // cast: cut after whole names with „u. a.“; portrait at most 2 lines
    const besetzung = f.getByTestId('besetzung');
    await expect(besetzung).toBeVisible();
    await expect(besetzung).toHaveText(/\[Name\s\d+\] u\.\sa\.$/);
    expect(Number(await besetzung.getAttribute('data-weg'))).toBeGreaterThan(0);
    const zeilen = await besetzung.evaluate(
      (el) => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight),
    );
    if (ausrichtung === 'hoch') expect(Math.round(zeilen)).toBeLessThanOrEqual(2);
    // dates: as many as fit, the rest as „+ N“, all inside the screen
    const mehr = f.getByTestId('mehr');
    await expect(mehr).toBeVisible();
    const gezeigt = await f.locator('[data-termin]').count();
    expect(gezeigt).toBeGreaterThan(3);
    await expect(mehr).toContainText(`+\u202f${30 - gezeigt}`);
    const viewport = page.viewportSize()!;
    const box = (await mehr.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: `test-results/fokus-${ausrichtung}.png` });
  });

  test('Fokus: Logo der Verwaltung vor dem des Geräts', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    z.status.logo = true;
    const m = manifest(ausrichtung, [fokus({ termine: 3 })]);
    const logo = m.dateien[0]!.sha256;
    m.darstellung = {
      farben: ['#8a3b12'],
      kopf: [{ sparte: null, links: 'Haus', rechts: 'Allgemein' }],
      fuss: null,
      schriften: { titel: null, text: null },
      logo,
    };
    await starten(page, z, m);
    const bild = page.getByTestId('vorlage-fokus').locator('img.logo');
    await expect(bild).toHaveAttribute('src', `medien/${logo}`);
    await expect
      .poll(() => bild.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
  });

  test('Fokus: QR-Code neben der Web-Adresse, im Bild', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(ausrichtung, [fokus({ termine: 5 })]);
    m.darstellung = {
      farben: ['#8a3b12'],
      kopf: [],
      fuss: 'www.example.com',
      qr: true,
      schriften: { titel: null, text: null },
    };
    await starten(page, z, m);
    const f = page.getByTestId('vorlage-fokus');
    const qr = f.getByTestId('qr');
    await expect(qr).toBeVisible();
    const b = (await qr.boundingBox())!;
    const viewport = page.viewportSize()!;
    expect(b.y + b.height).toBeLessThanOrEqual(viewport.height);
    expect(b.x + b.width).toBeLessThanOrEqual(viewport.width);
    await expectNoSeriousA11yViolations(page);
  });

  test('Fokus ohne Bild und mit eigenem Titel', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, z, manifest(ausrichtung, [fokus({ bild: false, titel: 'Eigener Titel' })]));
    const f = page.getByTestId('vorlage-fokus');
    await expect(f.getByRole('heading', { level: 1 })).toHaveText('Eigener Titel');
    await expect(f.locator('img.bild')).toHaveCount(0);
    await expect(page.getByTestId('nachweis')).toHaveCount(0);
  });

  test('Fokus ohne kommende Termine: übersprungen oder ohne Termine gezeigt', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(
      ausrichtung,
      [
        fokus(),
        {
          id: FOLIE.a,
          art: 'bild',
          dauer_ms: 5000,
          datei: beispiel(ausrichtung).manifest.dateien[0]!.sha256,
        },
      ],
      { termine: [termin('100', X, '2027-01-12T19:00:00+01:00')] },
    );
    await starten(page, z, m);
    // skipped: the image plays, the template never appears
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);
    await page.clock.runFor(5_500);
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);
    await expect(page.getByTestId('vorlage-fokus')).toHaveCount(0);

    z.manifest = manifest(ausrichtung, [fokus({ leer: 'zeigen' })], {
      termine: [termin('100', X, '2027-01-12T19:00:00+01:00')],
    });
    z.status.manifest_version = 'v2';
    await page.clock.runFor(2_500);
    const f = page.getByTestId('vorlage-fokus');
    await expect(f.getByRole('heading', { level: 1 })).toHaveText('Produktion X');
    await expect(f.locator('table')).toHaveCount(0);
  });

  test('nur eine übersprungene Vorlage: Rückfall statt schwarzem Bild', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, z, manifest(ausrichtung, [fokus({ produktion: id(999) })]));
    await expect(page.getByTestId('rueckfall')).toBeVisible();
  });

  test('Heute listet die noch kommenden Vorstellungen nach Uhrzeit', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, z, manifest(ausrichtung, [heute()]));
    const h = page.getByTestId('vorlage-heute');
    await expect(h.getByRole('heading', { level: 1 })).toHaveText(
      'Heute im Spielplan · Mittwoch, 13.1.',
    );
    await expect(h).toContainText('10:00');
    const zeilen = h.locator('tbody tr');
    // 09:00 is over; 18:00 and 19:30 remain
    await expect(zeilen).toHaveCount(2);
    await expect(zeilen.nth(0)).toHaveText(/18:00\s*Produktion Y · Sparte B\s*Studio/);
    await expect(zeilen.nth(1)).toHaveText(
      /19:30\s*Produktion X.*Großes Haus\s*Premiere · Restkarten/,
    );
    await expectNoSeriousA11yViolations(page);
  });

  test('Heute: nichts mehr heute zeigt den Hinweis', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, z, manifest(ausrichtung, [heute()]), um('20:00'));
    await expect(page.getByTestId('heute-leer')).toHaveText('Heute keine weiteren Vorstellungen.');
  });

  test('Heute blättert bei vielen Zeilen seitenweise, ohne zu scrollen', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    const viele = Array.from({ length: 20 }, (_, i) =>
      termin(
        String(300 + i),
        Y,
        `2027-01-13T${String(11 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}:00+01:00`,
      ),
    );
    await starten(page, z, manifest(ausrichtung, [heute()], { termine: viele }));
    const seite = page.getByTestId('heute-seite');
    const gesamt = ausrichtung === 'hoch' ? 2 : 3;
    await expect(seite).toHaveText(`Seite 1 von ${gesamt}`);
    await expect(page.getByTestId('vorlage-heute').locator('tbody tr').first()).toContainText(
      '11:00',
    );
    await page.clock.runFor(Math.ceil(20_000 / gesamt) + 100);
    await expect(seite).toHaveText(`Seite 2 von ${gesamt}`);
    const scrollt = await page.evaluate(
      () => document.documentElement.scrollHeight > window.innerHeight,
    );
    expect(scrollt).toBe(false);
    const letzte = (await page
      .getByTestId('vorlage-heute')
      .locator('tbody tr')
      .last()
      .boundingBox())!;
    expect(letzte.y + letzte.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  });
});
