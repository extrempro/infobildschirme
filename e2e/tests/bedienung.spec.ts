import { expect, test } from '@playwright/test';
import { simPlayer, zufallsCode } from '../../apps/server/tests/support/sim-player.ts';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { gruppeAnlegenSeite, ssoLogin, standortAnlegen } from './helpers.ts';

const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

test('Bedienung: Bildschirm wird Terminal für das Intranet und zurück', async ({
  page,
  request,
}, info) => {
  await ssoLogin(page, 'it');
  const standort = `Standort ${info.project.name} ${rand()}`;
  const gruppe = `Gruppe ${info.project.name} ${rand()}`;
  await standortAnlegen(page, standort, `st-${rand()}`);
  await gruppeAnlegenSeite(page, gruppe, 'Öffentlich');
  const player = await simPlayer();
  const code = zufallsCode();
  const anfrage = await request.post('/api/player/v1/kopplung', {
    data: { code, csr: player.csrPem, geraetekennung: player.kennung },
  });
  expect(anfrage.status()).toBe(201);
  await page.goto('/bildschirme/koppeln');
  await page.getByLabel('Code vom Display').fill(code);
  await page.getByRole('button', { name: 'Gerät suchen' }).click();
  const name = `Terminal ${rand()}`;
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Querformat', { exact: true }).check();
  await page.getByRole('combobox', { name: 'Standort' }).selectOption({ label: standort });
  await page
    .getByRole('combobox', { name: 'Gruppe' })
    .selectOption({ label: `${gruppe} (Öffentlich)` });
  await page.getByRole('button', { name: 'Koppeln', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  const fakten = page.getByRole('region', { name: 'Fakten' });
  await expect(fakten).toContainText('Geräteart Bildschirm');

  await page.getByRole('link', { name: 'Bedienung öffnen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Bedienung' })).toBeVisible();
  const bildschirm = page.getByRole('radio', { name: 'Bildschirm' });
  const terminal = page.getByRole('radio', { name: 'Terminal' });
  const adresse = page.getByLabel('Adresse der Terminalansicht im Intranet');
  const speichern = page.getByRole('button', { name: 'Speichern' });
  await expect(bildschirm).toBeChecked();
  await expect(adresse).toHaveCount(0);
  await expectNoSeriousA11yViolations(page);

  // error at the field, with focus; the entry stays
  await terminal.check();
  await adresse.fill('http://intranet.example.com/terminal');
  await speichern.click();
  await expect(page.getByText('Die Adresse muss mit https:// beginnen.')).toBeVisible();
  await expect(adresse).toHaveAttribute('aria-invalid', 'true');
  await expect(adresse).toBeFocused();
  await expect(adresse).toHaveValue('http://intranet.example.com/terminal');
  await expectNoSeriousA11yViolations(page);

  // unsaved changes ask before leaving
  const pfad = page.getByRole('navigation', { name: 'Pfad' });
  await pfad.getByRole('link', { name }).click();
  const frage = page.getByRole('dialog', { name: 'Seite verlassen?' });
  await expect(frage).toBeVisible();
  await frage.getByRole('button', { name: 'Bleiben' }).click();

  await adresse.fill('https://intranet.example.com/terminal');
  await speichern.click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Gespeichert als Terminal.' }),
  ).toBeVisible();
  // stays right after saving, without reload
  await expect(terminal).toBeChecked();
  await expect(adresse).toHaveValue('https://intranet.example.com/terminal');
  await expect(page.getByText('Am Gerät noch ohne Wirkung:')).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await page.reload();
  await expect(terminal).toBeChecked();
  await expect(adresse).toHaveValue('https://intranet.example.com/terminal');
  await pfad.getByRole('link', { name }).click();
  await expect(fakten).toContainText('Terminal (Intranet)');
  await expectNoSeriousA11yViolations(page);

  // and back: the page says that the address goes
  await page.getByRole('link', { name: 'Bedienung öffnen' }).click();
  await bildschirm.check();
  await expect(page.getByText('wird die Adresse der Terminalansicht gelöscht')).toBeVisible();
  await speichern.click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Gespeichert als Bildschirm.' }),
  ).toBeVisible();
  await expect(bildschirm).toBeChecked();
  await expect(page.getByText('Am Gerät noch ohne Wirkung:')).toHaveCount(0);
});

test('Bedienung ist nur für die IT', async ({ page }) => {
  await ssoLogin(page, 'redaktion');
  const antwort = await page.goto('/bildschirme/00000000-0000-4000-8000-000000000000/bedienung');
  expect(antwort?.status()).toBe(403);
});
