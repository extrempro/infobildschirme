import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';

export type MockPerson = 'it' | 'redaktion' | 'ohne';

const NAMEN: Record<MockPerson, string> = {
  it: '[Name IT]',
  redaktion: '[Name Redaktion]',
  ohne: '[Name ohne Rolle]',
};

/** Login with the company account via the test identity provider. */
export async function ssoLogin(page: Page, person: MockPerson, start = '/anmelden'): Promise<void> {
  await page.goto(start);
  await page.getByRole('link', { name: 'Mit Firmenkonto anmelden' }).click();
  await page.getByRole('link', { name: `Als ${NAMEN[person]} anmelden` }).click();
}

export async function logout(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Konto:/ }).click();
  await page.getByRole('button', { name: 'Abmelden' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Du bist abgemeldet' })).toBeVisible();
}

/**
 * IT creates a group (behind „Gruppe anlegen“); the new group page opens.
 */
export async function gruppeAnlegenSeite(page: Page, name: string, bereich: string): Promise<void> {
  await page.goto('/bildschirme/gruppen');
  await page.getByRole('button', { name: 'Gruppe anlegen' }).click();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('combobox', { name: 'Bereich' }).selectOption({ label: bereich });
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

export function uniqueEmail(prefix: string, project: string): string {
  return `${prefix}-${project}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

/** IT creates an invitation and returns the link (shown once). */
export async function invite(
  page: Page,
  input: { name: string; email: string; rolle?: string; bereich?: string },
): Promise<string> {
  await page.goto('/verwaltung/einladungen');
  await page.getByLabel('Name', { exact: true }).fill(input.name);
  await page.getByLabel('E-Mail-Adresse').fill(input.email);
  await page
    .getByRole('combobox', { name: 'Rolle' })
    .selectOption({ label: input.rolle ?? 'Lokale Redaktion' });
  await page
    .getByRole('combobox', { name: 'Bereich' })
    .selectOption({ label: input.bereich ?? 'Bereich C' });
  await page.getByRole('button', { name: 'Einladen' }).click();
  const link = page.getByLabel('Link');
  await expect(link).toHaveValue(/\/einladung\//);
  return (await link.inputValue()).trim();
}

/** Opens the main navigation; on narrow screens it sits behind the „Menü“ button. */
export async function openNav(page: Page): Promise<void> {
  const menu = page.getByRole('button', { name: 'Menü' });
  if (await menu.isVisible()) await menu.click();
}

/**
 * Opens a sub item of a grouped area (Verwaltung, Inhalte): on narrow screens the side bar is
 * folded into „Inhalte: …“ and opens first.
 */
export async function unterbereich(page: Page, name: string): Promise<void> {
  const schmal = page.locator('details.leiste--schmal');
  if ((await schmal.count()) && (await schmal.isVisible())) {
    if (!(await schmal.evaluate((d) => (d as HTMLDetailsElement).open))) {
      await schmal.locator('summary').click();
    }
  }
  await page
    .locator('nav[aria-label^="Unterbereiche"] a:visible')
    .filter({ hasText: new RegExp(`^${name}$`) })
    .first()
    .click();
}

/**
 * A fixture image with a few random bytes after its end: the same picture, but another file.
 * Uploads of the same file are refused as duplicates (spec 7.1), and tests run in parallel.
 */
export function einzelstueck(datei: string): { name: string; mimeType: string; buffer: Buffer } {
  const pfad = fileURLToPath(new URL(`../fixtures/${datei}`, import.meta.url));
  return {
    name: datei,
    mimeType: 'image/png',
    buffer: Buffer.concat([readFileSync(pfad), randomBytes(16)]),
  };
}

// ---- Playlist editor ----

/** The slides of the open playlist, one list item each. */
export function folienListe(page: Page) {
  return page.getByRole('list', { name: 'Folien in der Reihenfolge, in der sie laufen' });
}

/** The slide whose row shows `text`. */
export function folie(page: Page, text: string | RegExp) {
  return folienListe(page).getByRole('listitem').filter({ hasText: text });
}

async function panelOeffnen(page: Page) {
  const panel = page.getByTestId('folien-hinzufuegen');
  if (!(await panel.isVisible())) {
    await page.getByRole('button', { name: 'Folien hinzufügen', exact: true }).click();
  }
  await expect(panel).toBeVisible();
  return panel;
}

/** Adds media (or pages) of the area to the open playlist in one step. */
export async function folienHinzufuegen(
  page: Page,
  namen: string[],
  art: 'Medien' | 'Seiten' = 'Medien',
): Promise<void> {
  const panel = await panelOeffnen(page);
  if (art === 'Seiten') await panel.getByRole('radio', { name: 'Seiten' }).check();
  // media still converting would be hidden by „Passt zum Format“
  const passt = panel.getByRole('button', { name: /Passt zum Format|Quer und hoch/ });
  if (art === 'Medien' && (await passt.getAttribute('aria-pressed')) === 'true')
    await passt.click();
  for (const n of namen) {
    await panel
      .getByRole('list', { name: art })
      .getByRole('listitem')
      .filter({ hasText: n })
      .getByRole('checkbox')
      .check();
  }
  await panel.getByRole('button', { name: /^(\d+ )?Folien? hinzufügen$/ }).click();
  for (const n of namen) await expect(folie(page, n)).toBeVisible();
}

/** Opens the form of a template slide from the add panel. */
export async function vorlageOeffnen(page: Page, name: string): Promise<void> {
  const panel = await panelOeffnen(page);
  await panel.getByRole('radio', { name: 'Vorlagen' }).check();
  await panel.getByRole('link', { name: `${name} …` }).click();
}

/** IT creates a location (panel „Standort anlegen“, then its page). */
export async function standortAnlegen(page: Page, name: string, kuerzel: string): Promise<void> {
  await page.goto('/verwaltung/standorte');
  await page.getByRole('button', { name: 'Standort anlegen' }).click();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Kürzel').fill(kuerzel);
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}
