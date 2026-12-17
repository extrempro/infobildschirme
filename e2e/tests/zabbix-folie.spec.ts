import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin, vorlageOeffnen } from './helpers.ts';

// Zabbix slide (0.113.0, spec 8.3): IT creates a source, the playlist of the same area gets a
// slide of it; the preview reads the live figures; a used source cannot be deleted.
const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
const toast = (page: Page, text: string) =>
  expect(page.getByRole('status').filter({ hasText: text })).toBeVisible();

async function quelleAnlegen(page: Page, name: string): Promise<string> {
  await page.goto('/verwaltung/datenquellen/neu');
  // filled before the page is hydrated, fields can come back empty: fill until they hold
  const felder = [
    [page.getByLabel('Name', { exact: true }), name],
    [page.getByLabel('Adresse von Zabbix'), 'http://127.0.0.1:4177/zabbix'],
    [page.getByLabel('Name des Secrets'), 'zabbix-token'],
  ] as const;
  await expect(async () => {
    await page.getByRole('combobox', { name: 'Bereich' }).selectOption({ label: 'Intern' });
    for (const [feld, wert] of felder) {
      if ((await feld.inputValue()) !== wert) await feld.fill(wert);
    }
    for (const [feld, wert] of felder) await expect(feld).toHaveValue(wert, { timeout: 500 });
  }).toPass({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Anlegen' }).click();
  // on a busy runner creating and redirecting can take longer than 5 s
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible({ timeout: 15_000 });
  return page.url().split('?')[0]!;
}

async function playlistAnlegen(page: Page, name: string): Promise<string> {
  await page.goto('/inhalte/playlists/neu');
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('combobox', { name: 'Bereich' }).selectOption({ label: 'Intern' });
  await page.getByRole('button', { name: 'Weiter: Folien' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  return page.url().split('?')[0]!;
}

test.describe('Zabbix-Folie', () => {
  test('anlegen, bearbeiten, Vorschau mit Live-Zahlen, genutzte Quelle nicht löschbar', async ({
    page,
  }, info) => {
    await ssoLogin(page, 'it');
    const quelle = `Monitoring ${info.project.name} ${rand()}`;
    const quellSeite = await quelleAnlegen(page, quelle);
    const name = `IT-Übersicht ${rand()}`;
    const playlist = await playlistAnlegen(page, name);

    await vorlageOeffnen(page, 'Zabbix-Übersicht');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Neue Folie: Zabbix-Übersicht' }),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    // unsaved input: leaving asks first
    await page.getByLabel('Eigener Titel (optional)').fill('Netz');
    await page.getByRole('navigation', { name: 'Pfad' }).getByRole('link', { name }).click();
    const frage = page.getByRole('dialog', { name: 'Seite verlassen?' });
    await expect(frage).toBeVisible();
    await frage.getByRole('button', { name: 'Bleiben' }).click();
    await page.getByRole('combobox', { name: 'Datenquelle' }).selectOption({ label: quelle });
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await expect(page).toHaveURL(new RegExp(`${playlist}\\?vorlage=neu`));
    await toast(page, 'Folie hinzugefügt.');
    const link = page.getByRole('link', { name: 'Zabbix-Übersicht: Netz' });
    await expect(link).toBeVisible();

    // edit: title empty → name of the source
    await link.click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Folie bearbeiten: Zabbix-Übersicht' }),
    ).toBeVisible();
    await expect(page.getByLabel('Eigener Titel (optional)')).toHaveValue('Netz');
    await page.getByLabel('Eigener Titel (optional)').fill('');
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByRole('link', { name: `Zabbix-Übersicht: ${quelle}` })).toBeVisible();

    // the preview answers the live figures like the agent, read with the person's rights
    const id = playlist.split('/').pop()!;
    await expect(async () => {
      const r = await page.request.get(`/vorschau/playlist/${id}/quer/api/live`);
      expect(r.status()).toBe(200);
      const live = (await r.json()) as {
        quellen: Record<string, { name: string; stand: { top?: { host: string }[] } | null }>;
      };
      const q = Object.values(live.quellen)[0]!;
      expect(q.name).toBe(quelle);
      expect(q.stand?.top?.map((p) => p.host)).toEqual(['Server A', 'Server B']);
    }).toPass({ timeout: 30_000 });

    // the source knows where it is used and cannot be deleted
    await page.goto(quellSeite);
    const genutzt = page.getByRole('region', { name: 'Genutzt in' });
    await expect(genutzt.getByRole('link', { name })).toBeVisible();
    await expect(genutzt).toContainText('1 Folie');
    const loeschen = page.getByRole('region', { name: 'Löschen' });
    await expect(loeschen.getByRole('button', { name: 'Löschen' })).toHaveCount(0);
    await expect(loeschen).toContainText('Solange Folien diese Datenquelle zeigen');
    await expectNoSeriousA11yViolations(page);
  });

  test('Statistik: Werte über Host und Wert wählen, Zeitraum, Live-Reihen in der Vorschau', async ({
    page,
  }, info) => {
    await ssoLogin(page, 'it');
    const quelle = `Werte ${info.project.name} ${rand()}`;
    await quelleAnlegen(page, quelle);
    const name = `IT-Werte ${rand()}`;
    const playlist = await playlistAnlegen(page, name);

    await vorlageOeffnen(page, 'Zabbix-Statistik');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Neue Folie: Zabbix-Statistik' }),
    ).toBeVisible();
    await page.getByRole('combobox', { name: 'Datenquelle' }).selectOption({ label: quelle });
    // the worker loads the catalog right after creating the source
    await expect(async () => {
      await page.reload();
      await page.getByRole('combobox', { name: 'Datenquelle' }).selectOption({ label: quelle });
      await expect(page.getByRole('combobox', { name: 'Host' })).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 30_000 });
    // without a value: error, nothing saved
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await expect(page.locator('#werte-fehler')).toHaveText('Wähle mindestens einen Wert.');
    await expectNoSeriousA11yViolations(page);

    await page.getByRole('combobox', { name: 'Host' }).selectOption('Server A');
    await page
      .getByRole('combobox', { name: 'Wert', exact: true })
      .selectOption({ label: 'CPU-Last (%)' });
    await page.getByRole('button', { name: 'Wert übernehmen' }).click();
    const gewaehlt = page.getByRole('list', { name: 'Gewählte Werte' });
    await expect(gewaehlt.getByRole('listitem')).toHaveCount(1);
    await expect(gewaehlt).toContainText('Server A');
    await page.getByRole('radio', { name: 'Letzte 7 Tage' }).check();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await expect(page).toHaveURL(new RegExp(`${playlist}\\?vorlage=neu`));
    const link = page.getByRole('link', { name: `Zabbix-Statistik: ${quelle}` });
    await expect(link).toBeVisible();

    // edit keeps the choice
    await link.click();
    await expect(page.getByRole('radio', { name: 'Letzte 7 Tage' })).toBeChecked();
    await expect(page.getByRole('list', { name: 'Gewählte Werte' })).toContainText('CPU-Last');

    // the worker fetches the series of the chosen value; the preview gets them
    const id = playlist.split('/').pop()!;
    await expect(async () => {
      const r = await page.request.get(`/vorschau/playlist/${id}/quer/api/live`);
      const live = (await r.json()) as {
        quellen: Record<string, { reihen?: Record<string, { name: string; punkte: unknown[] }> }>;
      };
      const reihe = Object.values(live.quellen)[0]?.reihen?.['101|7d'];
      expect(reihe?.name).toBe('CPU-Last');
      expect(reihe?.punkte.length).toBeGreaterThan(10);
    }).toPass({ timeout: 30_000 });
  });

  test('Karte: Hosts setzen, per Tastatur verschieben, verbinden, Zustand in der Vorschau', async ({
    page,
  }, info) => {
    await ssoLogin(page, 'it');
    const quelle = `Netz ${info.project.name} ${rand()}`;
    await quelleAnlegen(page, quelle);
    const name = `IT-Karte ${rand()}`;
    const playlist = await playlistAnlegen(page, name);

    await vorlageOeffnen(page, 'Zabbix-Karte');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Neue Folie: Zabbix-Karte' }),
    ).toBeVisible();
    await expect(async () => {
      await page.reload();
      await page.getByRole('combobox', { name: 'Datenquelle' }).selectOption({ label: quelle });
      await expect(page.getByRole('combobox', { name: 'Host', exact: true })).toBeVisible({
        timeout: 1000,
      });
    }).toPass({ timeout: 30_000 });
    // without hosts: error, nothing saved
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'Setze mindestens einen Host auf die Karte.' }),
    ).toBeVisible();

    for (const h of ['Router A', 'Server A']) {
      await page.getByRole('searchbox', { name: 'Host suchen' }).fill(h.split(' ')[0]!);
      await page.getByRole('combobox', { name: 'Host', exact: true }).selectOption({ label: h });
      await page.getByRole('button', { name: 'Host übernehmen' }).click();
    }
    const flaeche = page.getByTestId('karte-flaeche');
    const router = flaeche.getByRole('button', { name: /^Router A/ });
    await router.scrollIntoViewIfNeeded();
    // pointer: a click on the host chooses it
    const box = (await router.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(router).toHaveAttribute('aria-pressed', 'true');
    await router.focus();
    await router.press('ArrowRight');
    await router.press('Shift+ArrowDown');
    await expect(page.getByLabel('Von links (%)')).toHaveValue('15');
    await expect(page.getByLabel('Von oben (%)')).toHaveValue('19');
    await page.getByRole('combobox', { name: 'Verbinden mit' }).selectOption({ label: 'Server A' });
    await page.getByRole('button', { name: 'Verbindung anlegen' }).click();
    await expect(
      page.getByRole('list', { name: 'Verbindungen' }).getByRole('listitem'),
    ).toHaveCount(1);
    await expect(flaeche.locator('line')).toHaveCount(1);
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await expect(page).toHaveURL(new RegExp(`${playlist}\\?vorlage=neu`));
    const link = page.getByRole('link', { name: `Zabbix-Karte: ${quelle}` });
    await expect(link).toBeVisible();

    // edit keeps hosts, positions and the line
    await link.click();
    await expect(page.getByTestId('karte-flaeche').getByRole('button')).toHaveCount(2);
    await expect(page.getByTestId('karte-flaeche').locator('line')).toHaveCount(1);

    // the worker adds the state per host; the preview gets it
    const id = playlist.split('/').pop()!;
    await expect(async () => {
      const r = await page.request.get(`/vorschau/playlist/${id}/quer/api/live`);
      const live = (await r.json()) as {
        quellen: Record<string, { stand: { hoststatus?: Record<string, number> } | null }>;
      };
      expect(Object.values(live.quellen)[0]?.stand?.hoststatus).toMatchObject({ '10': -1 });
    }).toPass({ timeout: 30_000 });
  });

  test('WAN: ohne Auswahl von Werten, Leitungen und Prüfungen in der Vorschau', async ({
    page,
  }, info) => {
    await ssoLogin(page, 'it');
    const quelle = `Monitoring ${info.project.name} ${rand()}`;
    await quelleAnlegen(page, quelle);
    const name = `IT-WAN ${rand()}`;
    const playlist = await playlistAnlegen(page, name);

    await vorlageOeffnen(page, 'Zabbix-WAN');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Neue Folie: Zabbix-WAN' }),
    ).toBeVisible();
    await expect(page.getByText('SNMP-Vorlage der Firewalls')).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('combobox', { name: 'Datenquelle' }).selectOption({ label: quelle });
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await toast(page, 'Folie hinzugefügt.');
    await expect(page.getByRole('link', { name: `Zabbix-WAN: ${quelle}` })).toBeVisible();

    // the worker fetches the network data because a WAN slide uses the source
    const id = playlist.split('/').pop()!;
    await expect(async () => {
      const r = await page.request.get(`/vorschau/playlist/${id}/quer/api/live`);
      const live = (await r.json()) as {
        quellen: Record<string, { stand: { wan?: { standort: string | null }[] } | null }>;
      };
      expect(Object.values(live.quellen)[0]!.stand?.wan?.[0]?.standort).toBe('Standort A');
    }).toPass({ timeout: 30_000 });

    // edit keeps the view
    await page.getByRole('link', { name: `Zabbix-WAN: ${quelle}` }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Folie bearbeiten: Zabbix-WAN' }),
    ).toBeVisible();
    await page.getByLabel('Eigener Titel (optional)').fill('Internet');
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByRole('link', { name: 'Zabbix-WAN: Internet' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test('Firewalls: ohne Auswahl von Werten, Zustand und Werte in der Vorschau', async ({
    page,
  }, info) => {
    await ssoLogin(page, 'it');
    const quelle = `Monitoring ${info.project.name} ${rand()}`;
    await quelleAnlegen(page, quelle);
    const name = `IT-Firewalls ${rand()}`;
    const playlist = await playlistAnlegen(page, name);

    await vorlageOeffnen(page, 'Zabbix-Firewalls');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Neue Folie: Zabbix-Firewalls' }),
    ).toBeVisible();
    await expect(page.getByText('SNMP-Vorlage der Firewalls')).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('combobox', { name: 'Datenquelle' }).selectOption({ label: quelle });
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await toast(page, 'Folie hinzugefügt.');
    await expect(page.getByRole('link', { name: `Zabbix-Firewalls: ${quelle}` })).toBeVisible();

    const id = playlist.split('/').pop()!;
    await expect(async () => {
      const r = await page.request.get(`/vorschau/playlist/${id}/quer/api/live`);
      const live = (await r.json()) as {
        quellen: Record<
          string,
          { stand: { firewalls?: { standort: string | null; speicher: number | null }[] } | null }
        >;
      };
      expect(Object.values(live.quellen)[0]!.stand?.firewalls?.[0]).toMatchObject({
        standort: 'Standort A',
        speicher: 91,
      });
    }).toPass({ timeout: 30_000 });
    await expectNoSeriousA11yViolations(page);
  });

  test('WLAN: ohne Auswahl von Werten, Access Points in der Vorschau', async ({ page }, info) => {
    await ssoLogin(page, 'it');
    const quelle = `Monitoring ${info.project.name} ${rand()}`;
    await quelleAnlegen(page, quelle);
    const name = `IT-WLAN ${rand()}`;
    const playlist = await playlistAnlegen(page, name);

    await vorlageOeffnen(page, 'Zabbix-WLAN');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Neue Folie: Zabbix-WLAN' }),
    ).toBeVisible();
    await expect(page.getByText('SNMP-Vorlage der Firewalls')).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('combobox', { name: 'Datenquelle' }).selectOption({ label: quelle });
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await toast(page, 'Folie hinzugefügt.');
    await expect(page.getByRole('link', { name: `Zabbix-WLAN: ${quelle}` })).toBeVisible();

    const id = playlist.split('/').pop()!;
    await expect(async () => {
      const r = await page.request.get(`/vorschau/playlist/${id}/quer/api/live`);
      const live = (await r.json()) as {
        quellen: Record<string, { stand: { wlan?: { online: number; gesamt: number } } | null }>;
      };
      expect(Object.values(live.quellen)[0]!.stand?.wlan).toMatchObject({ online: 1, gesamt: 2 });
    }).toPass({ timeout: 30_000 });
    await expectNoSeriousA11yViolations(page);
  });

  test('Host-Gruppen und Engpässe: Gruppen wählen, Stand in der Vorschau', async ({
    page,
  }, info) => {
    // the worker fetches all sources of the run one after another; the catalog can take a while
    test.setTimeout(120_000);
    await ssoLogin(page, 'it');
    const quelle = `Monitoring ${info.project.name} ${rand()}`;
    await quelleAnlegen(page, quelle);
    // the group catalog comes with the first fetch: ask for it now instead of waiting a minute
    await page.getByRole('button', { name: 'Jetzt abrufen' }).click();
    const name = `IT-Gruppen ${rand()}`;
    const playlist = await playlistAnlegen(page, name);
    const id = playlist.split('/').pop()!;

    await expect(async () => {
      // every try from the playlist: the panel with the templates is only there
      await page.goto(playlist);
      await vorlageOeffnen(page, 'Zabbix-Host-Gruppen');
      // the change handler loads the groups: only after the page is hydrated
      await page.waitForLoadState('networkidle');
      await page.getByRole('combobox', { name: 'Datenquelle' }).selectOption({ label: quelle });
      await expect(page.getByRole('checkbox', { name: 'Server' })).toBeVisible({ timeout: 3000 });
    }).toPass({ timeout: 80_000 });
    await expect(
      page.getByRole('heading', { level: 1, name: 'Neue Folie: Zabbix-Host-Gruppen' }),
    ).toBeVisible();
    await expect(page.getByRole('group', { name: /Host-Gruppen \(optional/ })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('checkbox', { name: 'Server' }).check();
    await expect(page.getByText('1 von höchstens 20')).toBeVisible();
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await toast(page, 'Folie hinzugefügt.');
    const link = page.getByRole('link', { name: `Zabbix-Host-Gruppen: ${quelle}` });
    await expect(link).toBeVisible();
    // edit: the choice is kept
    await link.click();
    await expect(page.getByRole('checkbox', { name: 'Server' })).toBeChecked();
    await expect(page.getByRole('checkbox', { name: 'Netzwerk' })).not.toBeChecked();
    await page.getByRole('link', { name: 'Abbrechen' }).click();

    await vorlageOeffnen(page, 'Zabbix-Engpässe');
    await page.getByRole('combobox', { name: 'Datenquelle' }).selectOption({ label: quelle });
    await expect(page.getByText('Linux und Windows')).toBeVisible();
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await toast(page, 'Folie hinzugefügt.');

    // „Netzwerk“ (0.127.0): the same choice of groups, uplinks by the port description
    await vorlageOeffnen(page, 'Zabbix-Netzwerk');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Neue Folie: Zabbix-Netzwerk' }),
    ).toBeVisible();
    await page.getByRole('combobox', { name: 'Datenquelle' }).selectOption({ label: quelle });
    await expect(page.getByText('Beschreibung mit „Uplink“ beginnt')).toBeVisible();
    await expect(page.getByRole('group', { name: /Host-Gruppen \(optional/ })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await toast(page, 'Folie hinzugefügt.');

    await expect(async () => {
      const r = await page.request.get(`/vorschau/playlist/${id}/quer/api/live`);
      const live = (await r.json()) as {
        quellen: Record<
          string,
          {
            stand: {
              gruppen?: { name: string }[];
              engpaesse?: Record<string, { cpu: { host: string }[]; platte: { fs: string }[] }>;
              netz?: Record<string, { geraete: number }>;
            } | null;
          }
        >;
      };
      const s = Object.values(live.quellen)[0]!.stand;
      expect(s?.gruppen?.map((g) => g.name)).toEqual(['Netzwerk', 'Server']);
      expect(s?.engpaesse?.['']?.cpu[0]?.host).toBe('Server A');
      expect(s?.engpaesse?.['']?.platte[0]?.fs).toBe('/var');
      expect(s?.netz?.['']?.geraete).toBe(2);
    }).toPass({ timeout: 30_000 });
    await expectNoSeriousA11yViolations(page);
  });

  test('Standorte: Tunnel von Hand zuordnen, Zuordnung bleibt, Stand in der Vorschau', async ({
    page,
  }, info) => {
    test.setTimeout(120_000);
    await ssoLogin(page, 'it');
    const quelle = `Monitoring ${info.project.name} ${rand()}`;
    await quelleAnlegen(page, quelle);
    await page.getByRole('button', { name: 'Jetzt abrufen' }).click();
    const name = `IT-Standorte ${rand()}`;
    const playlist = await playlistAnlegen(page, name);
    const id = playlist.split('/').pop()!;

    const wahl = page.getByRole('combobox', { name: 'Führt zu: tunnel-x auf Router A' });
    await expect(async () => {
      await page.goto(playlist);
      await vorlageOeffnen(page, 'Zabbix-Standorte');
      await page.waitForLoadState('networkidle');
      await page.getByRole('combobox', { name: 'Datenquelle' }).selectOption({ label: quelle });
      await expect(wahl).toBeVisible({ timeout: 3000 });
    }).toPass({ timeout: 80_000 });
    await expect(
      page.getByRole('heading', { level: 1, name: 'Neue Folie: Zabbix-Standorte' }),
    ).toBeVisible();
    // the tunnel named after its target is recognised
    await expect(
      page.getByRole('combobox', { name: 'Führt zu: zu-standort-b auf Router A' }),
    ).toHaveValue('');
    await expect(page.getByText('Automatisch: Standort B').first()).toBeAttached();
    await expect(page.getByText('1 Tunnel hat noch kein Ziel.')).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await wahl.selectOption('Standort B');
    await expect(page.getByText('noch kein Ziel')).toHaveCount(0);
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await toast(page, 'Folie hinzugefügt.');
    const link = page.getByRole('link', { name: `Zabbix-Standorte: ${quelle}` });
    await link.click();
    await expect(wahl).toHaveValue('Standort B');
    await page.getByRole('link', { name: 'Abbrechen' }).click();

    await expect(async () => {
      const r = await page.request.get(`/vorschau/playlist/${id}/quer/api/live`);
      const live = (await r.json()) as {
        quellen: Record<string, { stand: { standorte?: { orte: string[] } } | null }>;
      };
      expect(Object.values(live.quellen)[0]!.stand?.standorte?.orte).toEqual([
        'Standort A',
        'Standort B',
      ]);
    }).toPass({ timeout: 30_000 });
  });
});
