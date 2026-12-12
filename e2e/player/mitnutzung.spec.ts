import type { Manifest } from '@infobildschirme/manifest';
import { expect, test, type Page } from '@playwright/test';
import { agent, beispiel, FOLIE, type AgentZustand, type Ausrichtung } from './agent.ts';

// Sharing a screen (from 0.61.0): another area's playlist runs in its time window as every
// n-th slide between the screen's own slides; outside the window only the own slides run.
// 13.01.2027 is a Wednesday; Europe/Berlin is UTC+1.
const um = (uhrzeit: string, tag = '2027-01-13') => new Date(`${tag}T${uhrzeit}:00+01:00`);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const GAST = id(901);
const oben = (page: Page) => page.getByTestId('wiedergabe').locator('.folie').last();

function manifest(ausrichtung: Ausrichtung): Manifest {
  const m = structuredClone(beispiel(ausrichtung).manifest);
  const eigene = m.playlists[0]!;
  const bildB = eigene.folien.find((f) => f.id === FOLIE.b)!;
  m.playlists.push({
    id: id(902),
    name: 'Hausinfo',
    folien: [{ ...bildB, id: GAST, dauer_ms: 4000 } as typeof bildB],
  });
  m.mitnutzung = [
    {
      id: id(903),
      playlist: id(902),
      tage: [3],
      von: '10:00',
      bis: '11:00',
      haeufigkeit: 2,
    },
  ];
  return m;
}

async function starten(page: Page, z: AgentZustand, m: Manifest, zeit: Date) {
  z.manifest = m;
  await page.clock.install({ time: zeit });
  await page.goto('/');
}

test.describe('Mitnutzung', () => {
  let ausrichtung: Ausrichtung;
  test.beforeEach(({ page: _page }, info) => {
    ausrichtung = info.project.name as Ausrichtung;
  });

  test('im Zeitfenster jede 2. Folie aus dem anderen Bereich', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, z, manifest(ausrichtung), um('10:00'));
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);
    await page.clock.runFor(10_100);
    await expect(oben(page)).toHaveAttribute('data-folie', GAST);
    await page.clock.runFor(4_100);
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.b);
  });

  test('außerhalb des Zeitfensters nur die eigenen Folien', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, z, manifest(ausrichtung), um('11:00'));
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.a);
    await page.clock.runFor(10_100);
    await expect(oben(page)).toHaveAttribute('data-folie', FOLIE.b);
  });
});
