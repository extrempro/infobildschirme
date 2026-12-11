import type { Manifest, ManifestKampagne } from '@infobildschirme/manifest';
import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../tests/a11y.ts';
import { agent, beispiel, FOLIE, type AgentZustand, type Ausrichtung } from './agent.ts';

// Campaign slides (spec 7.5) against example manifests. 13.01.2027 is a Wednesday;
// Europe/Berlin is UTC+1.
const um = (uhrzeit: string, tag = '2027-01-13') => new Date(`${tag}T${uhrzeit}:00+01:00`);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const K = id(501);

/** Example manifest with a campaign after slide a, showing the file of slide b. */
function manifest(ausrichtung: Ausrichtung, k: Partial<ManifestKampagne> = {}): Manifest {
  const m = structuredClone(beispiel(ausrichtung).manifest);
  const folien = m.playlists[0]!.folien;
  const b = folien[1]!;
  folien.splice(1, 0, { id: id(502), art: 'kampagne', kampagne: K, dauer_ms: 6_000 });
  m.kampagnen = [
    {
      id: K,
      ab: um('00:00').toISOString(),
      von: '2027-01-13',
      bis: '2027-01-20',
      tageszeit: 'ab16',
      inhalt: { art: 'bild', datei: 'datei' in b ? b.datei : '' },
      einblendung: { art: 'termine', kartenstatus: true },
      termine: [
        { beginn: um('19:00').toISOString(), terminart: 'Premiere', kartenstatus: 'Restkarten' },
        { beginn: um('19:00', '2027-01-16').toISOString(), terminart: null, kartenstatus: null },
      ],
      ...k,
    },
  ];
  return m;
}

async function starten(page: Page, z: AgentZustand, m: Manifest, zeit: Date) {
  z.manifest = m;
  await page.clock.install({ time: zeit });
  await page.goto('/');
}

const oben = (page: Page) => page.getByTestId('wiedergabe').locator('.folie').last();

test.describe('Kampagnen', () => {
  let ausrichtung: Ausrichtung;
  test.beforeEach(({ page: _page }, info) => {
    ausrichtung = info.project.name as Ausrichtung;
  });

  test('läuft zu ihrer Tageszeit als Folie mit Leiste unter dem Bild', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, z, manifest(ausrichtung), um('17:00'));
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);
    await page.clock.runFor(10_500);
    const k = page.getByTestId('kampagne');
    await expect(k).toBeVisible();
    await expect(oben(page)).toHaveAttribute('data-art', 'kampagne');
    const leiste = k.getByTestId('leiste');
    await expect(leiste).toHaveText('Heute · 19:00 · Restkarten');
    // never text on the picture: the strip sits below the picture area
    const bild = (await k.locator('.bildfeld').boundingBox())!;
    const l = (await leiste.boundingBox())!;
    expect(l.y).toBeGreaterThanOrEqual(bild.y + bild.height - 0.5);
    expect(l.y + l.height).toBeLessThanOrEqual(page.viewportSize()!.height + 0.5);
    await expectNoSeriousA11yViolations(page);
    // then on to slide b
    await page.clock.runFor(6_500);
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.b);
  });

  test('außerhalb der Tageszeit wird sie übersprungen', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, z, manifest(ausrichtung), um('10:00'));
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);
    await page.clock.runFor(10_500);
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.b);
    await expect(page.getByTestId('kampagne')).toHaveCount(0);
  });

  test('eigener Text und nächste Vorstellung', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(
      page,
      z,
      manifest(ausrichtung, {
        tageszeit: 'ganztags',
        einblendung: { art: 'text', text: 'Tickets an der Kasse' },
      }),
      um('10:00'),
    );
    await page.clock.runFor(10_500);
    await expect(page.getByTestId('leiste')).toHaveText('Tickets an der Kasse');

    const z2 = await agent(page, ausrichtung);
    await starten(page, z2, manifest(ausrichtung, { tageszeit: 'ganztags' }), um('20:00'));
    await page.clock.runFor(10_500);
    await expect(page.getByTestId('leiste')).toHaveText('Nächste Vorstellung Sa 16.1. · 19:00');
  });
});
