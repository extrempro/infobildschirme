import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin } from './helpers.ts';
import paket from '../../apps/server/package.json' with { type: 'json' };

// Build from the admin UI (from 0.84.0). The test plays the build service: same token and
// output folder as e2e/server/start.ts.
const TOKEN = 'e2e-bau-token-nur-fuer-tests';
const AUSGABE = fileURLToPath(new URL('../.bau-ausgabe/', import.meta.url));
const version = paket.version;

test('IT startet einen Bau, der Bau-Dienst liefert den Stick, die IT lädt ihn herunter', async ({
  page,
  request,
}, info) => {
  await ssoLogin(page, 'it');
  await page.goto('/verwaltung/updates');
  const karte = page.getByRole('region', { name: 'Image bauen' });
  await expect(karte).toContainText(`Version dieses Servers (${version})`);
  await expect(karte.getByRole('button', { name: `${version} bauen` })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  // Only one job at a time: the flow runs in one profile, the others check the page.
  test.skip(info.project.name !== 'desktop', 'Ablauf nur einmal');

  // Without a token the API does not answer.
  // like the build service: JSON, bearer token
  const json = { 'content-type': 'application/json' };
  const ohne = await request.post('/api/bau/v1/auftrag', { headers: json });
  expect(ohne.status()).toBe(401);
  const kopf = { ...json, authorization: `Bearer ${TOKEN}` };
  expect((await request.post('/api/bau/v1/auftrag', { headers: kopf })).status()).toBe(204);

  await karte.getByLabel(/Update-Paket/).uncheck();
  await karte.getByLabel(/Installations-Stick/).check();
  await karte.getByRole('button', { name: `${version} bauen` }).click();
  await expect(
    page.getByRole('status').filter({ hasText: `Bau von ${version} gestartet` }),
  ).toBeVisible();
  await expect(karte).toContainText('Wartet auf den Bau-Dienst');

  // The build service takes the job, reports lines and the stick.
  const r = await request.post('/api/bau/v1/auftrag', { headers: kopf });
  expect(r.status()).toBe(200);
  const auftrag = (await r.json()) as { id: string; version: string; installer: boolean };
  expect(auftrag).toMatchObject({ version, installer: true, update: false });
  const log = await request.post(`/api/bau/v1/auftrag/${auftrag.id}/log`, {
    headers: kopf,
    data: { zeilen: ['Pakete werden geladen', 'Image wird geschrieben'] },
  });
  expect(log.status()).toBe(200);
  // the page refreshes on its own while the build runs
  await expect(karte).toContainText(`Baut ${version} seit`, { timeout: 10_000 });
  await expect(karte.getByText('Image wird geschrieben')).toBeVisible({ timeout: 10_000 });
  await expectNoSeriousA11yViolations(page);

  await writeFile(join(AUSGABE, `infobildschirme-installer_${version}.raw`), 'stick-inhalt');
  const fertig = await request.post(`/api/bau/v1/auftrag/${auftrag.id}/fertig`, {
    headers: kopf,
    data: { ok: true },
  });
  expect(fertig.status()).toBe(200);
  const stick = karte.getByRole('link', { name: /Stick herunterladen/ });
  await expect(stick).toBeVisible({ timeout: 10_000 });
  await expect(karte).toContainText('Fertig');
  const [download] = await Promise.all([page.waitForEvent('download'), stick.click()]);
  expect(download.suggestedFilename()).toBe(`infobildschirme-installer_${version}.raw`);
  await expectNoSeriousA11yViolations(page);
});
