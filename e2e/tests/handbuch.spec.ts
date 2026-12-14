import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin } from './helpers.ts';

// Handbook per role (0.96.0): „i“ next to headings opens the side panel; the handbook page
// shows the own chapters first, the others on request, and finds topics.

test('Hilfe am Thema und Handbuch je Rolle', async ({ page }) => {
  await ssoLogin(page, 'redaktion');
  await page.goto('/inhalte/medien');
  const knopf = page.getByRole('button', { name: 'Hilfe: Medien' });
  await knopf.click();
  const panel = page.getByTestId('hilfe-panel');
  await expect(panel.getByRole('heading', { name: 'Medien hochladen' })).toBeFocused();
  await expect(knopf).toHaveAttribute('aria-expanded', 'true');
  await expect(panel).toContainText('Fokuspunkt');
  await expectNoSeriousA11yViolations(page);

  // Esc closes and gives the focus back
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(knopf).toBeFocused();

  // „Im Handbuch weiterlesen“ opens the topic in the handbook
  await knopf.click();
  await panel.getByRole('link', { name: 'Im Handbuch weiterlesen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Medien hochladen' })).toBeVisible();
  await expect(panel).toHaveCount(0);
  const nav = page.getByRole('navigation', { name: 'Handbuch' });
  await expect(nav.getByRole('heading', { name: 'Redaktion' })).toBeVisible();
  await expect(nav.getByRole('heading', { name: /Verwaltung \(IT\)/ })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'Medien hochladen' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByRole('link', { name: 'Medien öffnen' })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // other roles on request
  await nav.getByRole('link', { name: 'Alle Rollen' }).click();
  await expect(nav.getByRole('heading', { name: 'Verwaltung (IT) (andere Rolle)' })).toBeVisible();

  // search
  await page.getByLabel('Im Handbuch suchen').fill('abschaltzeit');
  await expect(nav.getByRole('status')).toContainText('Treffer');
  await nav.getByRole('link', { name: 'Abschaltzeit' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Abschaltzeit' })).toBeVisible();
  await page
    .getByRole('link', { name: /Wiedergabe: alle gleich oder versetzt/ })
    .last()
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Wiedergabe: alle gleich oder versetzt' }),
  ).toBeVisible();

  // /handbuch starts with the first topic of the own chapter
  await page.goto('/handbuch');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Einstieg 1: So denkt das System' }),
  ).toBeVisible();
});

test('IT sieht ihr Kapitel zuerst; unbekanntes Thema gibt 404', async ({ page }) => {
  await ssoLogin(page, 'it');
  await page.goto('/handbuch');
  const nav = page.getByRole('navigation', { name: 'Handbuch' });
  await expect(nav.getByRole('heading').first()).toHaveText('Verwaltung (IT)');
  const r = await page.goto('/handbuch/gibt.es-nicht');
  expect(r?.status()).toBe(404);
});
