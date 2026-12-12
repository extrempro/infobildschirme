// Shared step for E2E tests: a location, a group in area „Öffentlich“ and a paired screen.
import { expect, type Page } from '@playwright/test';
import { simPlayer, zufallsCode } from '../../apps/server/tests/support/sim-player.ts';

const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

export async function bildschirmKoppeln(page: Page, request: Page['request'], projekt: string) {
  const standort = `Standort ${projekt} ${rand()}`;
  const gruppe = `Gruppe ${projekt} ${rand()}`;
  await page.goto('/verwaltung/standorte');
  await page.getByLabel('Name', { exact: true }).fill(standort);
  await page.getByLabel('Kürzel').fill(`st-${rand()}`);
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByRole('row', { name: new RegExp(standort) })).toBeVisible();
  await page.goto('/bildschirme/gruppen');
  await page.getByLabel('Name', { exact: true }).fill(gruppe);
  await page.getByRole('combobox', { name: 'Bereich' }).selectOption({ label: 'Öffentlich' });
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByRole('row', { name: new RegExp(gruppe) })).toBeVisible();
  const player = await simPlayer();
  const code = zufallsCode();
  const anfrage = await request.post('/api/player/v1/kopplung', {
    data: { code, csr: player.csrPem, geraetekennung: player.kennung },
  });
  expect(anfrage.status()).toBe(201);
  await page.goto('/bildschirme/koppeln');
  await page.getByLabel('Code vom Display').fill(code);
  await page.getByRole('button', { name: 'Gerät suchen' }).click();
  const name = `Treppe ${rand()}`;
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Hochformat, um 90° gedreht').check();
  await page.getByRole('combobox', { name: 'Standort' }).selectOption({ label: standort });
  await page
    .getByRole('combobox', { name: 'Gruppe' })
    .selectOption({ label: `${gruppe} (Öffentlich)` });
  await page.getByRole('button', { name: 'Koppeln' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  return { name, url: page.url() };
}
