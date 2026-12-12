import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { logout, openNav, einzelstueck, ssoLogin } from './helpers.ts';

const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

/** IT creates a group in area „Öffentlich“ and logs out again. */
async function gruppeAnlegen(page: Page, project: string): Promise<string> {
  const gruppe = `Gruppe ${project} ${rand()}`;
  await ssoLogin(page, 'it');
  await page.goto('/bildschirme/gruppen');
  await page.getByLabel('Name', { exact: true }).fill(gruppe);
  await page.getByRole('combobox', { name: 'Bereich' }).selectOption({ label: 'Öffentlich' });
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByRole('row', { name: new RegExp(gruppe) })).toBeVisible();
  await logout(page);
  return gruppe;
}

async function hochladen(page: Page, datei: string, name: string): Promise<void> {
  await page.getByLabel('Dateien auswählen').setInputFiles(einzelstueck(datei));
  // The name is prefilled from the file name and can be changed.
  const feld = page.getByLabel(`Name für „${datei}“`);
  await expect(feld).toHaveValue(datei.replace('.png', ''));
  await feld.fill(name);
  await page.getByRole('button', { name: 'Hochladen' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Hochgeladen. Die Datei wird jetzt umgerechnet.' }),
  ).toBeVisible();
  const zeile = page.getByRole('row', { name: new RegExp(name) });
  await expect(zeile).toBeVisible();
  // The worker converts the image; the list refreshes on its own.
  await expect(zeile.getByText('Fertig')).toBeVisible({ timeout: 30_000 });
}

test.describe('Inhalte und Zeitpläne', () => {
  test('Redaktion lädt Bilder hoch, baut eine Playlist und weist sie einer Gruppe zu', async ({
    page,
  }, info) => {
    test.setTimeout(120_000);
    const gruppe = await gruppeAnlegen(page, info.project.name);
    await ssoLogin(page, 'redaktion');

    await openNav(page);
    await page.getByRole('link', { name: 'Inhalte' }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'Medien' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    const a = `Motiv A ${rand()}`;
    const b = `Motiv B ${rand()}`;
    await hochladen(page, 'motiv-a.png', a);
    await hochladen(page, 'motiv-b.png', b);
    await expectNoSeriousA11yViolations(page);

    // Medium: focal point and both crops
    await page.getByRole('link', { name: a }).click();
    await expect(page.getByRole('heading', { level: 1, name: a })).toBeVisible();
    await expect(page.getByRole('img', { name: `${a}, Querformat` })).toBeVisible();
    await expect(page.getByRole('img', { name: `${a}, Hochformat` })).toBeVisible();
    await expect(page.getByText('Querformat · 1920 × 1080 Pixel')).toBeVisible();
    await page.getByLabel('Fokus von links (%)').fill('30');
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Gespeichert.' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    // Playlist
    const name = `Foyer ${rand()}`;
    await page.goto('/inhalte/playlists/neu');
    await expectNoSeriousA11yViolations(page);
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByRole('button', { name: 'Weiter: Folien' }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Playlist angelegt.' })).toBeVisible();

    for (const medium of [a, b]) {
      const wert = await page
        .getByRole('combobox', { name: 'Medium' })
        .locator('option', { hasText: medium })
        .getAttribute('value');
      await page.getByRole('combobox', { name: 'Medium' }).selectOption(wert!);
      await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
      await expect(page.getByRole('row', { name: new RegExp(medium) })).toBeVisible();
    }
    const zeilen = page.getByRole('table').getByRole('row');
    await expect(zeilen.nth(1)).toContainText(a);
    await expect(zeilen.nth(2)).toContainText(b);

    // Order with the arrow buttons: icon only, full name for screen readers, tooltip on
    // focus (from 0.63.0)
    const hoch = page.getByRole('button', { name: `Folie 2 „${b}“ nach oben` });
    await expect(hoch).toHaveAttribute('data-tip', 'Nach oben');
    await expect(hoch).toHaveText('');
    await hoch.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect.poll(() => hoch.evaluate((e) => getComputedStyle(e, '::after').opacity)).toBe('1');
    await page.keyboard.press('Escape');
    await expect.poll(() => hoch.evaluate((e) => getComputedStyle(e, '::after').opacity)).toBe('0');
    await hoch.click();
    await expect(zeilen.nth(1)).toContainText(b);
    await expect(zeilen.nth(2)).toContainText(a);

    // Duration of an image
    await page.getByLabel('Dauer in Sekunden, Folie 1').fill('15');
    await page.getByRole('button', { name: 'Dauer speichern, Folie 1' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Dauer gespeichert.' })).toBeVisible();
    await page.getByLabel('Dauer in Sekunden, Folie 2').fill('1');
    await page.getByRole('button', { name: 'Dauer speichern, Folie 2' }).click();
    await expect(page.getByText('zwischen 3 und 600 Sekunden')).toBeVisible();
    await expect(page.getByLabel('Dauer in Sekunden, Folie 2')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await expect(page.getByText(/2 Folien · 25 s/)).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    // Assign in the schedule
    await page.getByRole('link', { name: 'Im Zeitplan zuweisen' }).click();
    // the rejected duration is not saved: leaving asks first (from 0.56.0)
    await page
      .getByRole('dialog', { name: 'Seite verlassen?' })
      .getByRole('button', { name: 'Verlassen' })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Zeitpläne' })).toBeVisible();
    const bereich = page.getByRole('region', { name: gruppe });
    await expect(bereich.getByRole('combobox', { name: 'Playlist' })).toHaveValue(/[0-9a-f-]{36}/);
    await expect(
      bereich.getByRole('combobox', { name: 'Playlist' }).locator('option:checked'),
    ).toHaveText(name);
    await bereich.getByLabel('Von').fill('07:00');
    await bereich.getByLabel('Bis').fill('22:00');
    await bereich.getByRole('button', { name: 'Eintrag anlegen' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Eintrag angelegt.' })).toBeVisible();
    await expect(bereich.getByRole('row', { name: new RegExp(name) })).toContainText('täglich');
    await expect(bereich.getByRole('row', { name: new RegExp(name) })).toContainText(
      '07:00–22:00 Uhr',
    );

    // Overlap is refused and names the other entry.
    await bereich.getByLabel('Von').fill('08:00');
    await bereich.getByLabel('Bis').fill('09:00');
    await bereich.getByRole('button', { name: 'Eintrag anlegen' }).click();
    await expect(bereich.getByRole('alert')).toContainText(`Überschneidet sich mit „${name}“`);

    // Shutdown time: a new group has none; choosing fixed times shows the fields
    await expect(bereich.getByLabel('Keine Abschaltzeit (immer an)')).toBeChecked();
    await expect(bereich.getByLabel('Aus ab')).toHaveCount(0);
    await bereich.getByLabel('Aus zu festen Zeiten').check();
    await bereich.getByLabel('Aus ab').fill('23:00');
    await bereich.getByLabel('An um').fill('06:00');
    await bereich.getByRole('button', { name: 'Abschaltzeit speichern' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Abschaltzeit gespeichert.' }),
    ).toBeVisible();
    await expect(bereich.getByLabel('Aus ab')).toHaveValue('23:00');
    await expectNoSeriousA11yViolations(page);
    // switched off explicitly, then on again
    await bereich.getByLabel('Keine Abschaltzeit (immer an)').check();
    await bereich.getByRole('button', { name: 'Abschaltzeit speichern' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Abschaltzeit entfernt.' }),
    ).toBeVisible();
    await expect(bereich.getByLabel('Aus ab')).toHaveCount(0);
    await bereich.getByLabel('Aus zu festen Zeiten').check();
    await bereich.getByLabel('Aus ab').fill('23:00');
    await bereich.getByLabel('An um').fill('06:00');
    await bereich.getByRole('button', { name: 'Abschaltzeit speichern' }).click();
    await expect(bereich.getByLabel('Aus ab')).toHaveValue('23:00');

    // Time travel with the player UI: the images of the playlist play in the frame.
    await bereich.getByRole('link', { name: `Woche, Prüfung und Zeitreise für ${gruppe}` }).click();
    const reise = page.getByRole('region', { name: 'Zeitreise' });
    await reise.getByLabel('Uhrzeit').fill('12:00');
    await reise.getByLabel('Querformat').check();
    await reise.getByRole('button', { name: 'Anzeigen' }).click();
    const rahmen = page.frameLocator('iframe[title^="Vorschau der Player-Oberfläche"]');
    await expect(rahmen.getByTestId('wiedergabe')).toBeVisible();
    await expect
      .poll(() =>
        rahmen
          .locator('img')
          .first()
          .evaluate((i) => (i as HTMLImageElement).naturalWidth)
          // the slide may change (and the element go) between two polls
          .catch(() => 0),
      )
      .toBe(1920);

    // The playlist shows its assignment.
    await page.goto('/inhalte/playlists');
    await expect(page.getByRole('row', { name: new RegExp(name) })).toContainText('1 Eintrag');

    // End the entry (with confirmation)
    await page.goto('/zeitplaene');
    await bereich
      .getByRole('row', { name: new RegExp(name) })
      .getByRole('button', { name: 'Beenden' })
      .click();
    await expect(page.getByRole('dialog', { name: 'Eintrag beenden?' })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Beenden' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Eintrag beendet.' })).toBeVisible();
    await expect(bereich.getByRole('row', { name: new RegExp(name) })).toHaveCount(0);
  });

  test('Sonder-Eintrag, Eintrag aus dem Spielplan und verlängerte Abschaltzeit', async ({
    page,
  }, info) => {
    const gruppe = await gruppeAnlegen(page, info.project.name);
    await ssoLogin(page, 'redaktion');
    const name = `Abend ${rand()}`;
    await page.goto('/inhalte/playlists/neu');
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByRole('button', { name: 'Weiter: Folien' }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await page.getByRole('link', { name: 'Im Zeitplan zuweisen' }).click();
    const bereich = page.getByRole('region', { name: gruppe });

    // Special entry on a date
    await bereich.getByRole('radio', { name: 'Sonder' }).check();
    await expect(bereich.getByLabel('Datum')).toBeVisible();
    await expect(bereich.locator('[id^="eintrag-hinweis"]')).toContainText(
      'auch in der Abschaltzeit',
    );
    await bereich.getByLabel('Datum').fill('2099-12-24');
    await bereich.getByLabel('Von').fill('14:00');
    await bereich.getByLabel('Bis').fill('00:00');
    await bereich.getByRole('button', { name: 'Eintrag anlegen' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Eintrag angelegt.' })).toBeVisible();
    const sonder = bereich.getByRole('row').filter({ hasText: 'Do, 24.12.2099' });
    await expect(sonder).toContainText('Sonder');
    await expect(sonder).toContainText('14:00–24:00 Uhr');

    // Overlap on the same date is refused.
    await bereich.getByRole('radio', { name: 'Sonder' }).check();
    await bereich.getByLabel('Datum').fill('2099-12-24');
    await bereich.getByLabel('Von').fill('20:00');
    await bereich.getByLabel('Bis').fill('21:00');
    await bereich.getByRole('button', { name: 'Eintrag anlegen' }).click();
    await expect(bereich.getByRole('alert')).toContainText(
      'Überschneidet sich mit dem Sonder-Eintrag',
    );
    await expect(bereich.getByLabel('Datum')).toHaveValue('2099-12-24');

    // From the performance schedule: no times; the group shows no display group yet.
    await bereich.getByRole('radio', { name: 'Aus dem Spielplan' }).check();
    await expect(bereich.getByLabel('Von')).toHaveCount(0);
    await bereich.getByRole('button', { name: 'Eintrag anlegen' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Eintrag angelegt.' })).toBeVisible();
    await expect(bereich.getByText(/zeigt noch keine Anzeigegruppe/).first()).toBeVisible();
    await expect(
      bereich.getByRole('row').filter({ hasText: 'Einlass bis Vorstellungsende' }),
    ).toContainText('täglich mit Vorstellung');

    // Shutdown time, on during performances
    await bereich.getByLabel('Aus zu festen Zeiten').check();
    await bereich.getByLabel('Aus ab').fill('23:00');
    await bereich.getByLabel('An um').fill('06:00');
    await bereich.getByLabel('Bei Vorstellungen an').check();
    await bereich.getByRole('button', { name: 'Abschaltzeit speichern' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Abschaltzeit gespeichert.' }),
    ).toBeVisible();
    await page.reload();
    await expect(bereich.getByLabel('Bei Vorstellungen an')).toBeChecked();
    await expectNoSeriousA11yViolations(page);
  });

  test('Ausnahmen: anlegen für alle Gruppen oder eine, Überschneidung, löschen', async ({
    page,
  }, info) => {
    const gruppe = await gruppeAnlegen(page, info.project.name);
    await ssoLogin(page, 'redaktion');
    await page.goto('/zeitplaene');
    const bereich = page.getByRole('region', { name: 'Ausnahmen' });
    // A year per project, so runs do not collide.
    const jahr = { desktop: 2097, tablet: 2098, handy: 2099 }[info.project.name] ?? 2096;
    const name = `Betriebsferien ${rand()}`;
    await bereich.getByLabel('Name').fill(name);
    await bereich.getByLabel('Gilt für').selectOption({ label: 'Alle Gruppen' });
    await bereich.getByLabel('Erster Tag').fill(`${jahr}-07-20`);
    await bereich.getByLabel('Letzter Tag').fill(`${jahr}-07-31`);
    await bereich.getByLabel('An diesen Tagen').selectOption({ label: 'Displays aus' });
    await bereich.getByRole('button', { name: 'Ausnahme anlegen' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Ausnahme angelegt.' })).toBeVisible();
    const zeile = bereich.getByRole('row', { name: new RegExp(name) });
    await expect(zeile).toContainText(`20.7.${jahr} –`);
    await expect(zeile).toContainText('Alle Gruppen');
    await expect(zeile).toContainText('Displays aus');

    // Same days for all groups again: refused, the values stay.
    await bereich.getByLabel('Name').fill('Doppelt');
    await bereich.getByLabel('Erster Tag').fill(`${jahr}-07-30`);
    await bereich.getByLabel('Letzter Tag').fill(`${jahr}-08-02`);
    await bereich.getByRole('button', { name: 'Ausnahme anlegen' }).click();
    await expect(bereich.getByRole('alert')).toContainText(`Überschneidet sich mit „${name}“`);
    await expect(bereich.getByLabel('Name')).toHaveValue('Doppelt');

    // For one group the weekly plan applies.
    const offen = `Kasse offen ${rand()}`;
    await bereich.getByLabel('Name').fill(offen);
    await bereich.getByLabel('Gilt für').selectOption({ label: gruppe });
    await bereich.getByLabel('Erster Tag').fill(`${jahr}-07-20`);
    await bereich.getByLabel('Letzter Tag').fill(`${jahr}-07-20`);
    await bereich.getByLabel('An diesen Tagen').selectOption({ label: 'Wochenplan gilt' });
    await bereich.getByRole('button', { name: 'Ausnahme anlegen' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Ausnahme angelegt.' })).toBeVisible();
    await expect(bereich.getByRole('row', { name: new RegExp(offen) })).toContainText(gruppe);
    await expectNoSeriousA11yViolations(page);

    for (const n of [name, offen]) {
      await bereich
        .getByRole('row', { name: new RegExp(n) })
        .getByRole('button', { name: 'Löschen' })
        .click();
      await page.getByRole('dialog').getByRole('button', { name: 'Löschen' }).click();
      await expect(bereich.getByRole('row', { name: new RegExp(n) })).toHaveCount(0);
    }
  });

  test('Woche, Prüfung und Zeitreise einer Gruppe', async ({ page }, info) => {
    const gruppe = await gruppeAnlegen(page, info.project.name);
    await ssoLogin(page, 'redaktion');
    const name = `Leer ${rand()}`;
    await page.goto('/inhalte/playlists/neu');
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByRole('button', { name: 'Weiter: Folien' }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await page.getByRole('link', { name: 'Im Zeitplan zuweisen' }).click();
    const karte = page.getByRole('region', { name: gruppe });
    await karte.getByLabel('Von').fill('07:00');
    await karte.getByLabel('Bis').fill('22:00');
    await karte.getByRole('button', { name: 'Eintrag anlegen' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Eintrag angelegt.' })).toBeVisible();
    await karte.getByRole('link', { name: `Woche, Prüfung und Zeitreise für ${gruppe}` }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: `Zeitplan: ${gruppe}` }),
    ).toBeVisible();

    // Check: the playlist has no slides; gaps without a shutdown time
    const pruefung = page.getByRole('region', { name: 'Prüfung' });
    await expect(pruefung).toContainText(`„${name}“ hat keine Folien.`);
    await expect(pruefung).toContainText('Jeden Tag 00:00–07:00, 22:00–24:00 Uhr nur Rückfall');

    // Week: seven days, levels can be opened
    const woche = page.getByRole('region', { name: /^Woche / });
    await expect(woche.getByRole('heading', { level: 3 })).toHaveCount(7);
    await expect(woche.getByText(`07:00–22:00: „${name}“ (Feste Uhrzeit)`).first()).toBeAttached();
    await woche.getByText('Ebenen').first().click();
    await expect(woche.getByText('Abschaltzeit', { exact: true }).first()).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await woche.getByRole('link', { name: 'Nächste Woche' }).click();
    await expect(page.getByRole('link', { name: 'Vorherige Woche' })).toBeVisible();

    // Time travel
    const reise = page.getByRole('region', { name: 'Zeitreise' });
    await reise.getByLabel('Uhrzeit').fill('12:00');
    await reise.getByRole('button', { name: 'Anzeigen' }).click();
    await expect(reise.getByRole('status')).toContainText(`12:00 Uhr: „${name}“`);
    await expect(reise.getByRole('status')).toContainText('Feste Uhrzeit');
    await reise.getByLabel('Uhrzeit').fill('23:00');
    await reise.getByRole('button', { name: 'Anzeigen' }).click();
    await expect(reise.getByRole('status')).toContainText('23:00 Uhr: Rückfall');
    // The real player UI in the frame, from the chosen moment
    const rahmen = page.frameLocator('iframe[title^="Vorschau der Player-Oberfläche"]');
    await expect(rahmen.getByTestId('rueckfall')).toBeVisible();
    await expect(rahmen.getByTestId('rueckfall')).toContainText('23:0');
    await reise.getByLabel('Hochformat').check();
    await reise.getByRole('button', { name: 'Anzeigen' }).click();
    await expect(page.locator('.vorschau--hoch iframe')).toBeVisible();
    await expect(rahmen.getByTestId('rueckfall')).toBeVisible();
    // Groups that are not visible: nothing
    const fremd = await page.request.get(
      '/vorschau/player/00000000-0000-4000-8000-000000000999/quer/api/manifest',
    );
    expect(fremd.status()).toBe(404);
    await expectNoSeriousA11yViolations(page);
  });

  test('Playlist-Assistent: Grunddaten, Folien, mehreren Gruppen zuweisen, prüfen', async ({
    page,
  }, info) => {
    const g1 = await gruppeAnlegen(page, info.project.name);
    const g2 = await gruppeAnlegen(page, info.project.name);
    await ssoLogin(page, 'redaktion');
    await page.goto('/inhalte/playlists');
    await page.getByRole('link', { name: 'Playlist anlegen' }).click();
    const schritte = page.getByRole('navigation', { name: 'Schritte des Assistenten' });
    await expect(schritte.locator('[aria-current="step"]')).toContainText('Grunddaten');
    await expectNoSeriousA11yViolations(page);
    const name = `Assistent ${rand()}`;
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByLabel('Querformat').check();
    await page.getByRole('button', { name: 'Weiter: Folien' }).click();

    // Step 2: the playlist page, guided
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(schritte.locator('[aria-current="step"]')).toContainText('Folien');
    await page.getByRole('link', { name: 'Weiter: Zuweisen' }).click();

    // Step 3: two groups, Mon–Fri
    await expect(schritte.locator('[aria-current="step"]')).toContainText('Zuweisen');
    await page.getByRole('button', { name: 'Zuweisen und weiter' }).click();
    await expect(page.getByRole('alert')).toContainText('Wähle mindestens eine Gruppe.');
    await page.getByRole('checkbox', { name: new RegExp(g1) }).check();
    await page.getByRole('checkbox', { name: new RegExp(g2) }).check();
    await page.getByLabel('Mo–Fr').check();
    await page.getByLabel('Von').fill('08:00');
    await page.getByLabel('Bis').fill('18:00');
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: 'Zuweisen und weiter' }).click();

    // Step 4: summary, hints, preview
    await expect(
      page.getByRole('status').filter({ hasText: '2 Gruppen zugewiesen.' }),
    ).toBeVisible();
    await expect(schritte.locator('[aria-current="step"]')).toContainText('Prüfen');
    const zusammenfassung = page.getByRole('region', { name: 'Zusammenfassung' });
    await expect(zusammenfassung).toContainText(`${g1}: Mo–Fr 08:00–18:00 Uhr`);
    await expect(zusammenfassung).toContainText(`${g2}: Mo–Fr 08:00–18:00 Uhr`);
    await expect(page.getByRole('region', { name: 'Hinweise' })).toContainText('keine Folien');
    await expect(page.locator('iframe[title^="Vorschau Querformat"]')).toBeVisible();
    await expect(page.locator('iframe[title^="Vorschau Hochformat"]')).toHaveCount(0);
    await expect(
      page.frameLocator('iframe[title^="Vorschau Querformat"]').getByTestId('rueckfall'),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    // Assigning the same again: nothing saved, the message names the group
    await schritte.getByRole('link', { name: /Zuweisen/ }).click();
    await page.getByRole('checkbox', { name: new RegExp(g1) }).check();
    await page.getByLabel('Mo–Fr').check();
    await page.getByLabel('Von').fill('09:00');
    await page.getByLabel('Bis').fill('10:00');
    await page.getByRole('button', { name: 'Zuweisen und weiter' }).click();
    await expect(page.getByRole('alert')).toContainText(`Gruppe „${g1}“: Überschneidet sich`);

    // A copy starts with the slides of the original
    await page.goto('/inhalte/playlists/neu');
    await page.getByLabel('Name', { exact: true }).fill(`${name} Kopie`);
    const quelle = await page
      .getByLabel('Beginnen mit')
      .locator('option', { hasText: `Kopie von ${name} (` })
      .getAttribute('value');
    await page.getByLabel('Beginnen mit').selectOption(quelle!);
    await page.getByRole('button', { name: 'Weiter: Folien' }).click();
    await expect(page.getByRole('heading', { level: 1, name: `${name} Kopie` })).toBeVisible();
  });

  test('mehrere Dateien auf einmal, mit Hinweisen vor dem Hochladen', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    await page.goto('/inhalte/medien');
    const motivA = einzelstueck('motiv-a.png');
    await page.getByLabel('Dateien auswählen').setInputFiles([motivA, einzelstueck('motiv-b.png')]);
    const liste = page.getByRole('list', { name: 'Ausgewählte Dateien' });
    await expect(liste.getByRole('listitem')).toHaveCount(2);
    // 1920 × 1080: too small for portrait and a narrow cut there
    await expect(liste.getByRole('listitem').first()).toContainText('Für das Hochformat zu klein');
    await expect(liste.getByRole('listitem').first()).toContainText('Querbild');
    // preview of the chosen file (CSP allows blob: for it)
    await expect
      .poll(() =>
        liste
          .locator('.miniatur img')
          .first()
          .evaluate((i: HTMLImageElement) => i.naturalWidth),
      )
      .toBe(1920);
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: test.info().outputPath('upload.png'), fullPage: true });
    const a = `Mehrfach A ${Date.now()}`;
    const b = `Mehrfach B ${Date.now()}`;
    await page.getByLabel('Name für „motiv-a.png“').fill(a);
    await page.getByLabel('Name für „motiv-b.png“').fill('');
    await page.getByRole('button', { name: '2 Dateien hochladen' }).click();
    // a missing name stops before anything is sent
    await expect(page.getByLabel('Name für „motiv-b.png“')).toBeFocused();
    await expect(liste).toContainText('Fehlt: Gib einen Namen ein.');
    await page.getByLabel('Name für „motiv-b.png“').fill(b);
    await page.getByRole('button', { name: '2 Dateien hochladen' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: '2 Dateien hochgeladen.' }),
    ).toBeVisible();
    await expect(liste).toHaveCount(0);
    await expect(page.getByRole('row', { name: new RegExp(a) })).toBeVisible();
    await expect(page.getByRole('row', { name: new RegExp(b) })).toBeVisible();

    // The same file again: recognised before the upload, with a link to the medium
    await page.getByLabel('Dateien auswählen').setInputFiles(motivA);
    const zeile = liste.getByRole('listitem');
    await expect(zeile).toContainText('Schon vorhanden als');
    await expect(zeile.getByRole('link', { name: `„${a}“` })).toBeVisible();
    await page.getByRole('button', { name: 'Hochladen' }).click();
    await expect(page.getByRole('alert')).toContainText('Wähle mindestens eine Datei aus.');
    await expectNoSeriousA11yViolations(page);
  });

  test('Upload lehnt Dateien ab, die kein Bild und kein Video sind', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    await page.goto('/inhalte/medien');
    await page.getByLabel('Dateien auswählen').setInputFiles({
      name: 'notiz.png',
      mimeType: 'image/png',
      buffer: Buffer.from('Das ist nur Text, kein Bild.'),
    });
    await page.getByRole('button', { name: 'Hochladen' }).click();
    const eintrag = page.getByRole('list', { name: 'Ausgewählte Dateien' }).getByRole('listitem');
    await expect(eintrag).toContainText('Fehler: Nur Bilder (JPEG, PNG, WebP) und Videos');
    await expectNoSeriousA11yViolations(page);
    // removed from the list, nothing left to upload
    await eintrag.getByRole('button', { name: '„notiz.png“ entfernen' }).click();
    await expect(eintrag).toHaveCount(0);
    await page.getByRole('button', { name: 'Hochladen' }).click();
    await expect(page.getByRole('alert')).toContainText('Wähle mindestens eine Datei aus.');
  });

  test('Upload ohne Anmeldung oder von fremder Seite wird abgewiesen', async ({
    page,
    request,
  }) => {
    const ohne = await request.post('/inhalte/medien/hochladen?bereich=x&name=y', {
      data: Buffer.from('x'),
      maxRedirects: 0,
    });
    expect(ohne.status()).toBe(303);
    await ssoLogin(page, 'redaktion');
    const fremd = await page.request.post(
      '/inhalte/medien/hochladen?bereich=00000000-0000-4000-8000-000000000000&name=y',
      { data: Buffer.from('x'), headers: { Origin: 'https://fremd.example.com' } },
    );
    expect(fremd.status()).toBe(403);
  });
});
