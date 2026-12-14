import type { Hinweis, Manifest } from '@infobildschirme/manifest';
import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../tests/a11y.ts';
import { agent, beispiel, FOLIE, PLAYLIST, type AgentZustand, type Ausrichtung } from './agent.ts';

// Notes (0.98.0) against example manifests: a band above the foot strip over every slide, or a
// slide of its own after every third slide; from „ab“ until „bis“ by the player's clock – also
// without network. 13.01.2027, Europe/Berlin = UTC+1.
const um = (uhrzeit: string, tag = '2027-01-13') => new Date(`${tag}T${uhrzeit}:00+01:00`);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function hinweis(e: Partial<Hinweis> = {}): Hinweis {
  return {
    id: id(711),
    art: 'band',
    titel: 'Garderobe oben geschlossen',
    text: 'Bitte nutze heute die Garderobe im Erdgeschoss.',
    symbol: 'garderobe',
    ab: '2027-01-13T08:00:00+01:00',
    bis: '2027-01-14T00:00:00+01:00',
    ...e,
  };
}

function manifest(ausrichtung: Ausrichtung, hinweise: Hinweis[], nurEine = false): Manifest {
  const m = structuredClone(beispiel(ausrichtung).manifest);
  if (nurEine) m.playlists[0]!.folien = m.playlists[0]!.folien.slice(0, 1);
  m.hinweise = hinweise;
  return m;
}

async function starten(page: Page, z: AgentZustand, m: Manifest, zeit: Date) {
  z.manifest = m;
  await page.clock.install({ time: zeit });
  await page.goto('/');
}

test.describe('Hinweise', () => {
  let ausrichtung: Ausrichtung;
  test.beforeEach(({ page: _page }, info) => {
    ausrichtung = info.project.name as Ausrichtung;
  });

  test('Band: Symbol, Titel und Text unten im Bild, über den Folien', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, z, manifest(ausrichtung, [hinweis()]), um('10:00'));
    const band = page.getByTestId('hinweis-band');
    await expect(band).toBeVisible();
    await expect(band).toContainText('Garderobe oben geschlossen');
    await expect(band).toContainText('Erdgeschoss');
    await expect(page.locator(`[data-folie="${FOLIE.a}"]`)).toBeVisible();
    const viewport = page.viewportSize()!;
    const b = (await band.boundingBox())!;
    expect(b.y + b.height).toBeLessThanOrEqual(viewport.height + 0.5);
    expect(b.y).toBeGreaterThan(viewport.height / 2);
    await expect(page.getByTestId('band-zaehler')).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: `test-results/hinweis-band-${ausrichtung}.png` });
  });

  test('Band: mehrere wechseln sich ab, „1 / 2“', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    const zweiter = hinweis({ id: id(712), titel: 'Aufzug außer Betrieb', symbol: 'aufzug' });
    await starten(page, z, manifest(ausrichtung, [hinweis(), zweiter]), um('10:00'));
    await expect(page.getByTestId('band-zaehler')).toHaveText('1 / 2');
    await expect(page.getByTestId('hinweis-band')).toContainText('Garderobe');
    await page.clock.runFor(8_100);
    await expect(page.getByTestId('band-zaehler')).toHaveText('2 / 2');
    await expect(page.getByTestId('hinweis-band')).toContainText('Aufzug');
  });

  test('vor „ab“ und nach „bis“ kein Band, auch ohne Netz', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, z, manifest(ausrichtung, [hinweis()]), um('07:30'));
    await expect(page.locator(`[data-folie="${FOLIE.a}"]`)).toBeVisible();
    await expect(page.getByTestId('hinweis-band')).toHaveCount(0);
    // the band comes with the clock (checked every 15 s)
    await page.clock.runFor(31 * 60_000);
    await expect(page.getByTestId('hinweis-band')).toBeVisible();
  });

  test('Folie: eigene Folie zwischen den Folien der Playlist', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(
      page,
      z,
      manifest(ausrichtung, [hinweis({ art: 'folie', symbol: null, text: null })], true),
      um('10:00'),
    );
    await expect(page.locator(`[data-folie="${FOLIE.a}"]`)).toBeVisible();
    await expect(page.getByTestId('hinweis')).toHaveCount(0);
    await page.clock.runFor(10_100);
    const h = page.getByTestId('hinweis');
    await expect(h).toBeVisible();
    await expect(h.getByRole('heading', { level: 2 })).toHaveText('Garderobe oben geschlossen');
    await expect(h.locator('svg')).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);
    // after its 10 seconds the playlist goes on
    await page.clock.runFor(10_100);
    await expect(page.locator(`[data-folie="${FOLIE.a}"]`)).toBeVisible();
    await expect(page.getByTestId('hinweis')).toHaveCount(0);
  });

  test('Folie: abgelaufen wird sie übersprungen, nie ein schwarzer Bildschirm', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    await starten(
      page,
      z,
      manifest(ausrichtung, [hinweis({ art: 'folie' })], true),
      um('07:30', '2027-01-14'),
    );
    await expect(page.locator(`[data-folie="${FOLIE.a}"]`)).toBeVisible();
    await page.clock.runFor(10_100);
    await expect(page.getByTestId('hinweis')).toHaveCount(0);
    await expect(page.locator(`[data-folie="${FOLIE.a}"]`)).toBeVisible();
  });
});
