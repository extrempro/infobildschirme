// Stage goal (spec 19): a paired player plays a playlist. The real agent (Go) pairs with
// the server, connects to the gateway with its certificate, loads the signed manifest
// and the files, and the player UI served by the agent shows the slides. Then it takes
// over a change, carries out a command and keeps playing after it was locked.
import { expect, test, type Page } from '@playwright/test';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { einzelstueck, ssoLogin, gruppeAnlegenSeite } from './helpers.ts';

const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
const repo = fileURLToPath(new URL('../../', import.meta.url));
const AGENT_PORT = 4181;
const AGENT = `http://127.0.0.1:${AGENT_PORT}`;

let agent: ChildProcess | undefined;
let ordner: string | undefined;

function agentStarten(): void {
  ordner = mkdtempSync(join(tmpdir(), 'signage-agent-'));
  const binary = join(ordner, 'agent');
  execFileSync('go', ['build', '-o', binary, './cmd/agent'], {
    cwd: join(repo, 'agent'),
    stdio: 'inherit',
  });
  agent = spawn(binary, [], {
    stdio: 'inherit',
    env: {
      PATH: process.env.PATH,
      INFOBILDSCHIRME_SERVER_URL: `http://localhost:${process.env.E2E_PORT ?? 4173}`,
      INFOBILDSCHIRME_DATA_DIR: join(ordner, 'daten'),
      INFOBILDSCHIRME_LISTEN: `127.0.0.1:${AGENT_PORT}`,
      INFOBILDSCHIRME_WEB_DIR: join(repo, 'apps/player-web/dist'),
      INFOBILDSCHIRME_LOGO: join(ordner, 'kein-logo.svg'),
      INFOBILDSCHIRME_IMAGE: 'e2e',
    },
  });
}

test.afterAll(() => {
  agent?.kill('SIGTERM');
  if (ordner) rmSync(ordner, { recursive: true, force: true });
});

interface AgentStatus {
  zustand: string;
  code?: string;
  manifest_version?: string;
}

async function hochladen(page: Page, datei: string, name: string): Promise<void> {
  await page.goto('/inhalte/medien');
  const oeffnen = page.getByRole('button', { name: 'Dateien hochladen' });
  if ((await oeffnen.getAttribute('aria-expanded')) !== 'true') await oeffnen.click();
  await page.getByLabel('Dateien auswählen').setInputFiles(einzelstueck(datei));
  await page.getByLabel(`Name für „${datei}“`).fill(name);
  await page.getByRole('combobox', { name: 'Bereich' }).selectOption({ label: 'Öffentlich' });
  await page.getByRole('button', { name: 'Hochladen', exact: true }).click();
  await expect(
    page
      .getByRole('list', { name: 'Medien' })
      .getByRole('listitem')
      .filter({ hasText: name })
      .getByText('Unbenutzt'),
  ).toBeVisible({
    timeout: 30_000,
  });
}

async function folieHinzufuegen(page: Page, medium: string): Promise<void> {
  const wert = await page
    .getByRole('combobox', { name: 'Medium' })
    .locator('option', { hasText: medium })
    .getAttribute('value');
  await page.getByRole('combobox', { name: 'Medium' }).selectOption(wert!);
  await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
  await expect(page.getByRole('row', { name: new RegExp(medium) })).toBeVisible();
}

test('ein gekoppelter Player spielt eine Playlist und übernimmt Änderungen', async ({
  page,
  request,
  context,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'ein Lauf mit dem echten Agent genügt');
  test.setTimeout(180_000);
  agentStarten();

  // 1. The agent asks to be paired and shows a code.
  const status = async () =>
    (await (await request.get(`${AGENT}/api/status`)).json()) as AgentStatus;
  await expect
    .poll(async () => (await status().catch(() => null))?.code, { timeout: 30_000 })
    .toMatch(/^[A-Z2-9]{6}$/);
  const code = (await status()).code!;
  const player = await context.newPage();
  await player.clock.install({ time: new Date('2027-01-13T10:00:00+01:00') });
  await player.goto(AGENT);
  await expect(player.getByTestId('code')).toHaveText(`${code.slice(0, 3)} ${code.slice(3)}`);

  // 2. IT pairs the screen.
  await ssoLogin(page, 'it');
  const standort = `Standort ${rand()}`;
  const gruppe = `Gruppe ${rand()}`;
  await page.goto('/verwaltung/standorte');
  await page.getByLabel('Name', { exact: true }).fill(standort);
  await page.getByLabel('Kürzel').fill(`st-${rand()}`);
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByRole('row', { name: new RegExp(standort) })).toBeVisible();
  await gruppeAnlegenSeite(page, gruppe, 'Öffentlich');

  await page.goto('/bildschirme/koppeln');
  await page.getByLabel('Code vom Display').fill(code);
  await page.getByRole('button', { name: 'Gerät suchen' }).click();
  const name = `Foyer ${rand()}`;
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('combobox', { name: 'Standort' }).selectOption({ label: standort });
  await page
    .getByRole('combobox', { name: 'Gruppe' })
    .selectOption({ label: `${gruppe} (Öffentlich)` });
  await page.getByRole('button', { name: 'Koppeln' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  const bildschirmUrl = new URL(page.url()).pathname;

  // 3. The agent fetches its certificate and connects to the gateway (mTLS): online.
  await expect.poll(async () => (await status()).zustand, { timeout: 30_000 }).toBe('bereit');
  await expect(async () => {
    await page.reload();
    await expect(page.locator('.sg-chip').first()).toHaveText('Online');
  }).toPass({ timeout: 30_000 });
  // Nothing scheduled yet: fallback instead of the code.
  await player.clock.runFor(2_500);
  await expect(player.getByTestId('rueckfall')).toBeVisible();

  // 4. Media, playlist and schedule entry.
  const a = `Motiv A ${rand()}`;
  const b = `Motiv B ${rand()}`;
  await hochladen(page, 'motiv-a.png', a);
  await hochladen(page, 'motiv-b.png', b);
  const playlist = `Foyer ${rand()}`;
  await page.goto('/inhalte/playlists/neu');
  await page.getByLabel('Name', { exact: true }).fill(playlist);
  await page.getByRole('combobox', { name: 'Bereich' }).selectOption({ label: 'Öffentlich' });
  await page.getByRole('button', { name: 'Weiter: Folien' }).click();
  await expect(page.getByRole('heading', { level: 1, name: playlist })).toBeVisible();
  const playlistUrl = page.url();
  await folieHinzufuegen(page, a);
  await page.getByRole('link', { name: 'Im Zeitplan zuweisen' }).click();
  await page.getByRole('link', { name: gruppe, exact: true }).click();
  const panel = page.getByRole('region', { name: 'Eintrag hinzufügen' });
  await panel.getByLabel('Von', { exact: true }).fill('07:00');
  await panel.getByLabel('Bis', { exact: true }).fill('22:00');
  await panel.getByRole('button', { name: 'Eintrag anlegen' }).click();
  await expect(
    page
      .getByRole('region', { name: 'Einträge' })
      .getByRole('listitem')
      .filter({ hasText: playlist }),
  ).toBeVisible();

  // 5. The agent loads the signed manifest and the file; the player UI shows the slide.
  const folien = async () => {
    const r = await request.get(`${AGENT}/api/manifest`);
    if (!r.ok()) return 0;
    const m = (await r.json()) as { playlists: { folien: unknown[] }[] };
    return m.playlists[0]?.folien.length ?? 0;
  };
  await expect.poll(folien, { timeout: 30_000 }).toBe(1);
  await player.clock.runFor(2_500);
  const bild = player.getByTestId('wiedergabe').locator('.folie').last().locator('img');
  await expect(bild).toBeVisible();
  // The landscape crop from the worker, delivered by the agent from its local store.
  await expect
    .poll(() => bild.evaluate((el: HTMLImageElement) => [el.naturalWidth, el.naturalHeight]))
    .toEqual([1920, 1080]);
  const ersteFolie = await player
    .getByTestId('wiedergabe')
    .locator('.folie')
    .last()
    .getAttribute('data-folie');

  // 6. A change (second slide) arrives without any action on the player.
  await page.goto(playlistUrl);
  await folieHinzufuegen(page, b);
  await expect.poll(folien, { timeout: 30_000 }).toBe(2);
  await player.clock.runFor(2_500);
  await expect(player.getByTestId('wiedergabe').locator('.folie').last()).toHaveAttribute(
    'data-folie',
    ersteFolie!,
  );
  await player.clock.runFor(10_100);
  await expect(player.getByTestId('wiedergabe').locator('.folie').last()).not.toHaveAttribute(
    'data-folie',
    ersteFolie!,
  );

  // 7. Command from the admin UI: the screen identifies itself, the result comes back.
  await page.goto(bildschirmUrl);
  await page.getByRole('button', { name: 'Identifizieren' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Befehl gesendet.' })).toBeVisible();
  // The agent stamps the request with the real time; on a device agent and browser share
  // one clock, so the test clock follows for this step.
  await player.clock.setSystemTime(new Date());
  await expect(async () => {
    await player.clock.runFor(2_000);
    await expect(player.getByTestId('identifizieren')).toContainText(name, { timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await expect(page.getByRole('row', { name: /Identifizieren/ }).first()).toContainText(
    'Ausgeführt',
    {
      timeout: 20_000,
    },
  );

  // 7b. Diagnose: the heartbeat of the real agent arrives as a sample of the curve, and the
  // player reports the current manifest (heartbeat every 30 s).
  await page.goto(`${bildschirmUrl}/diagnose`);
  await expect(page.locator('.sg-chip').first()).toHaveText(/Online|Warnung/);
  await expect(page.getByRole('figure', { name: /Speicher belegt · 24 Std\./ })).toContainText(
    'Zuletzt',
  );
  // A life sign of the UI (every 15 s) carries playlist and slide to the next heartbeat.
  // Back inside the schedule (07:00–22:00): with the real time from step 7 the test failed
  // in the evening, because the player then rightly showed the fallback.
  await player.clock.setSystemTime(new Date('2027-01-13T10:02:00+01:00'));
  await player.clock.runFor(15_000);
  await expect(async () => {
    await page.goto(`${bildschirmUrl}/diagnose?reiter=wiedergabe`);
    await expect(page.locator('dd span', { hasText: /^aktuell$/ })).toBeVisible({ timeout: 1_000 });
    await expect(page.locator('dd').filter({ hasText: playlist })).toContainText('Folie', {
      timeout: 1_000,
    });
  }).toPass({ timeout: 45_000 });
  await page.goto(`${bildschirmUrl}/diagnose?reiter=netzwerk`);
  // latency measured by the gateway (from 0.79.0 as mean over 24 hours once samples exist)
  await expect(
    page.getByText('Latenz zum Gateway', { exact: true }).locator('xpath=following-sibling::dd[1]'),
  ).toHaveText(/^\d+ ms/);
  // Screenshot and logs reach the agent and come back with a result (on the test machine
  // without the screenshot service usually as an error with a reason).
  await page.getByRole('button', { name: 'Neuen Screenshot anfordern' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Befehl gesendet.' })).toBeVisible();
  const fern = page.getByRole('region', { name: 'Fernaktionen' });
  await expect(fern.getByRole('listitem').filter({ hasText: 'Screenshot' }).first()).toContainText(
    /Ausgeführt|Fehler/,
    { timeout: 30_000 },
  );
  await page.goto(bildschirmUrl);

  // 7b2. Live preview of the reporting screen: in the list (from 0.68.0) and on the wall,
  // videos still, only while on screen; the list says what plays.
  const bid = new URL(page.url()).pathname.split('/').pop()!;
  await page.goto('/bildschirme');
  const tile = page.getByRole('listitem').filter({ hasText: name });
  await tile.scrollIntoViewIfNeeded();
  await expect(tile.locator(`iframe[title="Live-Vorschau von ${name}"]`)).toHaveAttribute(
    'src',
    `/vorschau/bildschirm/${bid}/quer/index.html?standbild`,
  );
  await expect(
    page.frameLocator(`iframe[title="Live-Vorschau von ${name}"]`).getByTestId('wiedergabe'),
  ).toBeVisible({ timeout: 15_000 });
  await expect(tile).toContainText('Zeigt Inhalte');
  await page.goto('/bildschirme?ansicht=wand');
  const kachel = page.getByRole('listitem').filter({ hasText: name });
  await expect(kachel.locator('iframe')).toHaveAttribute('src', /\?standbild$/);
  await expect(kachel.getByRole('link', { name: /Großansicht öffnen$/ })).toBeVisible();

  // 7c. Emergency for the group: the player shows it within seconds, after the end the
  // playlist again.
  await page.goto('/notfall');
  await page.getByRole('combobox', { name: 'Bereich' }).selectOption({ label: 'Öffentlich' });
  await page.getByLabel('Eine Gruppe').check();
  await page
    .getByRole('combobox', { name: 'Gruppe' })
    .selectOption({ label: `${gruppe} (Öffentlich)` });
  await page.getByLabel('Eigener Text', { exact: true }).check();
  await page.getByLabel('Text der Meldung').fill('Probealarm – bitte Ruhe bewahren.');
  await page.getByRole('button', { name: 'Weiter zur Prüfung' }).click();
  await page.getByRole('button', { name: 'Notfall jetzt auslösen' }).click();
  await expect(async () => {
    await player.clock.runFor(2_000);
    await expect(player.getByTestId('notfall')).toHaveText('Probealarm – bitte Ruhe bewahren.', {
      timeout: 1_000,
    });
  }).toPass({ timeout: 30_000 });
  await page
    .getByRole('region', { name: 'Aktive Notfälle' })
    .getByRole('listitem')
    .filter({ hasText: gruppe })
    .getByRole('button', { name: 'Notfall beenden' })
    .click();
  await page
    .getByRole('dialog', { name: 'Notfall beenden?' })
    .getByRole('button', { name: 'Beenden' })
    .click();
  await expect(async () => {
    await player.clock.runFor(2_000);
    await expect(player.getByTestId('notfall')).toHaveCount(0, { timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await page.goto(bildschirmUrl);

  // 8. Locked: the gateway drops the player; it keeps playing its last state.
  await page.getByRole('button', { name: 'Gerät sperren' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Sperren' }).click();
  await expect(page.locator('.sg-chip').first()).toHaveText('Gesperrt');
  await expect.poll(async () => (await status()).zustand, { timeout: 15_000 }).toBe('gesperrt');
  await player.clock.setSystemTime(new Date('2027-01-13T10:05:00+01:00'));
  await player.clock.runFor(35_000);
  await expect(
    player.getByTestId('wiedergabe').locator('.folie').last().locator('img'),
  ).toBeVisible();
});
