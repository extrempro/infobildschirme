import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { invite, ssoLogin, uniqueEmail } from './helpers.ts';

// Verwaltung › Benutzer: delete accounts (detail page and selection), clean-up setting.

test('Konto auf der Detailseite löschen', async ({ page }, info) => {
  await ssoLogin(page, 'it');
  const name = `[Partner ${info.project.name} ${Date.now()}]`;
  await invite(page, { name, email: uniqueEmail('loeschen', info.project.name) });

  await page.goto('/verwaltung/benutzer');
  await page.getByRole('link', { name, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(page.getByText('der Link der offenen Einladung gilt dann nicht mehr')).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  await page.getByRole('button', { name: 'Konto löschen' }).click();
  const dialog = page.getByRole('dialog', { name: 'Konto löschen?' });
  await expect(dialog).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await dialog.getByRole('button', { name: 'Löschen' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Benutzer' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Konto gelöscht.' })).toBeVisible();
  await expect(page.getByRole('link', { name, exact: true })).toHaveCount(0);
});

test('Eigenes Konto hat keinen Löschknopf', async ({ page }) => {
  await ssoLogin(page, 'it');
  await page.goto('/verwaltung/benutzer');
  await page.getByRole('link', { name: '[Name IT]', exact: true }).click();
  await expect(page.getByText('Dein eigenes Konto kannst du nicht löschen.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Konto (trotzdem )?löschen/ })).toHaveCount(0);
});

test('Mehrere Konten auswählen und löschen', async ({ page }, info) => {
  await ssoLogin(page, 'it');
  const stamm = `${info.project.name} ${Date.now()}`;
  const namen = [`[Partner A ${stamm}]`, `[Partner B ${stamm}]`];
  for (const [i, n] of namen.entries()) {
    await invite(page, { name: n, email: uniqueEmail(`sammel-${i}`, info.project.name) });
  }
  await page.goto('/verwaltung/benutzer');
  await expectNoSeriousA11yViolations(page);
  for (const n of namen) await page.getByRole('checkbox', { name: `${n} auswählen` }).check();
  const sammel = page.getByRole('group', { name: 'Sammelaktion' });
  await expect(sammel).toContainText('2 ausgewählt');
  await sammel.getByRole('button', { name: 'Auswahl löschen' }).click();
  const dialog = page.getByRole('dialog', { name: '2 Konten löschen?' });
  await dialog.getByRole('button', { name: 'Löschen' }).click();
  await expect(page.getByRole('status').filter({ hasText: '2 Konten gelöscht.' })).toBeVisible();
  for (const n of namen)
    await expect(page.getByRole('link', { name: n, exact: true })).toHaveCount(0);
  await expect(sammel).toHaveCount(0);
});

test('Filter und Aufräumen einstellen', async ({ page }, info) => {
  // The setting is global: only one profile changes it.
  test.skip(info.project.name !== 'desktop', 'globale Einstellung nur in einem Profil');
  await ssoLogin(page, 'it');
  await page.goto('/verwaltung/benutzer');
  const filter = page.getByRole('navigation', { name: 'Konten filtern' });
  await filter.getByRole('link', { name: /^Ohne Rolle/ }).click();
  await expect(page).toHaveURL(/filter=ohne-rolle/);
  await expect(filter.getByRole('link', { name: /^Ohne Rolle/ })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByRole('link', { name: '[Name IT]', exact: true })).toHaveCount(0);

  const an = page.getByRole('checkbox', { name: 'Aufräumen eingeschaltet' });
  const tage = page.getByLabel('Ohne Anmeldung seit (Tagen)');
  await tage.fill('5');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Gib eine Zahl zwischen 30 und 730 Tagen ein.')).toBeVisible();
  await expect(tage).toHaveAttribute('aria-invalid', 'true');

  // unsaved change asks before leaving
  await tage.fill('120');
  await page.getByRole('link', { name: 'SSO-Gruppen' }).first().click();
  const frage = page.getByRole('dialog', { name: 'Seite verlassen?' });
  await expect(frage).toBeVisible();
  await frage.getByRole('button', { name: 'Bleiben' }).click();

  await an.check();
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Aufräumen gespeichert.' }),
  ).toBeVisible();
  // the state stays right after saving, without reload
  await expect(an).toBeChecked();
  await expect(tage).toHaveValue('120');
  await expect(page.getByText(/Beim nächsten Lauf betroffen/)).toBeVisible();
  await page.reload();
  await expect(an).toBeChecked();
  await expect(tage).toHaveValue('120');
  await expectNoSeriousA11yViolations(page);

  // back to the default
  await an.uncheck();
  await tage.fill('90');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Aufräumen gespeichert.' }),
  ).toBeVisible();
  await expect(an).not.toBeChecked();
});
