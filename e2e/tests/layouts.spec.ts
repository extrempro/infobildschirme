import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin } from './helpers.ts';

const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

// Layouts & zones per group (spec 7.3): only the IT.
test.describe('Layouts und Zonen', () => {
  test('IT wählt Layout, Seitenleiste und Fußleiste je Gruppe', async ({ page }, info) => {
    await ssoLogin(page, 'it');
    const gruppe = `Gruppe ${info.project.name} ${rand()}`;
    await page.goto('/bildschirme/gruppen');
    await page.getByLabel('Name', { exact: true }).fill(gruppe);
    await page.getByRole('combobox', { name: 'Bereich' }).selectOption({ label: 'Öffentlich' });
    await page.getByRole('button', { name: 'Anlegen' }).click();
    await expect(page.getByRole('row', { name: new RegExp(gruppe) })).toBeVisible();

    await page.goto('/bildschirme/layouts');
    await expect(page.getByRole('heading', { level: 1, name: 'Layouts & Zonen' })).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Gruppe wählen' })
      .getByRole('link', { name: new RegExp(gruppe) })
      .click();
    await expect(
      page.getByRole('heading', { level: 2, name: `Layout für „${gruppe}“` }),
    ).toBeVisible();
    await expect(page.getByRole('radio', { name: /^Vollbild Nur die Playlist/ })).toBeChecked();
    // full screen: no side or foot options
    await expect(page.getByRole('group', { name: 'Fußleiste' })).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);

    // foot without any part: error
    await page.getByRole('radio', { name: /^Vollbild \+ Fußleiste/ }).check();
    const fuss = page.getByRole('group', { name: 'Fußleiste' });
    await fuss.getByRole('checkbox', { name: 'Uhr und Datum' }).uncheck();
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByRole('alert')).toContainText(
      'Wähle mindestens einen Inhalt für die Fußleiste.',
    );

    // side bar with the week, foot with clock and next performance
    await page.getByRole('radio', { name: /^Haupt \+ Seitenleiste/ }).check();
    const seite = page.getByRole('group', { name: 'Seitenleiste' });
    await seite.getByRole('radio', { name: 'Nächste Vorstellungen der Woche' }).check();
    await fuss.getByRole('checkbox', { name: 'Uhr und Datum' }).check();
    await fuss.getByRole('checkbox', { name: 'Nächste Vorstellung heute' }).check();
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: `Layout für „${gruppe}“ gespeichert.` }),
    ).toBeVisible();
    await page.reload();
    await expect(page.getByRole('radio', { name: /^Haupt \+ Seitenleiste/ })).toBeChecked();
    await expect(
      seite.getByRole('radio', { name: 'Nächste Vorstellungen der Woche' }),
    ).toBeChecked();
    await expect(fuss.getByRole('checkbox', { name: 'Nächste Vorstellung heute' })).toBeChecked();
    await expect(fuss.getByRole('checkbox', { name: 'Logo' })).not.toBeChecked();
    await expectNoSeriousA11yViolations(page);
  });

  test('die Redaktion sieht die Seite nicht', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    const r = await page.goto('/bildschirme/layouts');
    expect(r?.status()).toBe(403);
  });
});
