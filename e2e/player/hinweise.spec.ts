import type { HinweisFolie, Manifest } from '@infobildschirme/manifest';
import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../tests/a11y.ts';
import { agent, beispiel, PLAYLIST, type AgentZustand, type Ausrichtung } from './agent.ts';

// „Hinweis“ (0.76.0) against example manifests: symbol, title and text; gone after „gilt bis“
// (local date of the screen), also without network. 13.01.2027, Europe/Berlin = UTC+1.
const um = (uhrzeit: string, tag = '2027-01-13') => new Date(`${tag}T${uhrzeit}:00+01:00`);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function folie(e: Partial<HinweisFolie> = {}): HinweisFolie {
  return {
    id: id(711),
    art: 'vorlage',
    vorlage: 'hinweis',
    dauer_ms: 10_000,
    titel: 'Garderobe oben geschlossen',
    text: 'Bitte nutze heute die Garderobe im Erdgeschoss.',
    symbol: 'garderobe',
    bis: '2027-01-13',
    ...e,
  };
}

function manifest(ausrichtung: Ausrichtung, f: HinweisFolie): Manifest {
  const m = structuredClone(beispiel(ausrichtung).manifest);
  m.playlists = [{ id: PLAYLIST, name: 'Foyer', folien: [f] }];
  delete m.spielplan;
  return m;
}

async function starten(page: Page, z: AgentZustand, m: Manifest, zeit: Date) {
  z.manifest = m;
  await page.clock.install({ time: zeit });
  await page.goto('/');
}

test.describe('Hinweis', () => {
  let ausrichtung: Ausrichtung;
  test.beforeEach(({ page: _page }, info) => {
    ausrichtung = info.project.name as Ausrichtung;
  });

  test('zeigt Symbol, Titel und Text im Bildschirm', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, z, manifest(ausrichtung, folie()), um('21:30'));
    const h = page.getByTestId('hinweis');
    await expect(h).toBeVisible();
    await expect(h.getByRole('heading', { level: 2 })).toHaveText('Garderobe oben geschlossen');
    await expect(h).toContainText('Erdgeschoss');
    const viewport = page.viewportSize()!;
    for (const teil of [h.locator('svg').first(), h.getByRole('heading'), h.locator('p')]) {
      const b = (await teil.boundingBox())!;
      expect(b.y + b.height).toBeLessThanOrEqual(viewport.height);
      expect(b.x + b.width).toBeLessThanOrEqual(viewport.width + 0.5);
    }
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: `test-results/hinweis-${ausrichtung}.png` });
  });

  test('nach „gilt bis“ verschwindet der Hinweis, nie ein schwarzer Bildschirm', async ({
    page,
  }) => {
    const z = await agent(page, ausrichtung);
    await starten(
      page,
      z,
      manifest(ausrichtung, folie({ symbol: null, text: null })),
      um('07:30', '2027-01-14'),
    );
    // only note in the playlist, expired yesterday: never a black screen
    await expect(page.getByTestId('hinweis')).toHaveCount(0);
    await expect(page.getByTestId('rueckfall')).toBeVisible();
  });

  test('ohne Symbol und Text: Titel allein', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, z, manifest(ausrichtung, folie({ symbol: null, text: null })), um('10:00'));
    const h = page.getByTestId('hinweis');
    await expect(h.getByRole('heading', { level: 2 })).toBeVisible();
    await expect(h.locator('svg')).toHaveCount(0);
    await expect(h.locator('p')).toHaveCount(0);
  });
});
