import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync, zstdCompressSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin } from './helpers.ts';
import paketJson from '../../apps/server/package.json' with { type: 'json' };

const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');

/**
 * Update package like build.sh --update (tar with the three files), with placeholders; with
 * `secureBootTage` also secure-boot.pem (self-signed, valid for that many days, 0.126.0).
 */
function paket(version: string, secureBootTage?: number): { pfad: string; sha256: string } {
  const ordner = mkdtempSync(join(tmpdir(), 'e2e-update-'));
  const system = Buffer.alloc(64 * 1024, version);
  const gepackt = zstdCompressSync(system);
  const kernel = Buffer.from(`kernel ${version}`);
  writeFileSync(join(ordner, 'system.raw.zst'), gepackt);
  writeFileSync(join(ordner, 'kernel.efi'), kernel);
  writeFileSync(
    join(ordner, 'inhalt.json'),
    JSON.stringify({
      art: 'infobildschirme-update',
      version,
      system: {
        datei: 'system.raw.zst',
        sha256: sha(gepackt),
        groesse: gepackt.length,
        entpackt_sha256: sha(system),
        entpackt_groesse: system.length,
      },
      kernel: { datei: 'kernel.efi', sha256: sha(kernel), groesse: kernel.length },
      gebaut_am: '2026-12-20T10:00:00Z',
    }),
  );
  const pfad = join(ordner, `infobildschirme-update_${version}.tar`);
  const dateien = ['inhalt.json', 'system.raw.zst', 'kernel.efi'];
  if (secureBootTage) {
    execFileSync(
      'openssl',
      [
        'req',
        '-new',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        String(secureBootTage),
        '-subj',
        '/CN=Test Secure Boot/',
        '-keyout',
        join(ordner, 'sb.key'),
        '-out',
        join(ordner, 'secure-boot.pem'),
      ],
      { stdio: 'ignore' },
    );
    dateien.push('secure-boot.pem');
  }
  execFileSync('tar', ['-C', ordner, '-cf', pfad, ...dateien]);
  return { pfad, sha256: execFileSync('sha256sum', [pfad]).toString().slice(0, 64) };
}

/** Agent package like build.sh --agent (tar with inhalt.json and agent.tar.gz). */
function agentPaket(version: string): string {
  const ordner = mkdtempSync(join(tmpdir(), 'e2e-agent-'));
  mkdirSync(join(ordner, 'player'));
  writeFileSync(join(ordner, 'infobildschirme-agent'), `agent ${version}`);
  writeFileSync(join(ordner, 'player', 'index.html'), '<!doctype html>');
  const archiv = gzipSync(
    execFileSync('tar', [
      '--format=ustar',
      '-C',
      ordner,
      '-cf',
      '-',
      'infobildschirme-agent',
      'player',
    ]),
  );
  writeFileSync(join(ordner, 'agent.tar.gz'), archiv);
  writeFileSync(
    join(ordner, 'inhalt.json'),
    JSON.stringify({
      art: 'infobildschirme-agent-update',
      version,
      basis: 1,
      paket: { datei: 'agent.tar.gz', sha256: sha(archiv), groesse: archiv.length },
    }),
  );
  const pfad = join(ordner, `infobildschirme-agent_${version}.tar`);
  execFileSync('tar', ['-C', ordner, '-cf', pfad, 'inhalt.json', 'agent.tar.gz']);
  return pfad;
}

/** The upload is a panel behind „Paket hochladen“. */
async function hochladenOeffnen(page: Page) {
  const k = page.getByRole('button', { name: 'Paket hochladen' });
  if ((await k.getAttribute('aria-expanded')) !== 'true') await k.click();
}

/** Opens „Details“ of a version and returns the row below with checksum and actions. */
async function detailsOeffnen(page: Page, art: 'image' | 'agent', version: string) {
  const k = page.getByRole('button', {
    name: `Details zu ${art === 'agent' ? 'Agent ' : ''}${version}`,
    exact: true,
  });
  if ((await k.getAttribute('aria-expanded')) !== 'true') await k.click();
  return page.getByTestId(`details-${art}-${version}`);
}

const VERSION: Record<string, string> = { desktop: '0.90.1', tablet: '0.90.2', handy: '0.90.3' };

test.describe('Verwaltung › Updates', () => {
  test('IT lädt ein Paket hoch, sieht die Prüfung und gibt es für Ring 0 frei', async ({
    page,
  }, info) => {
    const version = VERSION[info.project.name] ?? '0.90.9';
    const p = paket(version, 200);
    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/updates');
    await expect(page).toHaveTitle('Updates – Verwaltung – Infobildschirme');
    await expectNoSeriousA11yViolations(page);
    await hochladenOeffnen(page);

    // Wrong file: error at the field
    await page.getByLabel('Datei auswählen').setInputFiles({
      name: 'bild.png',
      mimeType: 'image/png',
      buffer: Buffer.from('x'),
    });
    await page.getByRole('button', { name: 'Hochladen', exact: true }).click();
    await expect(page.locator('#paket-fehler')).toContainText('infobildschirme-update_');
    await expect(page.getByLabel('Datei auswählen')).toHaveAttribute('aria-invalid', 'true');

    await expect(page.getByTestId('live')).toHaveText(/Live/);
    await page.getByLabel('Datei auswählen').setInputFiles(p.pfad);
    await expect(page.getByTestId('paket')).toContainText(`Version ${version}`);
    await page.getByRole('button', { name: 'Hochladen', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Hochgeladen.' })).toBeVisible();
    // The check follows live (Server-Sent Events), without reloading the page.
    await expect(page.getByTestId('pruefung-schritte')).toContainText(
      `Bereit zur Freigabe (Version ${version})`,
      { timeout: 30_000 },
    );

    const hochgeladen = page.getByRole('table', {
      name: 'Hochgeladene Pakete mit Prüfsumme und Ergebnis der Prüfung',
    });
    const zeile = hochgeladen.getByRole('row').filter({ hasText: p.sha256 });
    await expect(zeile).toBeVisible();
    await expect(zeile).toContainText('Geprüft', { timeout: 30_000 });
    await expect(zeile).toContainText(`Version ${version}`);

    const updates = page.getByRole('table', {
      name: 'Updates mit Freigabe und Stand der Bildschirme',
    });
    const u = updates
      .getByRole('row')
      .filter({ has: page.getByRole('rowheader', { name: new RegExp(`^${version}`) }) });
    await expect(u).toContainText('nicht freigegeben');
    await expect(u).toContainText(/gebaut \d+\.\d+\.2026/);
    // Secure Boot (0.126.0): end of validity and fingerprint per version; a year before the
    // end a hint on the page (after reloading, it is not part of the live data).
    let details = await detailsOeffnen(page, 'image', version);
    await expect(details.getByTestId('secure-boot')).toContainText(
      /Secure Boot bis \d+\.\d+\.\d{4} · Fingerabdruck/,
    );
    await page.reload();
    details = await detailsOeffnen(page, 'image', version);
    await expect(page.getByTestId('secure-boot-hinweis')).toContainText(
      /Das Secure-Boot-Zertifikat von 0\.90\.\d läuft am \d+\.\d+\.\d{4} ab\. Die Player starten auch danach weiter\./,
    );
    await expectNoSeriousA11yViolations(page);
    await details.getByRole('button', { name: 'Freigabe ändern' }).click();
    const dialog = page.getByRole('dialog', { name: `Freigabe von ${version} ändern?` });
    await expect(dialog).toBeVisible();
    // Effect and warning follow the chosen ring; saving is not red.
    await dialog.getByLabel('Freigeben für').selectOption({ label: 'bis Ring 1 (Pilot)' });
    await expect(dialog).toContainText('Ring 0 (Staging) hat diese Version noch nicht bekommen');
    await expect(dialog).toContainText('Die Player in Ring 0 bis 1 laden das Update');
    await expect(dialog.getByRole('button', { name: 'Trotzdem speichern' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await dialog.getByLabel('Freigeben für').selectOption({ label: 'bis Ring 0 (Staging)' });
    await expect(dialog.getByText('Achtung:')).toHaveCount(0);
    const speichern = dialog.getByRole('button', { name: 'Speichern', exact: true });
    await expect(speichern).toHaveClass(/sg-btn--primary/);
    await speichern.click();
    await expect(
      page.getByRole('status').filter({ hasText: `${version} freigegeben bis Ring 0` }),
    ).toBeVisible();
    await expect(u).toContainText('bis Ring 0 (Staging)');
    // Released: cannot be deleted.
    await expect(details.getByRole('button', { name: 'Löschen' })).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);

    // Withdrawn and on no screen: can be deleted.
    await details.getByRole('button', { name: 'Freigabe ändern' }).click();
    await dialog.getByLabel('Freigeben für').selectOption({ label: 'nicht freigeben' });
    await dialog.getByRole('button', { name: 'Speichern' }).click();
    await expect(u).toContainText('nicht freigegeben');
    await details.getByRole('button', { name: 'Löschen' }).click();
    const loeschen = page.getByRole('dialog', { name: `Update ${version} löschen?` });
    await expect(loeschen).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await loeschen.getByRole('button', { name: 'Löschen' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: `Update ${version} gelöscht.` }),
    ).toBeVisible();
    await expect(u).toHaveCount(0);
  });

  test('Agent-Paket: hochladen, freigeben, eigener Rollout neben dem Image, löschen', async ({
    page,
  }, info) => {
    const version = { desktop: '0.95.1', tablet: '0.95.2', handy: '0.95.3' }[info.project.name]!;
    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/updates');
    await hochladenOeffnen(page);
    await page.getByLabel('Datei auswählen').setInputFiles(agentPaket(version));
    await expect(page.getByTestId('paket')).toContainText(`Agent-Paket, Version ${version}`);
    await page.getByRole('button', { name: 'Hochladen', exact: true }).click();
    await expect(page.getByTestId('pruefung-schritte')).toContainText(
      `Bereit zur Freigabe (Version ${version})`,
      { timeout: 30_000 },
    );
    const u = page
      .getByRole('table', { name: 'Updates mit Freigabe und Stand der Bildschirme' })
      .getByRole('row')
      .filter({ has: page.getByRole('rowheader', { name: new RegExp(`^${version}`) }) });
    await expect(u).toContainText('Agent-Paket');
    // an agent package has nothing to do with Secure Boot
    await expect(page.getByTestId(`details-agent-${version}`)).toBeHidden();
    const details = await detailsOeffnen(page, 'agent', version);
    await expect(details.getByTestId('secure-boot')).toHaveCount(0);

    // Checked and never released: offered on top, for Ring 0 only.
    const neu = page.getByTestId('neu-agent');
    await expect(neu).toContainText(`Agent-Paket ${version} ist geprüft und bereit zur Freigabe.`);
    await neu.getByRole('button', { name: 'Für Ring 0 freigeben' }).click();
    const erste = page.getByRole('dialog', {
      name: `Agent ${version} für Ring 0 (Staging) freigeben?`,
    });
    await expect(erste).toContainText('Nur der Agent startet neu, nicht das Gerät.');
    await erste.getByRole('button', { name: 'Abbrechen' }).click();

    await details.getByRole('button', { name: 'Freigabe ändern' }).click();
    const dialog = page.getByRole('dialog', { name: `Freigabe von Agent ${version} ändern?` });
    await dialog.getByLabel('Freigeben für').selectOption({ label: 'bis Ring 0 (Staging)' });
    await expect(dialog).toContainText('Nur der Agent startet neu, nicht das Gerät.');
    await expectNoSeriousA11yViolations(page);
    await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(
      page.getByRole('status').filter({ hasText: `Agent ${version} freigegeben bis Ring 0` }),
    ).toBeVisible();
    await expect(page.getByTestId('rollout-agent')).toContainText(`Agent ${version}`);
    await expect(neu).toHaveCount(0);
    await expect(
      page.getByTestId('rollout-agent').getByRole('button', { name: 'Für Ring 1 freigeben' }),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await details.getByRole('button', { name: 'Freigabe ändern' }).click();
    await dialog.getByLabel('Freigeben für').selectOption({ label: 'nicht freigeben' });
    await dialog.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByTestId('rollout-agent')).toHaveCount(0);
    // Withdrawn: not offered again.
    await expect(u).toContainText('nicht freigegeben');
    await expect(neu).toHaveCount(0);
    await details.getByRole('button', { name: 'Löschen' }).click();
    await page
      .getByRole('dialog', { name: `Update Agent ${version} löschen?` })
      .getByRole('button', { name: 'Löschen' })
      .click();
    await expect(
      page.getByRole('status').filter({ hasText: `Agent-Update ${version} gelöscht.` }),
    ).toBeVisible();
    await expect(u).toHaveCount(0);
  });

  test('Stand je Bildschirm: Image und Agent getrennt, Filter, Warnung vor dem nächsten Ring', async ({
    page,
  }) => {
    // Invented live state instead of real devices: every state side by side.
    const leer = {
      player_version: '0.140.0',
      ziel: null,
      update_version: null,
      zustand: null,
      meldung: null,
      bytes: null,
      gesamt: null,
      seit: null,
      jetzt: null,
      erneut: null,
    };
    const image = (x: object) => ({
      ...leer,
      ziel: '0.141.0',
      update_version: '0.141.0',
      ...x,
    });
    const fertig = image({ player_version: '0.141.0', zustand: 'aktuell' });
    const schirm = (n: number, ring: number, img: object, agent: object = leer) => ({
      id: `00000000-0000-4000-8000-00000000010${n}`,
      kuerzel: `S-9${n}`,
      name: `Bildschirm ${n}`,
      ring,
      ...img,
      agent,
    });
    const seit = '2026-12-10T12:00:00.000Z';
    const mb = 1_048_576;
    const warnung = 'Fehler oder zurückgesetzt in einem früheren Ring: S-93.';
    const version = (art: string, v: string, ring: number, warnungen: object) => ({
      art,
      version: v,
      ring,
      freigegeben_am: seit,
      erstellt_am: seit,
      gebaut_am: null,
      paket_sha256: null,
      warnungen,
      staende: {},
      loeschbar: false,
      neu: false,
      secure_boot: null,
      secure_boot_anders_als: null,
    });
    const stand = {
      pruefungen: [],
      updates: [version('agent', '0.141.1', 0, {}), version('image', '0.141.0', 0, { 1: warnung })],
      bildschirme: [
        schirm(1, 0, image({ zustand: 'laedt', bytes: 100 * mb, gesamt: 400 * mb, seit })),
        schirm(2, 0, fertig, {
          ...leer,
          player_version: '0.141.0',
          ziel: '0.141.1',
          update_version: '0.141.1',
          zustand: 'laedt',
          bytes: 9 * mb,
          gesamt: 18 * mb,
          seit: new Date().toISOString(),
        }),
        schirm(
          3,
          0,
          image({
            zustand: 'zurueckgesetzt',
            meldung: 'Startete dreimal nicht',
            seit,
            erneut: '0.141.0',
          }),
        ),
        schirm(4, 1, image({ update_version: null, jetzt: '0.141.0' })),
        schirm(5, 2, leer),
        // image and agent from before their last change, nothing released for the ring
        schirm(
          6,
          2,
          { ...leer, player_version: '0.135.0' },
          { ...leer, player_version: '0.135.1' },
        ),
        // the new agent runs, its health check is still open (0.140.0)
        schirm(7, 0, fertig, {
          ...leer,
          player_version: '0.141.1',
          ziel: '0.141.1',
          update_version: '0.141.1',
          zustand: 'pruefung',
          meldung: 'läuft, Gesundheitsprüfung noch offen',
          seit: new Date().toISOString(),
        }),
      ],
    };
    await page.route('**/verwaltung/updates/ereignisse', (r) =>
      r.fulfill({
        contentType: 'text/event-stream',
        body: `event: stand\ndata: ${JSON.stringify(stand)}\n\n`,
      }),
    );
    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/updates');

    const s = (art: string, n: number) => page.getByTestId(`stand-${art}-S-9${n}`);
    await expect(s('image', 1)).toContainText('Lädt 25 %');
    await expect(s('image', 1)).toContainText('100 MB von 400 MB');
    // silent for long: seems stuck
    await expect(s('image', 1)).toContainText('gemeldet');
    await expect(s('agent', 1)).toContainText('wie Image');
    await expect(s('image', 2)).toContainText('Aktuell');
    await expect(s('agent', 2)).toContainText('Lädt 50 %');
    await expect(s('agent', 2)).not.toContainText('gemeldet');
    await expect(s('image', 3)).toContainText('Zurückgesetzt');
    await expect(s('image', 3)).toContainText('Startete dreimal nicht');
    await expect(s('image', 4)).toContainText('Wartet');
    // an older number is fine as long as nothing changed since (0.139.0)
    await expect(s('image', 5)).toContainText('Aktuell');
    await expect(s('image', 6)).toContainText(/Update nötig\s+nötig ab \d/);
    await expect(s('agent', 6)).toContainText(/Update nötig\s+nötig ab \d/);
    await expect(page.getByTestId('teil-image')).toContainText('Update nötig: 1');
    await expect(page.getByTestId('teil-image')).toContainText('Aktuell: 6');
    await expect(page.getByTestId('teil-image')).toContainText('Image 0.141.0');
    await expect(page.getByTestId('teil-agent')).toContainText('Update nötig: 1');
    await expect(page.getByTestId('teil-agent')).toContainText('Wird geprüft: 1');
    await expect(s('agent', 7)).toContainText('Wird geprüft');
    await expect(s('agent', 7)).toContainText('Gesundheitsprüfung noch offen');
    await expect(s('agent', 7)).not.toContainText('gemeldet');
    await expect(page.getByTestId('rollout-agent')).toContainText('1 wird geprüft');
    await expect(page.getByTestId('teil-server')).toContainText(paketJson.version);
    await expect(page.getByTestId('ring-S-94')).toContainText('S-94 · Ring 1');
    await expectNoSeriousA11yViolations(page);

    // one table row per screen, actions in the last column
    const tabelle = page.getByRole('table', {
      name: 'Bildschirme mit Ring und Stand von Image und Agent',
    });
    const zeile = (n: number) => tabelle.getByRole('row').filter({ hasText: `Bildschirm ${n}` });
    await expect(zeile(3).getByRole('button', { name: 'Erneut versuchen' })).toBeVisible();
    await expect(zeile(4).getByRole('button', { name: 'Jetzt einspielen' })).toBeVisible();

    const filter = page.getByRole('group', { name: 'Bildschirme filtern' });
    await filter.getByRole('button', { name: /^Probleme/ }).click();
    await expect(tabelle.getByRole('checkbox')).toHaveCount(1);
    await expect(zeile(3)).toBeVisible();
    await filter.getByRole('button', { name: /^In Arbeit/ }).click();
    await expect(tabelle.getByRole('checkbox')).toHaveCount(3);

    // The next ring: warned, not blocked.
    const rollout = page.getByTestId('rollout');
    await expect(rollout).toContainText('2 / 4');
    await rollout.getByRole('button', { name: 'Für Ring 1 freigeben' }).click();
    const dialog = page.getByRole('dialog', { name: '0.141.0 für Ring 1 (Pilot) freigeben?' });
    await expect(dialog).toContainText(`Achtung: ${warnung}`);
    await expect(dialog.getByRole('button', { name: 'Trotzdem freigeben' })).toBeEnabled();
    await expectNoSeriousA11yViolations(page);
  });

  test('ein kaputtes Paket wird bei der Prüfung abgelehnt', async ({ page }, info) => {
    await ssoLogin(page, 'it');
    await page.goto('/verwaltung/updates');
    await hochladenOeffnen(page);
    // A suffix in the version is refused before the upload (0.140.0).
    await page.getByLabel('Datei auswählen').setInputFiles({
      name: 'infobildschirme-agent_0.96.1-test1.tar',
      mimeType: 'application/x-tar',
      buffer: Buffer.alloc(4096, 1),
    });
    await expect(page.locator('#paket-fehler')).toContainText('Version 0.96.1-test1 geht nicht');
    // Own name per run: rows of earlier runs must not be mistaken for this one.
    const datei = `kaputt-${info.project.name}-${Date.now().toString(36)}.tar`;
    await page.getByLabel('Datei auswählen').setInputFiles({
      name: datei,
      mimeType: 'application/x-tar',
      buffer: Buffer.alloc(4096, 1),
    });
    await page.getByRole('button', { name: 'Hochladen', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Hochgeladen.' })).toBeVisible();
    const zeile = page
      .getByRole('table', { name: 'Hochgeladene Pakete mit Prüfsumme und Ergebnis der Prüfung' })
      .getByRole('row')
      .filter({ hasText: datei });
    await expect(zeile).toContainText('Fehler', { timeout: 30_000 });
    await expect(zeile).toContainText('kein gültiges tar-Archiv');
    // A failed check can be removed from the list.
    await zeile.getByRole('button', { name: 'Löschen' }).click();
    await page
      .getByRole('dialog', { name: 'Eintrag löschen?' })
      .getByRole('button', { name: 'Löschen' })
      .click();
    await expect(page.getByRole('status').filter({ hasText: 'Eintrag gelöscht.' })).toBeVisible();
    await expect(zeile).toHaveCount(0);
  });
});
