import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { gruppeAnlegenSeite, logout, ssoLogin } from './helpers.ts';

// Notes (0.98.0): notes run at places (groups) as a band or a slide of their own. The editors
// release a group for the staff and keep templates; the staff write notes from them.
const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
const toast = (page: Page, text: string) =>
  expect(page.getByRole('status').filter({ hasText: text })).toBeVisible();

/** A group in „Öffentlich“ (as IT); returns the address of its schedule. */
async function ort(page: Page, name: string): Promise<string> {
  await gruppeAnlegenSeite(page, name, 'Öffentlich');
  return page.url().replace('/bildschirme/gruppen/', '/zeitplaene/');
}

async function freigeben(page: Page, zeitplan: string) {
  await page.goto(zeitplan);
  const karte = page.getByRole('region', { name: 'Hinweise' });
  await karte.getByRole('checkbox', { name: /Personal darf hier Hinweise zeigen/ }).check();
  await toast(page, 'Das Personal darf hier Hinweise zeigen.');
  await expect(
    karte.getByRole('checkbox', { name: /Personal darf hier Hinweise zeigen/ }),
  ).toBeChecked();
}

test.describe('Hinweise', () => {
  test('Redaktion: Ort freigeben, Vorlage, Hinweis zeigen, ändern, beenden', async ({
    page,
  }, info) => {
    await ssoLogin(page, 'it');
    const name = `Ort ${info.project.name} ${rand()}`;
    const zeitplan = await ort(page, name);
    await logout(page);

    await ssoLogin(page, 'redaktion');
    await freigeben(page, zeitplan);
    await expect(page.getByRole('region', { name: 'Hinweise' })).toContainText(
      'Gerade läuft hier kein Hinweis.',
    );
    await expectNoSeriousA11yViolations(page);

    // a template
    const vorlage = `Bar zu ${rand()}`;
    await page.goto('/inhalte/hinweise/vorlagen');
    await expect(page.getByRole('heading', { level: 1, name: 'Textvorlagen' })).toBeVisible();
    await page.getByRole('button', { name: 'Textvorlage anlegen' }).click();
    const neu = page.getByRole('region', { name: 'Neue Textvorlage' });
    const bereich = neu.getByRole('combobox', { name: 'Bereich' });
    if (await bereich.count()) await bereich.selectOption({ label: 'Öffentlich' });
    await neu.getByLabel('Titel').fill(vorlage);
    await neu.getByRole('radio', { name: 'Bar' }).check();
    await expectNoSeriousA11yViolations(page);
    await neu.getByRole('button', { name: 'Anlegen' }).click();
    await toast(page, `Textvorlage „${vorlage}“ angelegt.`);
    await expect(page.getByRole('link', { name: vorlage })).toBeVisible();

    // the list starts from the template
    await page.goto('/inhalte/hinweise');
    await expect(page.getByRole('heading', { level: 1, name: 'Hinweise' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page
      .getByRole('region', { name: 'Schnell aus einer Textvorlage' })
      .getByRole('link', { name: vorlage })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Hinweis schreiben' })).toBeVisible();
    await expect(page.getByLabel('Titel')).toHaveValue(vorlage);
    await expect(page.getByRole('radio', { name: 'Bar' })).toBeChecked();
    const zusammenfassung = page.getByTestId('hinweis-zusammenfassung');
    // a single place is chosen already
    await page.getByRole('checkbox', { name: new RegExp(name) }).check();
    await expect(zusammenfassung).toContainText(
      `In ${name} hängt noch kein Bildschirm – der Hinweis erscheint dort, sobald einer hängt, bis heute 24 Uhr.`,
    );
    await expectNoSeriousA11yViolations(page);

    // leaving with changes asks first
    await page.getByLabel('Text (freiwillig)').fill('Heute geschlossen.');
    await page.getByRole('navigation', { name: 'Pfad' }).getByRole('link').first().click();
    const frage = page.getByRole('dialog', { name: 'Seite verlassen?' });
    await expect(frage).toBeVisible();
    await frage.getByRole('button', { name: 'Bleiben' }).click();

    // empty title: message at the field, toast, focus – the other choices stay
    await page.getByLabel('Titel').fill('');
    await page.getByRole('radio', { name: /Eigene Folie/ }).check();
    await page.getByRole('button', { name: 'Hinweis zeigen' }).click();
    await toast(page, 'Nicht gespeichert – prüfe die markierten Felder.');
    await expect(page.getByLabel('Titel')).toBeFocused();
    await expect(page.getByText('Gib einen Titel ein.')).toBeVisible();
    await expect(page.getByRole('radio', { name: /Eigene Folie/ })).toBeChecked();
    await expect(page.getByRole('checkbox', { name: new RegExp(name) })).toBeChecked();
    await expect(page.getByTestId('hinweis-vorschau')).toHaveAttribute('data-art', 'folie');

    const titel = `Bar heute zu ${rand()}`;
    await page.getByLabel('Titel').fill(titel);
    await page.getByRole('radio', { name: 'Morgen' }).check();
    await page.getByRole('button', { name: 'Hinweis zeigen' }).click();
    await expect(page).toHaveURL(/\/inhalte\/hinweise\?gespeichert=neu$/);
    await toast(page, 'Hinweis wird gezeigt.');
    const zeile = page.getByTestId('laeuft').getByRole('listitem').filter({ hasText: titel });
    await expect(zeile).toContainText(name);
    await expect(zeile).toContainText('bis morgen 24 Uhr');
    await expect(zeile).toContainText('Folie');

    // change: values come back, saving keeps them
    await zeile.getByRole('link', { name: titel }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Hinweis ändern' })).toBeVisible();
    await expect(page.getByRole('radio', { name: /Eigene Folie/ })).toBeChecked();
    await expect(page.getByText(/Läuft seit heute/)).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('radio', { name: /Band unten/ }).check();
    await page.getByLabel('Text (freiwillig)').fill('Bitte die Bar im Foyer nutzen.');
    await page.getByRole('button', { name: 'Speichern' }).click();
    await toast(page, 'Hinweis gespeichert.');
    await expect(zeile).toContainText('Band');

    // the group's schedule counts it
    await page.goto(zeitplan);
    await expect(page.getByRole('region', { name: 'Hinweise' })).toContainText(
      'Gerade läuft hier 1 Hinweis.',
    );

    // end it: it moves to „Abgelaufen“, from where it can run again
    await page.goto('/inhalte/hinweise');
    // diagnosis (see below): script errors and the reload of the data after the action
    const protokoll: string[] = [];
    page.on('pageerror', (e) => protokoll.push(`Skriptfehler: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') protokoll.push(`Konsole: ${m.text().slice(0, 160)}`);
    });
    page.on('response', async (r) => {
      if (!r.url().includes('/inhalte/hinweise')) return;
      const daten = r.url().includes('__data.json') || r.request().method() === 'POST';
      const text = daten ? await r.text().catch(() => '') : '';
      // the part around the title: shows in which list it came and its start and end
      const i = text.indexOf(titel);
      protokoll.push(
        `${new Date().toISOString()} ${r.request().method()} ${new URL(r.url()).pathname}${new URL(r.url()).search} → ${r.status()} Date: ${r.headers()['date'] ?? '–'}` +
          (daten ? ` | ${i < 0 ? 'ohne Titel' : text.slice(Math.max(0, i - 400), i + 300)}` : ''),
      );
    });
    await zeile.getByRole('button', { name: 'Beenden' }).click();
    await page
      .getByRole('dialog', { name: 'Hinweis beenden?' })
      .getByRole('button', { name: 'Beenden' })
      .click();
    await toast(page, `„${titel}“ beendet.`);
    try {
      await expect(zeile).toHaveCount(0);
    } catch (fehler) {
      // Diagnosis for the CI (seen only there, desktop and tablet): is only the page stale,
      // or does the server still list the note as running – and until when?
      console.log('DIAGNOSE Uhr Test:', new Date().toISOString());
      console.log('DIAGNOSE Ablauf:', JSON.stringify(protokoll));
      console.log('DIAGNOSE Zeile nach Beenden:', await zeile.allInnerTexts());
      // stale data (counts unchanged) or a stale display (counts right, row still there)?
      console.log(
        'DIAGNOSE Überschriften:',
        await page.getByRole('heading', { level: 2 }).allInnerTexts(),
      );
      await page.reload();
      console.log('DIAGNOSE nach Neuladen:', await zeile.count(), await zeile.allInnerTexts());
      console.log(
        'DIAGNOSE Abgelaufen:',
        await page.getByTestId('abgelaufen').getByRole('listitem').allInnerTexts(),
      );
      throw fehler;
    }
    await page.getByRole('heading', { level: 2, name: /^Abgelaufen/ }).click();
    const alt = page.getByTestId('abgelaufen').getByRole('listitem').filter({ hasText: titel });
    await expect(alt).toContainText('endete heute');
    await alt.getByRole('link', { name: 'Erneut zeigen' }).click();
    await expect(page.getByLabel('Titel')).toHaveValue(titel);
    await expect(page.getByRole('checkbox', { name: new RegExp(name) })).toBeChecked();

    // clean up the template
    await page.goto('/inhalte/hinweise/vorlagen');
    await page.getByRole('button', { name: `Textvorlage „${vorlage}“ löschen` }).click();
    await page
      .getByRole('dialog', { name: 'Textvorlage löschen?' })
      .getByRole('button', { name: 'Löschen' })
      .click();
    await toast(page, `Textvorlage „${vorlage}“ gelöscht.`);
  });

  test('Rolle „Hinweise schreiben“: nur freigegebene Orte (Ansicht als)', async ({
    page,
  }, info) => {
    await ssoLogin(page, 'it');
    const frei = `Frei ${info.project.name} ${rand()}`;
    const zu = `Zu ${info.project.name} ${rand()}`;
    const zeitplan = await ort(page, frei);
    await ort(page, zu);
    await freigeben(page, zeitplan);

    await page.goto('/verwaltung/ansicht');
    const rolle = page.getByRole('region', { name: 'Als Rolle' });
    await rolle.getByLabel('Rolle').selectOption({ label: 'Hinweise schreiben' });
    await rolle.getByLabel('Bereich').selectOption({ label: 'Öffentlich' });
    await rolle.getByRole('button', { name: 'Ansicht starten' }).click();

    await expect(page).toHaveURL(/\/inhalte\/hinweise$/);
    await expect(page.getByRole('link', { name: 'Textvorlagen bearbeiten' })).toHaveCount(0);
    for (const n of ['Übersicht', 'Bildschirme', 'Inhalte', 'Zeitpläne', 'Verwaltung']) {
      await expect(page.getByRole('link', { name: n, exact: true })).toHaveCount(0);
    }
    await expectNoSeriousA11yViolations(page);

    await page.getByRole('link', { name: 'Hinweis schreiben' }).first().click();
    await expect(page.getByRole('checkbox', { name: new RegExp(frei) })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: new RegExp(zu) })).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);

    for (const pfad of [
      zeitplan,
      '/inhalte/hinweise/vorlagen',
      '/inhalte/medien',
      '/inhalte/playlists',
      '/bildschirme',
    ]) {
      const r = await page.goto(pfad);
      expect(r?.status(), pfad).toBe(403);
    }
  });
});
