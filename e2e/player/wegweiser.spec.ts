import type { Manifest, Wegweiser } from '@infobildschirme/manifest';
import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../tests/a11y.ts';
import { agent, beispiel, type AgentZustand, type Ausrichtung } from './agent.ts';

// Wayfinding view (from 0.57.0): shown all the time instead of the playlists, symbols off
// faded and struck through, rules by time of day and time windows evaluated offline.
// 13.01.2027 is a Wednesday; Europe/Berlin is UTC+1.
const um = (uhrzeit: string, tag = '2027-01-13') => new Date(`${tag}T${uhrzeit}:00+01:00`);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function wegweiser(): Wegweiser {
  return {
    id: id(701),
    kopf_links: 'Ebene',
    kopf_rechts: 'Level',
    ebenen: [
      {
        id: id(711),
        titel: '2. Rang',
        titel_en: '2nd Circle',
        symbole: [
          {
            id: id(721),
            art: 'bar',
            seite: 'links',
            zustand: 'plan',
            regeln: [{ art: 'zeit', tage: [3], von: '18:00', bis: '23:00' }],
          },
          { id: id(722), art: 'wc', seite: 'rechts', zustand: 'an', regeln: [] },
        ],
      },
      {
        id: id(712),
        titel: 'Eingang',
        titel_en: 'Entrance',
        symbole: [
          { id: id(723), art: 'garderobe', seite: 'links', zustand: 'aus', regeln: [] },
          {
            id: id(724),
            art: 'information',
            seite: 'mitte',
            zustand: 'plan',
            regeln: [
              { art: 'fenster', von: um('10:00').toISOString(), bis: um('10:05').toISOString() },
            ],
          },
          { id: id(725), art: 'aufzug', seite: 'rechts', zustand: 'an', regeln: [] },
        ],
      },
    ],
  };
}

function manifest(ausrichtung: Ausrichtung): Manifest {
  const m = structuredClone(beispiel(ausrichtung).manifest);
  m.wegweiser = wegweiser();
  return m;
}

async function starten(page: Page, z: AgentZustand, m: Manifest, zeit: Date) {
  z.manifest = m;
  await page.clock.install({ time: zeit });
  await page.goto('/');
}

test.describe('Wegweiser', () => {
  let ausrichtung: Ausrichtung;
  test.beforeEach(({ page: _page }, info) => {
    ausrichtung = info.project.name as Ausrichtung;
  });

  test('dauerhaft statt Playlist, Symbole an/aus, Regeln schalten offline', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, z, manifest(ausrichtung), um('10:02'));
    const w = page.getByTestId('wegweiser');
    await expect(w).toBeVisible();
    await expect(page.getByTestId('wiedergabe')).toHaveCount(0);
    await expect(page.getByTestId('wegweiser-ebene')).toHaveCount(2);
    await expect(w).toContainText('2nd Circle');
    await expect(page.getByTestId('wegweiser-garderobe')).toHaveAttribute('data-an', 'false');
    await expect(page.getByRole('img', { name: 'Garderobe (geschlossen)' })).toBeVisible();
    await expect(page.getByTestId('wegweiser-wc')).toHaveAttribute('data-an', 'true');
    await expect(page.getByTestId('wegweiser-information')).toHaveAttribute('data-an', 'true');
    await expect(page.getByTestId('wegweiser-bar')).toHaveAttribute('data-an', 'false');
    await expect.poll(() => z.lebenszeichen.at(-1)).toBe('wegweiser');
    await expectNoSeriousA11yViolations(page);

    // the window ends at 10:05 – without network the player switches by itself
    z.erreichbar = false;
    await page.clock.runFor(4 * 60_000);
    await expect(page.getByTestId('wegweiser-information')).toHaveAttribute('data-an', 'false');
    // everything fits on the screen
    const box = (await w.boundingBox())!;
    const letzte = (await page.getByTestId('wegweiser-ebene').last().boundingBox())!;
    expect(letzte.y + letzte.height).toBeLessThanOrEqual(box.y + box.height + 1);
  });

  test('Regel am Abend, Abschaltzeit und Notfall haben Vorrang', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, z, manifest(ausrichtung), um('18:00'));
    await expect(page.getByTestId('wegweiser-bar')).toHaveAttribute('data-an', 'true');
    const m = z.manifest!;
    z.manifest = {
      ...m,
      notfall: { id: id(799), text: 'Bitte ruhig bleiben.', seit: um('18:00').toISOString() },
    };
    z.status.manifest_version = 'v2';
    await page.clock.runFor(2_500);
    await expect(page.getByTestId('notfall')).toBeVisible();
    await expect(page.getByTestId('wegweiser')).toHaveCount(0);
  });

  test('in der Abschaltzeit aus', async ({ page }) => {
    const z = await agent(page, ausrichtung);
    await starten(page, z, manifest(ausrichtung), um('23:30'));
    await expect(page.getByTestId('aus')).toBeVisible();
    await expect(page.getByTestId('wegweiser')).toHaveCount(0);
  });
});
