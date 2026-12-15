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
  await page.getByRole('combobox', { name: 'Bereich' }).selectOption({ label: 'Intern' });
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Adresse von Zabbix').fill('http://127.0.0.1:4177/zabbix');
  await page.getByLabel('Name des Secrets').fill('zabbix-token');
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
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
});
