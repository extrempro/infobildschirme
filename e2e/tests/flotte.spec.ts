import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { simPlayer, zufallsCode } from '../../apps/server/tests/support/sim-player.ts';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { ssoLogin, gruppeAnlegenSeite, standortAnlegen } from './helpers.ts';

const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

test.describe('Flotte & Diagnose', () => {
  test('IT sieht die Flotte, filtert, exportiert und öffnet die Diagnose', async ({
    page,
    request,
  }, info) => {
    // a term of a description list with exactly this text
    const begriff = (text: string) =>
      page.getByText(text, { exact: true }).and(page.getByRole('term'));
    await ssoLogin(page, 'it');
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible();

    // A paired screen that never connected.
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
    const name = `Diagnose-Test ${rand()}`;
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByRole('combobox', { name: 'Standort' }).selectOption({ label: standort });
    await page
      .getByRole('combobox', { name: 'Gruppe' })
      .selectOption({ label: `${gruppe} (Öffentlich)` });
    await page.getByRole('button', { name: 'Koppeln', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

    // Fleet via the sub navigation (visible on every width)
    await page
      .getByRole('navigation', { name: 'Unterbereiche: Bildschirme' })
      .getByRole('link', { name: 'Flotte', exact: true })
      .click();
    await expect(page).toHaveTitle('Flotte – Bildschirme – Infobildschirme');
    await expect(page.getByRole('heading', { level: 1, name: 'Flotte' })).toBeVisible();
    const kennzahlen = page.getByRole('list', { name: 'Kennzahlen' });
    await expect(kennzahlen).toContainText('Player');
    await expect(kennzahlen).toContainText('Mit Hinweisen');
    await expect(kennzahlen).toContainText('Update bereit');
    // most urgent first
    await expect(page.getByRole('region', { name: 'Braucht Aufmerksamkeit' })).toContainText(
      'Noch nie verbunden',
    );
    const tabelle = page.getByRole('table', {
      name: 'Player mit Zustand, Software und Messwerten',
    });
    const zeile = tabelle.getByRole('row').filter({ hasText: name });
    await expect(zeile).toContainText('Noch nie verbunden');
    await expectNoSeriousA11yViolations(page);

    // Filter: a screen that never connected has a hint.
    const filter = page.getByRole('navigation', { name: 'Player filtern' });
    await filter.getByRole('link', { name: /^Mit Hinweisen/ }).click();
    await expect(page).toHaveURL(/filter=hinweise/);
    await expect(filter.getByRole('link', { name: /^Mit Hinweisen/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
    await expect(zeile).toBeVisible();

    // Excel export
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: 'Als Excel exportieren' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^flotte-\d{4}-\d{2}-\d{2}\.xlsx$/);
    const datei = await readFile((await download.path())!);
    expect(datei.subarray(0, 2).toString()).toBe('PK');

    // Diagnose with tabs
    await zeile.getByRole('link', { name }).click();
    await expect(page).toHaveTitle(`Diagnose ${name} – Bildschirme – Infobildschirme`);
    const bereiche = page.getByRole('navigation', { name: 'Diagnose-Bereich' });
    await expect(bereiche.getByRole('link', { name: 'System' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByText('Temperatur · 24 Std.')).toBeVisible();
    // at a glance, sections, missing values with their reason, RAM and CPU curves
    const blick = page.getByRole('region', { name: 'Auf einen Blick' });
    for (const k of ['Erreichbar', 'Anzeige', 'Inhalte', 'Netz']) {
      await expect(blick.getByText(k, { exact: true })).toBeVisible();
    }
    for (const t of ['Gerät', 'Hardware jetzt', 'Verlauf']) {
      await expect(page.getByRole('heading', { level: 3, name: t })).toBeVisible();
    }
    for (const feld of [
      'Modell',
      'Software',
      'Laufzeit',
      'Uhr',
      'Bildschirm-Signal',
      'Display-Steuerung',
      'Secure Boot',
      'Temperatur',
      'Speicher',
      'Arbeitsspeicher',
      'CPU-Last',
      'Datenträger',
    ]) {
      await expect(begriff(feld)).toBeVisible();
    }
    await expect(page.getByText('noch nicht gemeldet').first()).toBeVisible();
    await expect(page.getByText('Arbeitsspeicher · 24 Std.')).toBeVisible();
    // largest programs on demand
    await expect(page.getByRole('heading', { level: 3, name: 'Größte Programme' })).toBeVisible();
    await expect(page.getByText('Noch nicht abgefragt.')).toBeVisible();
    await expect(page.getByText('CPU-Last · 24 Std.')).toBeVisible();
    await expect(page.getByText('Keine Werte in diesem Zeitraum.').first()).toBeVisible();
    // reachability and 7-day view
    await expect(page.getByText('Erreichbar · 24 Std.')).toBeVisible();
    const zeitraum = page.getByRole('navigation', { name: 'Zeitraum der Verläufe' });
    await zeitraum.getByRole('link', { name: '7 Tage' }).click();
    await expect(page).toHaveURL(/zeitraum=7t/);
    await expect(zeitraum.getByRole('link', { name: '7 Tage' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByText('Temperatur · 7 Tage')).toBeVisible();
    await expect(page.getByText('Erreichbar · 7 Tage')).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await bereiche.getByRole('link', { name: 'Netzwerk' }).click();
    for (const t of ['Verbindung', 'Qualität · 24 Stunden', 'Kopplung']) {
      await expect(page.getByRole('heading', { level: 3, name: t })).toBeVisible();
    }
    for (const feld of [
      'Zertifikat',
      'Gerätekennung',
      'Paketverlust',
      'Verbindungsabbrüche',
      'Namensauflösung',
    ]) {
      await expect(begriff(feld)).toBeVisible();
    }
    await expectNoSeriousA11yViolations(page);

    await bereiche.getByRole('link', { name: 'Wiedergabe' }).click();
    for (const t of ['Jetzt', 'Inhalte', 'Update']) {
      await expect(page.getByRole('heading', { level: 3, name: t })).toBeVisible();
    }
    for (const feld of [
      'Stand',
      'Letzter Folienwechsel',
      'Bildprüfung',
      'Oberfläche',
      'Letzter Abgleich',
      'Prüfsummenfehler',
    ]) {
      await expect(begriff(feld)).toBeVisible();
    }
    // „Update jetzt“ only with a released, waiting update (not reported here).
    await expect(page.getByRole('button', { name: /jetzt einspielen/ })).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);

    await bereiche.getByRole('link', { name: 'Ereignisse' }).click();
    const ereignisse = page.getByRole('table', {
      name: 'Ereignisse der letzten 14 Tage, neueste zuerst',
    });
    await expect(ereignisse.getByRole('row').filter({ hasText: 'Gekoppelt' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    // Command from the diagnosis is logged as an event.
    await page.getByRole('button', { name: 'Identifizieren' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Befehl gesendet.' })).toBeVisible();
    await expect(page).toHaveURL(/reiter=ereignisse/);
    await page.reload();
    await expect(
      ereignisse.getByRole('row').filter({ hasText: '„Identifizieren“ gesendet' }),
    ).toBeVisible();
    // Filter by kind with counts
    const arten = page.getByRole('navigation', { name: 'Ereignisse filtern' });
    await arten.getByRole('link', { name: /^Befehle/ }).click();
    await expect(page).toHaveURL(/art=befehle/);
    await expect(arten.getByRole('link', { name: /^Befehle/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(ereignisse.getByRole('row').filter({ hasText: 'Gekoppelt' })).toHaveCount(0);
    await expect(
      ereignisse.getByRole('row').filter({ hasText: '„Identifizieren“ gesendet' }),
    ).toBeVisible();
    await arten.getByRole('link', { name: /^Alle/ }).click();
    await expect(ereignisse.getByRole('row').filter({ hasText: 'Gekoppelt' })).toBeVisible();
    // Restarting asks first
    await page.getByRole('button', { name: 'Player neu starten' }).click();
    const frage = page.getByRole('dialog', { name: 'Player neu starten?' });
    await expect(frage).toBeVisible();
    await frage.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(frage).toBeHidden();

    // Screenshot and logs: buttons, empty states, requests are logged.
    await expect(page.getByRole('region', { name: 'Screenshot' })).toContainText(
      'Noch kein Screenshot.',
    );
    await expect(page.getByText('Noch keine Logs angefordert.')).toBeVisible();
    await page.getByRole('button', { name: 'Logs der letzten Stunde anfordern' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Befehl gesendet.' })).toBeVisible();
    // wait for the answer, otherwise the reload may cancel the request
    const gesendet = page.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().includes('/diagnose'),
    );
    await page.getByRole('button', { name: 'Neuen Screenshot anfordern' }).click();
    await gesendet;
    await page.reload();
    await expect(ereignisse.getByRole('row').filter({ hasText: '„Logs“ gesendet' })).toBeVisible();
    await expect(
      ereignisse.getByRole('row').filter({ hasText: '„Screenshot“ gesendet' }),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    // Self test: sent as a command, the result comes with „Letzte Befehle“.
    await page.getByRole('button', { name: 'Selbsttest' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Befehl gesendet.' })).toBeVisible();
    await page.reload();
    await expect(
      ereignisse.getByRole('row').filter({ hasText: '„Selbsttest“ gesendet' }),
    ).toBeVisible();

    // Display check (0.105.0): command, and the row in „System“ before any result
    await page.getByRole('button', { name: 'Display prüfen' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Befehl gesendet.' })).toBeVisible();
    await page.reload();
    await expect(
      ereignisse.getByRole('row').filter({ hasText: '„Display prüfen“ gesendet' }),
    ).toBeVisible();

    // Test pattern from the diagnosis; display on/off only with HDMI-CEC (not reported here).
    await page
      .getByRole('region', { name: 'Fernaktionen' })
      .getByRole('button', { name: 'Prozesse anzeigen' })
      .click();
    await expect(page.getByRole('status').filter({ hasText: 'Befehl gesendet.' })).toBeVisible();
    await page.reload();
    await expect(
      ereignisse.getByRole('row').filter({ hasText: '„Prozesse“ gesendet' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Testbild' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Befehl gesendet.' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Display (aus|an)$/ })).toHaveCount(0);
    await expect(
      page.getByText(
        /Display aus\/an gibt es nur, wenn der Player das Display über RS232 oder HDMI-CEC/,
      ),
    ).toBeVisible();

    // Bulk action: tick rows, choose the action, confirm with the number, send.
    await page.goto('/bildschirme/flotte');
    const haken = page.getByRole('checkbox', {
      name: new RegExp(`^${name} \\(S-\\d+\\) auswählen$`),
    });
    const leiste = page.getByRole('group', { name: 'Sammelaktion' });
    await expect(leiste.getByRole('button', { name: 'Weiter' })).toBeDisabled();
    await haken.check();
    await expect(leiste).toContainText('1 ausgewählt');
    // „Update jetzt“ only reaches players with an update waiting: none here.
    await leiste.getByLabel('Aktion').selectOption({ label: 'Update jetzt einspielen' });
    await leiste.getByRole('button', { name: 'Weiter' }).click();
    const sammel = page.getByRole('region', { name: 'Sammelaktion bestätigen' });
    await expect(sammel).toContainText('an 0 Player senden');
    await expect(sammel).toContainText('Kein ausgewählter Player hat ein freigegebenes Update');
    await expect(sammel.getByRole('button', { name: /senden/ })).toHaveCount(0);
    await sammel.getByRole('link', { name: 'Abbrechen' }).click();
    await haken.check();
    await leiste.getByLabel('Aktion').selectOption({ label: 'Identifizieren' });
    await leiste.getByRole('button', { name: 'Weiter' }).click();
    await expect(sammel).toContainText('„Identifizieren“ an 1 Player senden');
    await expect(sammel).toContainText(name);
    await expectNoSeriousA11yViolations(page);
    await sammel.getByRole('button', { name: 'An 1 Player senden' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Befehl an 1 Player gesendet.' }),
    ).toBeVisible();
    await expect(page).toHaveURL(/gesendet=1/);

    // Detail page links to the diagnosis.
    await page.goto('/bildschirme/flotte');
    await page.getByRole('link', { name }).click();
    await page.getByRole('link', { name: 'Bildschirm öffnen' }).click();
    await expect(page.getByRole('link', { name: 'Diagnose öffnen' })).toBeVisible();
  });
});
