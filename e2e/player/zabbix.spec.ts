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
    // the agent keeps the last answer; without new ones the figures grow old
    await page.clock.runFor(6 * 60_000);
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
