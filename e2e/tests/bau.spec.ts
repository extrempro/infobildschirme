import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin } from './helpers.ts';
import paket from '../../apps/server/package.json' with { type: 'json' };

// Build from the admin UI. The test plays the build service: same token and
// output folder as e2e/server/start.ts.
const TOKEN = 'e2e-bau-token-nur-fuer-tests';
const AUSGABE = fileURLToPath(new URL('../.bau-ausgabe/', import.meta.url));
const version = paket.version;

/** The build is a panel behind „Paket bauen“; it stays open for a while after a build. */
async function bauOeffnen(page: Page) {
  const k = page.getByRole('button', { name: 'Paket bauen', exact: true });
  if ((await k.getAttribute('aria-expanded')) !== 'true') await k.click();
}

test('IT startet einen Bau, der Bau-Dienst liefert den Stick, die IT lädt ihn herunter', async ({
  page,
  request,
}, info) => {
  await ssoLogin(page, 'it');
  await page.goto('/verwaltung/updates');
  await bauOeffnen(page);
  const karte = page.getByRole('region', { name: 'Paket bauen' });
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
  await expect(karte.getByLabel(/Agent-Paket/)).not.toBeChecked();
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
  expect(auftrag).toMatchObject({ version, installer: true, update: false, agent: false });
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
  // no `download` attribute: a refusal must show as a page, not be saved as updates.htm (0.133.3)
  await expect(stick).not.toHaveAttribute('download');
  await expect(karte).toContainText(/mit dieser Anmeldung bis \d\d:\d\d/);
  await expect(karte).toContainText(/Stick bis /);
  const [download] = await Promise.all([page.waitForEvent('download'), stick.click()]);
  expect(download.suggestedFilename()).toBe(`infobildschirme-installer_${version}.raw`);
  await expectNoSeriousA11yViolations(page);

  // a stick that is gone shows the reason as a page
  await page.goto('/verwaltung/updates/bau/00000000-0000-4000-8000-000000000000/installer');
  await expect(page.getByText('Den Stick gibt es nicht mehr')).toBeVisible();
});

test('Nach 15 Minuten wechselt „Stick herunterladen“ von selbst zu „Neu anmelden zum Herunterladen“', async ({
  page,
  request,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'Ablauf nur einmal');
  await ssoLogin(page, 'it');
  await page.clock.install();
  await page.goto('/verwaltung/updates');
  await bauOeffnen(page);
  const karte = page.getByRole('region', { name: 'Paket bauen' });
  const kopf = { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` };
  await karte.getByLabel(/Update-Paket/).uncheck();
  await karte.getByLabel(/Installations-Stick/).check();
  await karte.getByRole('button', { name: `${version} bauen` }).click();
  await expect(karte).toContainText('Wartet auf den Bau-Dienst');
  const auftrag = (await (await request.post('/api/bau/v1/auftrag', { headers: kopf })).json()) as {
    id: string;
  };
  await writeFile(join(AUSGABE, `infobildschirme-installer_${version}.raw`), 'stick-inhalt');
  await request.post(`/api/bau/v1/auftrag/${auftrag.id}/fertig`, {
    headers: kopf,
    data: { ok: true },
  });
  await page.reload();
  await expect(karte.getByRole('link', { name: /Stick herunterladen/ }).first()).toBeVisible();

  await page.clock.runFor(15 * 60_000);
  await expect(karte.getByRole('link', { name: /Stick herunterladen/ })).toHaveCount(0);
  await expect(
    karte.getByRole('button', { name: 'Neu anmelden zum Herunterladen' }).first(),
  ).toBeVisible();
  await expect(karte).not.toContainText('mit dieser Anmeldung bis');
  await expectNoSeriousA11yViolations(page);
});

test('IT bricht einen laufenden Bau ab, der Bau-Dienst erfährt es; Neustart beendet Verwaistes', async ({
  page,
  request,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'Ablauf nur einmal');
  await ssoLogin(page, 'it');
  await page.goto('/verwaltung/updates');
  await bauOeffnen(page);
  const karte = page.getByRole('region', { name: 'Paket bauen' });
  const kopf = { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` };

  await karte.getByLabel(/Installations-Stick/).check();
  await karte.getByRole('button', { name: `${version} bauen` }).click();
  await expect(karte).toContainText('Wartet auf den Bau-Dienst');
  const r = await request.post('/api/bau/v1/auftrag', { headers: kopf });
  const auftrag = (await r.json()) as { id: string };
  expect(
    (await request.post(`/api/bau/v1/auftrag/${auftrag.id}/stand`, { headers: kopf })).status(),
  ).toBe(200);
  await expect(karte).toContainText(`Baut ${version} seit`, { timeout: 10_000 });

  // cancel with confirmation
  await karte.getByRole('button', { name: 'Bau abbrechen' }).click();
  const dialog = page.getByRole('dialog', { name: 'Bau abbrechen?' });
  await expect(dialog).toContainText('hält in wenigen Sekunden an');
  await expectNoSeriousA11yViolations(page);
  await dialog.getByRole('button', { name: 'Bau abbrechen' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Bau abgebrochen.' })).toBeVisible();
  await expect(karte.getByRole('button', { name: `${version} bauen` })).toBeVisible();
  await expect(karte).toContainText('Abgebrochen von');

  // the build service learns it at its next report and stops
  expect(
    (await request.post(`/api/bau/v1/auftrag/${auftrag.id}/stand`, { headers: kopf })).status(),
  ).toBe(409);
  const log = await request.post(`/api/bau/v1/auftrag/${auftrag.id}/log`, {
    headers: kopf,
    data: { zeilen: ['zu spät'] },
  });
  expect(log.status()).toBe(409);

  // a build interrupted by a restart of the build service ends at its next start
  await karte.getByLabel(/Installations-Stick/).check();
  await karte.getByRole('button', { name: `${version} bauen` }).click();
  await expect(karte).toContainText('Wartet auf den Bau-Dienst');
  await request.post('/api/bau/v1/auftrag', { headers: kopf });
  const start = await request.post('/api/bau/v1/start', { headers: kopf });
  expect(await start.json()).toEqual({ abgebrochen: 1 });
  await page.reload();
  await expect(karte).toContainText('Bau-Dienst wurde während des Baus neu gestartet');
});
