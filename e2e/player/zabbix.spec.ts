import type { Live, Manifest, ZabbixFolie } from '@infobildschirme/manifest';
import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../tests/a11y.ts';
import { agent, beispiel, type AgentZustand, type Ausrichtung } from './agent.ts';

// Zabbix overview (0.113.0, spec 8.3) against an example manifest: the figures come from the
// agent's /api/live, the slide says how old they are. 13.01.2027, Europe/Berlin = UTC+1.
const um = (uhrzeit: string) => new Date(`2027-01-13T${uhrzeit}:00+01:00`);
const QUELLE = '00000000-0000-4000-8000-000000000960';

const folie: ZabbixFolie = {
  id: '00000000-0000-4000-8000-000000000961',
  art: 'vorlage',
  vorlage: 'zabbix',
  dauer_ms: 20_000,
  quelle: QUELLE,
  ansicht: 'uebersicht',
  titel: null,
};

function manifest(ausrichtung: Ausrichtung): Manifest {
  const m = structuredClone(beispiel(ausrichtung).manifest);
  m.playlists[0]!.folien = [folie];
  return m;
}

function live(standAm: Date | null, probleme = [0, 1, 2, 0, 3, 1]): Live {
  const seit = (std: number) => new Date(um('10:00').getTime() - std * 3_600_000).toISOString();
  return {
    abgerufen_am: um('10:00').toISOString(),
    quellen: {
      [QUELLE]: {
        name: 'Monitoring A',
        stand: standAm
          ? {
              version: '8.0.0',
              hosts: 1234,
              probleme: probleme as [number, number, number, number, number, number],
              top: [
                { name: 'Speicher fast voll', host: 'Server A', schweregrad: 5, seit: seit(1) },
                {
                  name: 'Dienst antwortet langsam',
                  host: 'Server B',
                  schweregrad: 4,
                  seit: seit(26),
                },
              ],
            }
          : null,
        stand_am: standAm?.toISOString() ?? null,
        fehler: null,
      },
    },
  };
}

async function starten(
  page: Page,
  z: AgentZustand,
  ausrichtung: Ausrichtung,
  l: () => Live | null,
) {
  await page.route('**/api/live', (route) => {
    const d = l();
    return d
      ? route.fulfill({ json: d })
      : route.fulfill({ status: 404, body: 'Keine Live-Daten' });
  });
  z.manifest = manifest(ausrichtung);
  await page.clock.install({ time: um('10:00') });
  await page.goto('/');
}

test.describe('Zabbix-Übersicht', () => {
  let ausrichtung: Ausrichtung;
  test.beforeEach(({ page: _page }, info) => {
    ausrichtung = info.project.name as Ausrichtung;
  });

  test('Ring bis zur nächsten Folie unten rechts, nur wenn gewechselt wird (0.133.8)', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    // a single slide stays: no ring
    await starten(page, z, ausrichtung, () => live(um('09:59')));
    await expect(page.getByTestId('zabbix')).toBeVisible();
    await expect(page.getByTestId('folien-uhr')).toHaveCount(0);
    // two slides: the ring counts down to the change
    const m = manifest(ausrichtung);
    m.playlists[0]!.folien = [folie, { ...folie, id: '00000000-0000-4000-8000-000000000962' }];
    z.manifest = m;
    await page.reload();
    const ring = page.getByTestId('folien-uhr');
    await expect(ring).toBeVisible();
    // bottom right, inside the safety margin of 5 %
    const v = page.viewportSize()!;
    const b = (await ring.boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual(v.width * 0.95 + 1);
    expect(b.y + b.height).toBeLessThanOrEqual(v.height * 0.95 + 1);
    expect(b.x).toBeGreaterThan(v.width * 0.8);
    expect(b.y).toBeGreaterThan(v.height * 0.8);
    // one step per second instead of a running animation (0.134.2)
    const lauf = ring.locator('.lauf');
    await expect(lauf).toHaveCSS('animation-name', 'none');
    const rest = () => lauf.evaluate((e) => parseFloat(getComputedStyle(e).strokeDashoffset));
    const vorher = await rest();
    await page.clock.runFor(5000);
    expect(await rest()).toBeLessThan(vorher - 20);
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: `test-results/zabbix-ring-${ausrichtung}.png` });
  });

  test('Schweregrade als Zahl und Wort, Hosts, Probleme mit Dauer, Stand', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, z, ausrichtung, () => live(um('09:59')));
    const s = page.getByTestId('zabbix');
    await expect(s).toBeVisible();
    await expect(s.getByRole('heading', { name: 'Monitoring A' })).toBeVisible();
    await expect(page.getByTestId('zabbix-stand')).toHaveText('Stand 09:59 Uhr');
    await expect(page.getByTestId('zabbix-kachel')).toHaveText([
      '1 Katastrophe',
      '3 Hoch',
      '0 Mittel',
      '2 Warnung',
      '1 Information',
      '0 Nicht klassifiziert',
    ]);
    await expect(page.getByTestId('zabbix-hosts')).toHaveText('1.234 Hosts überwacht');
    const p = page.getByTestId('zabbix-problem');
    await expect(p).toHaveCount(2);
    await expect(p.first()).toContainText('Katastrophe');
    await expect(p.first()).toContainText('Speicher fast voll');
    await expect(p.first()).toContainText('Server A');
    await expect(p.first()).toContainText('seit 1 Std.');
    await expect(p.nth(1)).toContainText('seit 1 Tag');
    await expect(page.getByTestId('zabbix-weitere')).toHaveText('und 5 weitere Probleme');
    await expect(page.getByTestId('zabbix-hinweis')).toHaveCount(0);
    // nothing leaves the safety margin
    const v = page.viewportSize()!;
    const b = (await s
      .getByRole('list', { name: 'Offene Probleme nach Schweregrad' })
      .boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(v.width * 0.05 - 1);
    expect(b.x + b.width).toBeLessThanOrEqual(v.width * 0.95 + 1);
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: `test-results/zabbix-${ausrichtung}.png` });
  });

  test('neue Zahlen kommen von selbst, alte und fehlende sagen es', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    let d: Live | null = live(um('09:59'));
    await starten(page, z, ausrichtung, () => d);
    await expect(page.getByTestId('zabbix-kachel').first()).toHaveText('1 Katastrophe');
    d = live(um('10:00'), [0, 0, 0, 0, 0, 0]);
    d.quellen[QUELLE]!.stand!.top = [];
    await page.clock.runFor(31_000);
    await expect(page.getByTestId('zabbix-ruhig')).toHaveText('Keine offenen Probleme.');
    await expect(page.getByTestId('zabbix-stand')).toHaveText('Stand 10:00 Uhr');
    // the agent keeps the last answer; without new ones from the server the figures grow old
    // – the notice names the server, not Zabbix (0.133.5)
    await page.clock.runFor(6 * 60_000);
    await expect(page.getByTestId('zabbix-hinweis')).toHaveText(
      'Zahlen von 10:00 Uhr – keine neuen Daten vom Server.',
    );
    // new live data from the server, but its Zabbix figures are still old: then it is Zabbix
    d = live(um('10:00'), [0, 0, 0, 0, 0, 0]);
    d.quellen[QUELLE]!.stand!.top = [];
    // the page clock stands at about 10:06:30
    d.abgerufen_am = new Date(um('10:00').getTime() + 6.5 * 60_000).toISOString();
    await page.clock.runFor(31_000);
    await expect(page.getByTestId('zabbix-hinweis')).toHaveText(
      'Zahlen von 10:00 Uhr – Zabbix ist gerade nicht erreichbar.',
    );
  });

  test('ohne Zahlen: Hinweis statt leerer Kacheln', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, z, ausrichtung, () => null);
    await expect(page.getByTestId('zabbix-hinweis')).toHaveText('Noch keine Zahlen von Zabbix.');
    await expect(page.getByTestId('zabbix-kachel')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Zabbix' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });
});

test.describe('Zabbix-Statistik', () => {
  let ausrichtung: Ausrichtung;
  test.beforeEach(({ page: _page }, info) => {
    ausrichtung = info.project.name as Ausrichtung;
  });

  test('je Wert ein Feld mit Linie, aktuellem Wert und Spanne; fehlender Wert benannt', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(ausrichtung);
    m.playlists[0]!.folien = [
      { ...folie, ansicht: 'statistik', items: ['101', '102', '103'], zeitraum: '24h' },
    ];
    const t0 = um('10:00').getTime() / 1000 - 24 * 3600;
    const punkte = (f: (i: number) => number): [number, number][] =>
      Array.from({ length: 96 }, (_, i) => [t0 + i * 900, f(i)]);
    const d = live(um('09:59'));
    d.quellen[QUELLE]!.reihen = {
      '101|24h': {
        host: 'Server A',
        name: 'CPU-Last',
        einheit: '%',
        punkte: punkte((i) => 20 + 10 * Math.sin(i / 8)),
        stand_am: um('09:59').toISOString(),
      },
      '102|24h': {
        host: 'Server B',
        name: 'Freier Speicher',
        einheit: 'B',
        punkte: punkte((i) => 8 * 1024 ** 3 - i * 1024 ** 2),
        stand_am: um('09:59').toISOString(),
      },
    };
    await page.route('**/api/live', (route) => route.fulfill({ json: d }));
    z.manifest = m;
    await page.clock.install({ time: um('10:00') });
    await page.goto('/');
    const s = page.getByTestId('zabbix-statistik');
    await expect(s).toBeVisible();
    await expect(s.getByRole('heading', { level: 2, name: 'Monitoring A' })).toBeVisible();
    await expect(s).toContainText('Letzte 24 Stunden');
    const felder = page.getByTestId('zabbix-feld');
    await expect(felder).toHaveCount(3);
    await expect(felder.nth(0).getByRole('heading', { name: 'CPU-Last' })).toBeVisible();
    await expect(felder.nth(0)).toContainText('Server A');
    await expect(felder.nth(1).getByTestId('zabbix-aktuell')).toHaveText('7,91 GB');
    await expect(felder.nth(2)).toContainText('Für diesen Wert liegen keine Zahlen vor.');
    await expect(felder.nth(0).locator('polyline')).toHaveAttribute('points', /^0,/);
    // fields stay inside the safety margin
    const v = page.viewportSize()!;
    const b = (await felder.last().boundingBox())!;
    expect(b.y + b.height).toBeLessThanOrEqual(v.height * 0.95 + 1);
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: `test-results/zabbix-statistik-${ausrichtung}.png` });
  });
});

test.describe('Zabbix-Karte', () => {
  let ausrichtung: Ausrichtung;
  test.beforeEach(({ page: _page }, info) => {
    ausrichtung = info.project.name as Ausrichtung;
  });

  test('Hosts mit Zustand als Wort, Linien, Zusammenfassung', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(ausrichtung);
    m.playlists[0]!.folien = [
      {
        ...folie,
        ansicht: 'karte',
        titel: 'Netz',
        karte: {
          format: ausrichtung,
          hintergrund: null,
          knoten: [
            { id: 'k1', hostid: '1', name: 'Router', x: 20, y: 30 },
            { id: 'k2', hostid: '2', name: 'Server A', x: 60, y: 40 },
            { id: 'k3', hostid: '3', name: 'Server B', x: 70, y: 80 },
          ],
          verbindungen: [
            { von: 'k1', nach: 'k2' },
            { von: 'k1', nach: 'k3' },
          ],
        },
      },
    ];
    const d = live(um('09:59'));
    d.quellen[QUELLE]!.stand!.hoststatus = { '1': -1, '2': 5 };
    await page.route('**/api/live', (route) => route.fulfill({ json: d }));
    z.manifest = m;
    await page.clock.install({ time: um('10:00') });
    await page.goto('/');
    const s = page.getByTestId('zabbix-karte');
    await expect(s).toBeVisible();
    await expect(s.getByRole('heading', { name: 'Netz' })).toBeVisible();
    const k = page.getByTestId('karte-knoten');
    await expect(k).toHaveCount(3);
    await expect(k.nth(0)).toContainText('Router');
    await expect(k.nth(1)).toContainText('Katastrophe');
    await expect(k.nth(2)).toContainText('Fehlt in Zabbix');
    await expect(s.locator('.linien line')).toHaveCount(2);
    await expect(page.getByTestId('karte-zusammenfassung')).toHaveText(
      '1 Host mit Problemen · 1 ohne Problem · 1 fehlt in Zabbix',
    );
    // every host stays on the screen
    const v = page.viewportSize()!;
    for (const i of [0, 1, 2]) {
      const b = (await k.nth(i).boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(v.width);
    }
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: `test-results/zabbix-karte-${ausrichtung}.png` });
  });
});

test.describe('Zabbix-WAN', () => {
  let ausrichtung: Ausrichtung;
  test.beforeEach(({ page: _page }, info) => {
    ausrichtung = info.project.name as Ausrichtung;
  });

  const firewall = (name: string, standort: string, unten: boolean) => ({
    name,
    standort,
    leitungen: [
      {
        name: 'wan1',
        beschreibung: 'Leitung 1',
        oben: true,
        ein: 4.12e8,
        aus: 9.6e7,
        bandbreite: 1e9,
      },
      {
        name: 'wan2',
        beschreibung: 'Leitung 2',
        oben: !unten,
        ein: 1.5e8,
        aus: 2e7,
        bandbreite: 2e8,
      },
    ],
    pruefungen: [
      {
        name: 'Internet',
        leitungen: [
          { name: 'wan1', lebt: true, latenz: 12, jitter: 1, verlust: 0 },
          { name: 'wan2', lebt: !unten, latenz: unten ? null : 20, jitter: null, verlust: null },
        ],
      },
      {
        name: 'Rechenzentrum',
        leitungen: [{ name: 'wan1', lebt: true, latenz: 48, jitter: 9, verlust: 2 }],
      },
    ],
  });

  test('Leitungen mit Zustand und Verkehr, Prüfungen mit Urteil, Zusammenfassung', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(ausrichtung);
    m.playlists[0]!.folien = [{ ...folie, ansicht: 'wan' }];
    const d = live(um('09:59'));
    d.quellen[QUELLE]!.stand!.wan = [firewall('Firewall A', 'Standort A', true)];
    await page.route('**/api/live', (route) => route.fulfill({ json: d }));
    z.manifest = m;
    await page.clock.install({ time: um('10:00') });
    await page.goto('/');
    const s = page.getByTestId('zabbix-wan');
    await expect(s.getByRole('heading', { name: 'Internet und WAN' })).toBeVisible();
    await expect(page.getByTestId('zabbix-stand')).toHaveText('Stand 09:59 Uhr');
    const l = page.getByTestId('wan-leitung');
    await expect(l).toHaveCount(2);
    await expect(l.nth(0)).toContainText('Leitung 1 (wan1)');
    await expect(l.nth(0)).toContainText('Oben');
    await expect(l.nth(0)).toContainText('↓ 412 Mbit/s · 41 %');
    await expect(l.nth(1)).toContainText('Unten');
    const p = page.getByTestId('wan-pruefung');
    await expect(p.nth(0)).toContainText('Gut');
    await expect(p.nth(0)).toContainText('1 von 2 Leitungen antworten');
    await expect(p.nth(1)).toContainText('Erhöht');
    await expect(page.getByTestId('wan-zusammenfassung')).toHaveText(
      '1 von 2 Leitungen unten · 1 Prüfung mit erhöhten Werten',
    );
    // one firewall: no extra heading with its name
    await expect(s.getByRole('heading', { name: 'Firewall A · Standort A' })).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: `test-results/zabbix-wan-${ausrichtung}.png` });
  });

  test('mehrere Firewalls mit Namen, nichts ragt über den Rand; ohne Daten ein Hinweis', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(ausrichtung);
    m.playlists[0]!.folien = [{ ...folie, ansicht: 'wan', titel: 'WAN' }];
    let d = live(um('09:59'));
    d.quellen[QUELLE]!.stand!.wan = [
      firewall('Firewall A', 'Standort A', false),
      firewall('Firewall B', 'Standort B', true),
    ];
    await page.route('**/api/live', (route) => route.fulfill({ json: d }));
    z.manifest = m;
    await page.clock.install({ time: um('10:00') });
    await page.goto('/');
    const s = page.getByTestId('zabbix-wan');
    await expect(s.getByRole('heading', { name: 'Firewall B · Standort B' })).toBeVisible();
    const v = page.viewportSize()!;
    for (const e of await page.getByTestId('wan-leitung').all()) {
      const b = (await e.boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(v.width);
      expect(b.y + b.height).toBeLessThanOrEqual(v.height);
    }
    await page.screenshot({ path: `test-results/zabbix-wan-zwei-${ausrichtung}.png` });

    // no firewall with SD-WAN
    d = live(um('09:59'));
    d.quellen[QUELLE]!.stand!.wan = [];
    await page.clock.runFor(31_000);
    await expect(page.getByTestId('zabbix-hinweis')).toHaveText(
      'Zabbix meldet keine Firewall mit SD-WAN-Prüfungen.',
    );
  });
});

test.describe('Zabbix-Firewalls', () => {
  let ausrichtung: Ausrichtung;
  test.beforeEach(({ page: _page }, info) => {
    ausrichtung = info.project.name as Ausrichtung;
  });

  const fw = (name: string, o: Record<string, unknown> = {}) => ({
    name,
    standort: 'Standort A',
    grad: -1,
    cpu: 23,
    speicher: 61,
    platte: 40,
    sitzungen: 48210,
    laufzeit: 41 * 86_400,
    ha: { modus: 'aktiv-passiv', mitglieder: 2, synchron: 2 },
    ...o,
  });

  test('Zustand als Wort, Auslastung mit Wort ab 80 %, Probleme zuerst, nichts ragt heraus', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(ausrichtung);
    m.playlists[0]!.folien = [{ ...folie, ansicht: 'firewalls' }];
    const d = live(um('09:59'));
    d.quellen[QUELLE]!.stand!.firewalls = [
      fw('Firewall A'),
      fw('Firewall B', {
        standort: 'Standort B',
        grad: 4,
        cpu: 86,
        speicher: 92,
        laufzeit: 7800,
        ha: { modus: 'aktiv-passiv', mitglieder: 2, synchron: 1 },
      }),
      fw('Firewall C', { grad: null, cpu: null, ha: null }),
      fw('Firewall D'),
      fw('Firewall E'),
    ] as never;
    await page.route('**/api/live', (route) => route.fulfill({ json: d }));
    z.manifest = m;
    await page.clock.install({ time: um('10:00') });
    await page.goto('/');
    const s = page.getByTestId('zabbix-firewalls');
    await expect(s.getByRole('heading', { name: 'Firewalls', level: 2 })).toBeVisible();
    const k = page.getByTestId('firewall-karte');
    await expect(k).toHaveCount(4);
    await expect(k.nth(0)).toContainText('Firewall B · Standort B');
    await expect(k.nth(0)).toContainText('Hoch');
    await expect(k.nth(0)).toContainText('86 % · hoch');
    await expect(k.nth(0)).toContainText('92 % · kritisch');
    await expect(k.nth(0)).toContainText('HA aktiv-passiv · 1 von 2 nicht synchron');
    await expect(k.nth(0)).toContainText('Neu gestartet um 07:49 Uhr');
    // without data right after the problems: it may be down
    await expect(k.nth(1)).toContainText('Firewall C');
    await expect(k.nth(1)).toContainText('Keine Daten');
    await expect(k.nth(2)).toContainText('Kein Problem');
    await expect(s).toContainText('+1 weitere Firewall');
    await expect(page.getByTestId('firewalls-zusammenfassung')).toHaveText(
      '5 Firewalls · 1 mit Problemen · 1 HA nicht synchron',
    );
    const v = page.viewportSize()!;
    for (const e of await k.all()) {
      const b = (await e.boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(v.width);
      expect(b.y + b.height).toBeLessThanOrEqual(v.height);
    }
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: `test-results/zabbix-firewalls-${ausrichtung}.png` });
  });
});

test.describe('Zabbix-WLAN', () => {
  let ausrichtung: Ausrichtung;
  test.beforeEach(({ page: _page }, info) => {
    ausrichtung = info.project.name as Ausrichtung;
  });

  test('drei Kacheln, Tabelle je Standort mit Auffälligem; nichts ragt heraus', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(ausrichtung);
    m.playlists[0]!.folien = [{ ...folie, ansicht: 'wlan' }];
    const d = live(um('09:59'));
    const st = (
      name: string,
      online: number,
      gesamt: number,
      geraete: number,
      ein: number,
      auffaellig: { name: string; grund: string; art?: string; wert?: number }[] = [],
    ) => ({
      name,
      online,
      gesamt,
      unbekannt: 0,
      geraete,
      ein,
      aus: ein / 4,
      auffaellig,
      auffaelligAnzahl: auffaellig.length,
    });
    d.quellen[QUELLE]!.stand!.wlan = {
      standorte: [
        st('Standort B', 12, 12, 141, 6.1e7),
        st('Standort A', 19, 20, 388, 1.42e8, [
          { name: 'AP 2.14', grund: 'unten' },
          { name: 'AP 3.07', grund: 'hoch', art: 'cpu', wert: 84 },
        ]),
        st('Standort C', 8, 9, 61, 3.3e7, [{ name: 'AP 1.03', grund: 'firmware' }]),
        st('Standort D', 4, 4, 22, 1.2e7),
        st('Standort E', 6, 6, 0, 0),
      ] as never,
      unten: [
        { name: 'AP 2.14', standort: 'Standort A', grund: 'unten' },
        { name: 'AP 1.03', standort: 'Standort C', grund: 'firmware' },
      ],
      online: 49,
      gesamt: 51,
      geraete: 612,
      ein: 2.48e8,
      aus: 6.1e7,
    };
    await page.route('**/api/live', (route) => route.fulfill({ json: d }));
    z.manifest = m;
    await page.clock.install({ time: um('10:00') });
    await page.goto('/');
    const s = page.getByTestId('zabbix-wlan');
    await expect(s.getByRole('heading', { name: 'WLAN', level: 2 })).toBeVisible();
    const k = page.getByTestId('wlan-kachel');
    await expect(k).toHaveCount(3);
    await expect(k.nth(0)).toContainText('49 von 51');
    await expect(k.nth(0)).toContainText('2 Access Points unten');
    await expect(k.nth(1)).toContainText('612');
    await expect(k.nth(2)).toContainText('↓ 248 Mbit/s');
    const r = page.getByTestId('wlan-standort');
    await expect(r).toHaveCount(5);
    await expect(r.nth(0)).toContainText('Standort A');
    await expect(r.nth(0)).toContainText('AP 2.14 unten · +1 weitere');
    await expect(r.nth(1)).toContainText('AP 1.03 lädt Firmware');
    await expect(s.getByRole('columnheader', { name: 'Verkehr ↓' })).toBeAttached();
    const v = page.viewportSize()!;
    for (const e of await r.all()) {
      const b = (await e.boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(v.width);
      expect(b.y + b.height).toBeLessThanOrEqual(v.height);
    }
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: `test-results/zabbix-wlan-${ausrichtung}.png` });
  });
  test('wenige Standorte: Verlauf der Geräte und meiste Geräte darunter (0.125.0)', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(ausrichtung);
    m.playlists[0]!.folien = [{ ...folie, ansicht: 'wlan' }];
    const d = live(um('09:59'));
    const jetztS = Math.floor(um('09:59') / 1000);
    // one point every 5 minutes over 24 hours: low at night, high in the morning
    const verlauf: [number, number][] = Array.from({ length: 288 }, (_, i) => {
      const h = i / 12;
      return [jetztS - (287 - i) * 300, Math.round(40 + 500 * Math.max(0, Math.sin((h - 9) / 4)))];
    });
    d.quellen[QUELLE]!.stand!.wlan = {
      standorte: [
        {
          name: 'Standort A',
          online: 15,
          gesamt: 16,
          unbekannt: 0,
          geraete: 112,
          ein: 5.6e6,
          aus: 2e6,
          auffaellig: [{ name: 'AP16', grund: 'unten' }],
          auffaelligAnzahl: 1,
        },
        {
          name: 'Standort B',
          online: 72,
          gesamt: 72,
          unbekannt: 0,
          geraete: 297,
          ein: 2.3e7,
          aus: 5e6,
          auffaellig: [],
          auffaelligAnzahl: 0,
        },
        {
          name: 'Standort C',
          online: 14,
          gesamt: 14,
          unbekannt: 0,
          geraete: 18,
          ein: 2e4,
          aus: 1e4,
          auffaellig: [],
          auffaelligAnzahl: 0,
        },
      ] as never,
      unten: [{ name: 'AP16', standort: 'Standort A', grund: 'unten' }],
      online: 101,
      gesamt: 102,
      geraete: 427,
      ein: 2.87e7,
      aus: 5.77e7,
      top: [
        { name: 'AP07', standort: 'Standort B', geraete: 31, ein: 3.1e6, aus: 1e6 },
        { name: 'AP12', standort: 'Standort B', geraete: 27, ein: 1.8e6, aus: 1e6 },
        { name: 'AP03', standort: 'Standort A', geraete: 24, ein: 2.2e6, aus: 1e6 },
        { name: 'AP41', standort: 'Standort B', geraete: 22, ein: 9e5, aus: 1e5 },
        { name: 'AP01', standort: 'Standort C', geraete: 12, ein: 1.2e4, aus: 1e3 },
      ],
      verlauf,
    } as never;
    await page.route('**/api/live', (route) => route.fulfill({ json: d }));
    z.manifest = m;
    await page.clock.install({ time: um('10:00') });
    await page.goto('/');
    const x = page.getByTestId('wlan-extra');
    await expect(x).toBeVisible();
    await expect(x).toContainText('Verbundene Geräte, 24 Std.');
    await expect(x).toContainText('Höchstwert');
    await expect(x.getByRole('img')).toHaveAttribute(
      'aria-label',
      /Verbundene Geräte der letzten 24 Stunden/,
    );
    await expect(page.getByTestId('wlan-top')).toHaveCount(5);
    await expect(page.getByTestId('wlan-top').first()).toContainText('AP07');
    const v = page.viewportSize()!;
    for (const e of [x, ...(await page.getByTestId('wlan-top').all())]) {
      const b = (await e.boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(v.width);
      expect(b.y + b.height).toBeLessThanOrEqual(v.height);
    }
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: `test-results/zabbix-wlan-extra-${ausrichtung}.png` });
  });
});

test.describe('Zabbix-Host-Gruppen und -Engpässe', () => {
  let ausrichtung: Ausrichtung;
  test.beforeEach(({ page: _page }, info) => {
    ausrichtung = info.project.name as Ausrichtung;
  });

  test('Host-Gruppen: Probleme zuerst, Schweregrade in Worten, nichts ragt heraus', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(ausrichtung);
    m.playlists[0]!.folien = [{ ...folie, ansicht: 'gruppen' }];
    const d = live(um('09:59'));
    const g = (id: string, name: string, hosts: number, ok: number, schwere: number[]) => ({
      id,
      name,
      hosts,
      ok,
      schwere,
    });
    d.quellen[QUELLE]!.stand!.gruppen = [
      g('1', 'Drucker', 24, 24, [0, 0, 0, 0, 0, 0]),
      g('2', 'Server', 45, 42, [0, 0, 0, 0, 2, 1]),
      g('3', 'Netzwerk', 18, 16, [0, 0, 0, 0, 2, 0]),
      g('4', 'Speicher', 6, 5, [0, 0, 1, 0, 0, 0]),
      g('5', 'Telefonie', 12, 12, [0, 0, 0, 0, 0, 0]),
      g('6', 'Bildschirme', 18, 18, [0, 0, 0, 0, 0, 0]),
    ];
    await page.route('**/api/live', (route) => route.fulfill({ json: d }));
    z.manifest = m;
    await page.clock.install({ time: um('10:00') });
    await page.goto('/');
    const s = page.getByTestId('zabbix-gruppen');
    await expect(s.getByRole('heading', { name: 'Host-Gruppen', level: 2 })).toBeVisible();
    const r = page.getByTestId('gruppe-zeile');
    await expect(r).toHaveCount(6);
    await expect(r.nth(0)).toContainText('Server');
    await expect(r.nth(0)).toContainText('Katastrophe · 1, Hoch · 2');
    await expect(r.nth(0)).toContainText('42 von 45 ohne Problem');
    await expect(r.nth(5)).toContainText('Kein Problem');
    await expect(page.getByTestId('gruppen-zusammenfassung')).toHaveText(
      '6 Gruppen · 3 mit Problemen',
    );
    const v = page.viewportSize()!;
    for (const e of await r.all()) {
      const b = (await e.boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(v.width);
      expect(b.y + b.height).toBeLessThanOrEqual(v.height);
    }
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: `test-results/zabbix-gruppen-${ausrichtung}.png` });
  });

  test('Engpässe: drei Spalten mit fünf Hosts, Wörter ab 80 %, Auswahl der Folie', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(ausrichtung);
    m.playlists[0]!.folien = [{ ...folie, ansicht: 'engpaesse', gruppen: ['7', '3'] }];
    const d = live(um('09:59'));
    const zeilen = (werte: number[], fs?: string[]) =>
      werte.map((wert, i) => ({
        host: `Server ${String.fromCharCode(65 + i)}`,
        wert,
        ...(fs ? { fs: fs[i]! } : {}),
      }));
    d.quellen[QUELLE]!.stand!.engpaesse = {
      '3,7': {
        cpu: zeilen([94, 81, 63, 48, 35]),
        speicher: zeilen([88, 76, 71, 65, 52]),
        platte: zeilen([97, 91, 79, 66, 58], ['D:', '/var', 'C:', '/', 'C:']) as never,
      },
    };
    await page.route('**/api/live', (route) => route.fulfill({ json: d }));
    z.manifest = m;
    await page.clock.install({ time: um('10:00') });
    await page.goto('/');
    const s = page.getByTestId('zabbix-engpaesse');
    await expect(s.getByRole('heading', { name: 'Engpässe', level: 2 })).toBeVisible();
    const sp = page.getByTestId('engpass-spalte');
    await expect(sp).toHaveCount(3);
    await expect(sp.nth(0).getByRole('listitem')).toHaveCount(5);
    await expect(sp.nth(0)).toContainText('94 % · kritisch');
    await expect(sp.nth(0)).toContainText('81 % · hoch');
    await expect(sp.nth(2)).toContainText('Server A · D:');
    const v = page.viewportSize()!;
    for (const e of await sp.all()) {
      const b = (await e.boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(v.width);
      expect(b.y + b.height).toBeLessThanOrEqual(v.height);
    }
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: `test-results/zabbix-engpaesse-${ausrichtung}.png` });
  });
});

test.describe('Zabbix-Standorte', () => {
  let ausrichtung: Ausrichtung;
  test.beforeEach(({ page: _page }, info) => {
    ausrichtung = info.project.name as Ausrichtung;
  });

  test('Verbindungen je Paar, Ausfälle zuerst, Zustand als Wort, nichts ragt heraus', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(ausrichtung);
    m.playlists[0]!.folien = [
      {
        ...folie,
        ansicht: 'standorte',
        zuordnung: [{ firewall: 'FW B', tunnel: 'tunnel-x', ziel: 'Standort C' }],
      },
    ];
    const t = (firewall: string, standort: string, tunnel: string, oben: boolean | null) => ({
      firewall,
      standort,
      tunnel,
      oben,
    });
    const d = live(um('09:59'));
    d.quellen[QUELLE]!.stand!.standorte = {
      orte: ['Standort A', 'Standort B', 'Standort C', 'Standort D'],
      tunnel: [
        t('FW A', 'Standort A', 'zu-standort-b', true),
        t('FW B', 'Standort B', 'zu-standort-a', false),
        t('FW A', 'Standort A', 'zu-standort-c', false),
        t('FW B', 'Standort B', 'tunnel-x', true),
        t('FW D', 'Standort D', 'zu-standort-a', true),
        t('FW D', 'Standort D', 'zu-standort-b', null),
      ],
    };
    await page.route('**/api/live', (route) => route.fulfill({ json: d }));
    z.manifest = m;
    await page.clock.install({ time: um('10:00') });
    await page.goto('/');
    const s = page.getByTestId('zabbix-standorte');
    await expect(s.getByRole('heading', { name: 'Standort-Verbindungen', level: 2 })).toBeVisible();
    const r = page.getByTestId('verbindung-zeile');
    await expect(r).toHaveCount(5);
    await expect(r.nth(0)).toContainText('Standort A ↔ Standort C');
    await expect(r.nth(0)).toContainText('Unten');
    await expect(r.nth(1)).toContainText('Eingeschränkt');
    await expect(r.nth(2)).toContainText('Keine Daten');
    await expect(page.getByTestId('standorte-zusammenfassung')).toHaveText(
      '5 Verbindungen · 1 unten · 1 eingeschränkt',
    );
    const v = page.viewportSize()!;
    for (const e of await r.all()) {
      const b = (await e.boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(v.width);
      expect(b.y + b.height).toBeLessThanOrEqual(v.height);
    }
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: `test-results/zabbix-standorte-${ausrichtung}.png` });
  });
  test('wenige Verbindungen: Unterbrechungen und Verkehr der letzten 24 Stunden (0.125.0)', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(ausrichtung);
    m.playlists[0]!.folien = [{ ...folie, ansicht: 'standorte' }];
    const ruhig = Array.from({ length: 24 }, () => 0);
    const gestoert = ruhig.map((_, i) => (i === 6 ? 8 : i === 7 ? 6 : 0));
    const verkehr = (f: number) =>
      Array.from({ length: 24 }, (_, i) => (i >= 12 ? 4e6 * f : 2e5 * f));
    const d = live(um('09:59'));
    d.quellen[QUELLE]!.stand!.standorte = {
      orte: ['Standort A', 'Standort B', 'Standort C'],
      stundenAb: new Date(um('09:59') - 23 * 3600_000).toISOString(),
      tunnel: [
        {
          firewall: 'FW A',
          standort: 'Standort A',
          tunnel: 'zu-standort-b',
          oben: true,
          stunden: ruhig,
          schnittstelle: 'zu-standort-b',
        },
        {
          firewall: 'FW B',
          standort: 'Standort B',
          tunnel: 'zu-standort-a',
          oben: true,
          stunden: ruhig,
        },
        {
          firewall: 'FW B',
          standort: 'Standort B',
          tunnel: 'zu-standort-c',
          oben: true,
          stunden: gestoert,
          schnittstelle: 'zu-standort-c',
        },
        {
          firewall: 'FW C',
          standort: 'Standort C',
          tunnel: 'zu-standort-b',
          oben: true,
          stunden: gestoert,
        },
      ],
      schnittstellen: [
        {
          firewall: 'FW A',
          name: 'zu-standort-b',
          ein: 4.2e6,
          aus: 1.1e6,
          verlaufEin: verkehr(1),
          verlaufAus: verkehr(0.3),
        },
        {
          firewall: 'FW B',
          name: 'zu-standort-c',
          ein: 2e4,
          aus: 3.5e4,
          verlaufEin: verkehr(0.01),
          verlaufAus: verkehr(0.02),
        },
      ],
    } as never;
    await page.route('**/api/live', (route) => route.fulfill({ json: d }));
    z.manifest = m;
    await page.clock.install({ time: um('10:00') });
    await page.goto('/');
    const k = page.getByTestId('verbindung-karte');
    await expect(k).toHaveCount(2);
    await expect(k.nth(0)).toContainText('Standort A ↔ Standort B');
    await expect(k.nth(0)).toContainText('keine');
    await expect(k.nth(1)).toContainText('1 · 14 Min.');
    await expect(k.nth(0)).toContainText('↓ 4,2 Mbit/s');
    await expect(k.nth(1).getByRole('img').first()).toHaveAttribute('aria-label', /Stunde 7 unten/);
    const v = page.viewportSize()!;
    for (const e of await k.all()) {
      const b = (await e.boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(v.width);
      expect(b.y + b.height).toBeLessThanOrEqual(v.height);
    }
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: `test-results/zabbix-standorte-karten-${ausrichtung}.png` });
  });

  test('7 Tage vom Server ab 0.133.0: Band mit Tagesgrenzen, Tagesnamen, Verkehr der Woche', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(ausrichtung);
    m.playlists[0]!.folien = [{ ...folie, ansicht: 'standorte' }];
    const ruhig = Array.from({ length: 168 }, () => 0);
    // Wednesday night two hours down on one side
    const gestoert = ruhig.map((_, i) => (i === 60 ? 20 : i === 61 ? 40 : 0));
    const verkehr = (f: number) =>
      Array.from({ length: 168 }, (_, i) => (i % 24 >= 8 && i % 24 <= 18 ? 4e6 * f : 3e5 * f));
    const ab = Math.floor(um('09:59') / 3_600_000) * 3_600_000 - 167 * 3_600_000;
    const d = live(um('09:59'));
    d.quellen[QUELLE]!.stand!.standorte = {
      orte: ['Standort A', 'Standort B', 'Standort C'],
      stundenAb: new Date(ab + 144 * 3_600_000).toISOString(),
      wocheAb: new Date(ab).toISOString(),
      tunnel: [
        {
          firewall: 'FW A',
          standort: 'Standort A',
          tunnel: 'zu-standort-b',
          oben: true,
          stunden: ruhig.slice(-24),
          woche: ruhig,
          schnittstelle: 'zu-standort-b',
        },
        {
          firewall: 'FW B',
          standort: 'Standort B',
          tunnel: 'zu-standort-a',
          oben: true,
          stunden: ruhig.slice(-24),
          woche: ruhig,
        },
        {
          firewall: 'FW B',
          standort: 'Standort B',
          tunnel: 'zu-standort-c',
          oben: true,
          stunden: gestoert.slice(-24),
          woche: gestoert,
          schnittstelle: 'zu-standort-c',
        },
        {
          firewall: 'FW C',
          standort: 'Standort C',
          tunnel: 'zu-standort-b',
          oben: true,
          stunden: gestoert.slice(-24),
          woche: gestoert,
        },
      ],
      schnittstellen: [
        {
          firewall: 'FW A',
          name: 'zu-standort-b',
          ein: 4.2e6,
          aus: 1.1e6,
          verlaufEin: verkehr(1).slice(-24),
          verlaufAus: verkehr(0.3).slice(-24),
          wocheEin: verkehr(1),
          wocheAus: verkehr(0.3),
        },
        {
          firewall: 'FW B',
          name: 'zu-standort-c',
          ein: 2e4,
          aus: 3.5e4,
          verlaufEin: verkehr(0.01).slice(-24),
          verlaufAus: verkehr(0.02).slice(-24),
          wocheEin: verkehr(0.01),
          wocheAus: verkehr(0.02),
        },
      ],
    } as never;
    await page.route('**/api/live', (route) => route.fulfill({ json: d }));
    z.manifest = m;
    await page.clock.install({ time: um('10:00') });
    await page.goto('/');
    const k = page.getByTestId('verbindung-karte');
    await expect(k).toHaveCount(2);
    await expect(k.nth(0)).toContainText('Unterbrechungen, 7 Tage');
    await expect(k.nth(0)).toContainText('Datenverkehr, 7 Tage');
    // per hour the longest outage counts: 20 + 40 minutes
    await expect(k.nth(1)).toContainText('1 · 1 Std.');
    await expect(k.nth(0).locator('.achse.tage span').last()).toHaveText('Heute');
    await expect(k.nth(1).getByRole('img').first()).toHaveAttribute(
      'aria-label',
      /^Letzte 7 Tage: \S+ \d+ Uhr, 2 Std\. unten$/,
    );
    await expect(k.nth(0).locator('.stunde')).toHaveCount(168);
    await expect(k.nth(0).locator('.achse.tage span').first()).toBeVisible();
    const v = page.viewportSize()!;
    for (const e of await k.all()) {
      const b = (await e.boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(v.width);
      expect(b.y + b.height).toBeLessThanOrEqual(v.height);
    }
    // day names stay inside the card
    for (const n of await k.nth(0).locator('.achse.tage span').all()) {
      const b = (await n.boundingBox())!;
      const kb = (await k.nth(0).boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(kb.x);
      expect(b.x + b.width).toBeLessThanOrEqual(kb.x + kb.width);
    }
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: `test-results/zabbix-standorte-woche-${ausrichtung}.png` });
  });
});

test.describe('Zabbix-Netzwerk (0.127.0)', () => {
  let ausrichtung: Ausrichtung;
  test.beforeEach(({ page: _page }, info) => {
    ausrichtung = info.project.name as Ausrichtung;
  });
  test(`Kacheln, Uplink je Standort, Ports und Fehler; nichts ragt heraus`, async ({ page }) => {
    const z = await agent(page, ausrichtung);
    const m = manifest(ausrichtung);
    m.playlists[0]!.folien = [{ ...folie, ansicht: 'netz', gruppen: ['5'] }];
    const d = live(um('09:59'));
    const port = (geraet: string, p: string, prozent: number) => ({ geraet, port: p, prozent });
    d.quellen[QUELLE]!.stand!.netz = {
      '5': {
        geraete: 40,
        erreichbar: 39,
        ohneDaten: 0,
        unten: [{ name: 'Switch A 2.OG', standort: 'Standort A' }],
        standorte: [
          {
            name: 'Standort A',
            geraete: 16,
            erreichbar: 15,
            unten: ['Switch A 2.OG'],
            uplink: { ...port('Core-Switch A', 'Uplink 1', 62), speed: 1e10 },
          },
          {
            name: 'Standort B',
            geraete: 18,
            erreichbar: 18,
            unten: [],
            uplink: { ...port('Core-Switch B', 'Uplink 1', 83), speed: 1e10 },
          },
          { name: 'Standort C', geraete: 6, erreichbar: 6, unten: [], uplink: null },
        ],
        ports: [
          port('Core-Switch B', 'Uplink 1', 83),
          port('Switch B 1.OG', 'Port 48', 74),
          port('Core-Switch A', 'Uplink 1', 62),
          port('Switch A EG', 'Port 24', 41),
          port('Switch C', 'Uplink WAN', 12),
        ],
        fehler: {
          anzahl: 3,
          liste: [
            { geraet: 'Switch B 1.OG', port: 'Port 12' },
            { geraet: 'Switch A EG', port: 'Port 3' },
            { geraet: 'Switch A EG', port: 'Port 7' },
          ],
        },
        betrieb: { oben: 1214, gesamt: 1680 },
      },
    };
    await page.route('**/api/live', (route) => route.fulfill({ json: d }));
    z.manifest = m;
    await page.clock.install({ time: um('10:00') });
    await page.goto('/');
    const s = page.getByTestId('zabbix-netz');
    await expect(s.getByRole('heading', { name: 'Netzwerk', level: 2 })).toBeVisible();
    const k = page.getByTestId('netz-kachel');
    await expect(k).toHaveCount(4);
    await expect(k.nth(0)).toContainText('39 von 40');
    await expect(k.nth(0)).toContainText('1 Gerät nicht erreichbar');
    await expect(k.nth(1)).toContainText('83 %');
    await expect(k.nth(1)).toContainText('Core-Switch B · Uplink 1');
    await expect(k.nth(3)).toContainText('von 1.680 · 72 %');
    const r = page.getByTestId('netz-standort');
    await expect(r).toHaveCount(3);
    await expect(r.nth(0)).toContainText('Switch A 2.OG nicht erreichbar');
    await expect(r.nth(1)).toContainText('83 % · hoch · 10 Gbit/s');
    await expect(r.nth(2)).toContainText('–');
    await expect(page.getByTestId('netz-port')).toHaveCount(5);
    await expect(page.getByTestId('netz-fehler')).toHaveText(
      'Fehler: Switch B 1.OG Port 12 · Switch A EG Port 3, Port 7',
    );
    const v = page.viewportSize()!;
    for (const e of [...(await r.all()), ...(await page.getByTestId('netz-port').all())]) {
      const b = (await e.boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(v.width);
      expect(b.y + b.height).toBeLessThanOrEqual(v.height);
    }
    const leg = (await s.locator('.legende').boundingBox())!;
    expect(leg.y + leg.height).toBeLessThanOrEqual(v.height);
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: `test-results/zabbix-netz-${ausrichtung}.png` });
  });
});
