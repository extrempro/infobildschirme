import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import {
  logout,
  openNav,
  einzelstueck,
  ssoLogin,
  gruppeAnlegenSeite,
  folienHinzufuegen,
  folienListe,
  unterbereich,
} from './helpers.ts';

const rand = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

/** IT creates a group in area „Öffentlich“ and logs out again. */
async function gruppeAnlegen(page: Page, project: string): Promise<string> {
  const gruppe = `Gruppe ${project} ${rand()}`;
  await ssoLogin(page, 'it');
  await gruppeAnlegenSeite(page, gruppe, 'Öffentlich');
  await logout(page);
  return gruppe;
}

/** Opens the upload area (behind „Dateien hochladen“ in the title bar). */
async function uploadOeffnen(page: Page): Promise<void> {
  const knopf = page.getByRole('button', { name: 'Dateien hochladen' });
  if ((await knopf.getAttribute('aria-expanded')) !== 'true') await knopf.click();
}

async function hochladen(page: Page, datei: string, name: string): Promise<void> {
  await uploadOeffnen(page);
  await page.getByLabel('Dateien auswählen').setInputFiles(einzelstueck(datei));
  // The name is prefilled from the file name and can be changed.
  const feld = page.getByLabel(`Name für „${datei}“`);
  await expect(feld).toHaveValue(datei.replace('.png', ''));
  await feld.fill(name);
  await page.getByRole('button', { name: 'Hochladen', exact: true }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Hochgeladen. Die Datei wird jetzt umgerechnet.' }),
  ).toBeVisible();
  const kachel = page
    .getByRole('list', { name: 'Medien' })
    .getByRole('listitem')
    .filter({ hasText: name });
  await expect(kachel).toBeVisible();
  // The worker converts the image; the list refreshes on its own.
  await expect(kachel.getByText('Unbenutzt')).toBeVisible({ timeout: 30_000 });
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
    // „Inhalte“ opens the playlists (0.128.0); media via the grouped side bar
    await expect(page.getByRole('heading', { level: 1, name: 'Playlists' })).toBeVisible();
    await unterbereich(page, 'Medien');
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
    // one format at a time in the display frame, focal point as third view
    await expect(page.getByRole('img', { name: `${a}, Querformat` })).toBeVisible();
    await expect(page.getByText('Querformat · 1920 × 1080 Pixel', { exact: true })).toBeVisible();
    const ansicht = page.getByRole('group', { name: 'Ansicht' });
    await ansicht.getByRole('button', { name: 'Hoch', exact: true }).click();
    await expect(page.getByRole('img', { name: `${a}, Hochformat` })).toBeVisible();
    await expect(page.getByText(/links und rechts fallen zusammen \d+ % weg/)).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await ansicht.getByRole('button', { name: 'Fokuspunkt' }).click();
    await page.getByLabel('Fokus von links (%)').fill('30');
    await page.getByRole('button', { name: 'Fokuspunkt speichern' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Gespeichert.' })).toBeVisible();
    // credit and „usable until“, file facts, usage, original
    await page.getByLabel(/Bildnachweis/).fill('Foto: [Name]');
    await page.getByLabel(/Nutzbar bis/).fill('2030-01-31');
    await page.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Gespeichert.' })).toBeVisible();
    await expect(page.getByLabel(/Bildnachweis/)).toHaveValue('Foto: [Name]');
    await expect(page.getByLabel(/Nutzbar bis/)).toHaveValue('2030-01-31');
    // unsaved credit: leaving asks
    await page.getByLabel(/Bildnachweis/).fill('Foto: geändert');
    await page
      .getByRole('navigation', { name: 'Pfad' })
      .getByRole('link', { name: 'Medien' })
      .click();
    const verlassen = page.getByRole('dialog', { name: 'Seite verlassen?' });
    await verlassen.getByRole('button', { name: 'Bleiben' }).click();
    await expect(page.getByLabel(/Bildnachweis/)).toHaveValue('Foto: geändert');
    await page.getByLabel(/Bildnachweis/).fill('Foto: [Name]');
    const datei = page.getByRole('region', { name: 'Datei' });
    await expect(datei).toContainText('PNG · 1920 × 1080 Pixel');
    await expect(page.getByRole('region', { name: /Verwendet in/ })).toContainText(
      'Nirgends verwendet.',
    );
    const [original] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: 'Original herunterladen' }).click(),
    ]);
    expect(original.suggestedFilename()).toBe(`${a}.png`);
    await expectNoSeriousA11yViolations(page);

    // Playlist
    const name = `Foyer ${rand()}`;
    await page.goto('/inhalte/playlists/neu');
    await expectNoSeriousA11yViolations(page);
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByRole('button', { name: 'Weiter: Folien' }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Playlist angelegt.' })).toBeVisible();

    // several media at once in the add panel
    await page.getByRole('button', { name: 'Folien hinzufügen', exact: true }).click();
    await expectNoSeriousA11yViolations(page);
    await folienHinzufuegen(page, [a, b]);
    await expect(
      page.getByRole('status').filter({ hasText: '2 Folien hinzugefügt.' }),
    ).toBeVisible();
    const zeilen = folienListe(page).getByRole('listitem');
    await expect(zeilen.nth(0)).toContainText(a);
    await expect(zeilen.nth(1)).toContainText(b);

    // Order with the arrow buttons: icon only, full name for screen readers, tooltip on
    // focus; saved together with the durations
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
    await expect(zeilen.nth(0)).toContainText(b);
    await expect(zeilen.nth(1)).toContainText(a);
    const leiste = page.getByTestId('speicherleiste');
    await expect(leiste).toContainText('Ungespeicherte Änderungen');
    // „Verwerfen“ restores the saved order
    await leiste.getByRole('button', { name: 'Verwerfen' }).click();
    await expect(zeilen.nth(0)).toContainText(a);
    await expect(leiste).toHaveCount(0);

    // Live sorting by keyboard: grip, space, arrow, space
    const griff = page.getByRole('button', { name: `Folie 2 „${b}“ verschieben` });
    await griff.focus();
    await page.keyboard.press('Space');
    await expect(griff).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Space');
    await expect(zeilen.nth(0)).toContainText(b);

    // Durations: one second more with „+“, an invalid one is marked at the field
    await page.getByLabel('Dauer in Sekunden, Folie 1').fill('15');
    await page.getByRole('button', { name: 'Folie 2 eine Sekunde länger' }).click();
    await expect(page.getByLabel('Dauer in Sekunden, Folie 2')).toHaveValue('11');
    await page.getByLabel('Dauer in Sekunden, Folie 2').fill('1');
    await expect(page.getByLabel('Dauer in Sekunden, Folie 2')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    // the save bar says why it cannot be saved (0.133.7)
    await expect(leiste).toContainText(
      'So nicht speicherbar – Folie 2: zwischen 3 und 600 Sekunden.',
    );
    await leiste.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByText('zwischen 3 und 600 Sekunden').first()).toBeVisible();
    // four digits and the error at the field: the name keeps its width (0.133.7)
    await page.getByLabel('Dauer in Sekunden, Folie 2').fill('1200');
    const titel = (await zeilen.nth(1).locator('.titel').boundingBox())!;
    expect(titel.width).toBeGreaterThan(100);
    await page.getByLabel('Dauer in Sekunden, Folie 2').fill('10');
    await expectNoSeriousA11yViolations(page);
    await leiste.getByRole('button', { name: 'Speichern' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Reihenfolge und Dauer gespeichert.' }),
    ).toBeVisible();
    await expect(leiste).toHaveCount(0);
    // the saved state is there right away and after a reload
    await expect(page.getByTestId('playlist-kopf')).toContainText('2 Folien · 25 s');
    await page.reload();
    await expect(zeilen.nth(0)).toContainText(b);
    await expect(page.getByLabel('Dauer in Sekunden, Folie 1')).toHaveValue('15');

    // Live sorting with the pointer: the other row slides aside while dragging
    const g1 = page.getByRole('button', { name: `Folie 1 „${b}“ verschieben` });
    const box = (await g1.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 120, { steps: 8 });
    await expect(folienListe(page).getByTestId('folie-nr').first()).toHaveText('2');
    await page.mouse.up();
    await expect(zeilen.nth(0)).toContainText(a);
    await expect(leiste).toBeVisible();
    await leiste.getByRole('button', { name: 'Speichern' }).click();
    await expect(leiste).toHaveCount(0);

    // A cancelled confirmation is no unsaved change: after changing the selection,
    // leaving does not ask
    const hier = page.url();
    const auswahl = page.getByRole('toolbar', { name: 'Auswahl' });
    await page.getByRole('checkbox', { name: `Folie 2 „${b}“ auswählen` }).check();
    await auswahl.getByRole('button', { name: 'Entfernen' }).click();
    await page
      .getByRole('dialog', { name: 'Folie entfernen?' })
      .getByRole('button', { name: 'Abbrechen' })
      .click();
    await page.getByRole('checkbox', { name: `Folie 1 „${a}“ auswählen` }).check();
    await page
      .getByRole('navigation', { name: 'Pfad' })
      .getByRole('link', { name: 'Playlists' })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Playlists' })).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Seite verlassen?' })).toHaveCount(0);
    await page.goto(hier);

    // Removing over the selection asks first
    await page.getByRole('checkbox', { name: `Folie 2 „${b}“ auswählen` }).check();
    await auswahl.getByRole('button', { name: 'Entfernen' }).click();
    await page
      .getByRole('dialog', { name: 'Folie entfernen?' })
      .getByRole('button', { name: 'Entfernen' })
      .click();
    await expect(page.getByRole('status').filter({ hasText: 'Folie entfernt.' })).toBeVisible();
    await expect(zeilen).toHaveCount(1);
    await folienHinzufuegen(page, [b]);

    // Assign in the schedule
    await page.getByRole('link', { name: 'Im Zeitplan zuweisen' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Zeitpläne' })).toBeVisible();
    await expect(page.getByText(`Wähle die Gruppe, auf der „${name}“ laufen soll.`)).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('link', { name: gruppe, exact: true }).click();
    const panel = page.getByRole('region', { name: 'Eintrag hinzufügen' });
    await expect(panel.getByLabel('Playlist').locator('option:checked')).toHaveText(name);
    await panel.getByLabel('Von', { exact: true }).fill('07:00');
    await panel.getByLabel('Bis', { exact: true }).fill('22:00');
    await panel.getByRole('button', { name: 'Eintrag anlegen' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Eintrag angelegt.' })).toBeVisible();
    await expect(panel).toHaveCount(0);
    const eintraege = page.getByRole('region', { name: 'Einträge' });
    await expect(eintraege.getByRole('listitem').filter({ hasText: name })).toContainText(
      'täglich · 07:00–22:00 Uhr',
    );

    // Overlap is refused and names the other entry.
    await page.getByRole('link', { name: 'Eintrag hinzufügen' }).click();
    await panel.getByLabel('Von', { exact: true }).fill('08:00');
    await panel.getByLabel('Bis', { exact: true }).fill('09:00');
    await panel.getByRole('button', { name: 'Eintrag anlegen' }).click();
    await expect(panel.getByRole('alert')).toContainText(`Überschneidet sich mit „${name}“`);
    await panel.getByRole('link', { name: 'Abbrechen' }).click();
    await expect(panel).toHaveCount(0);

    // Shutdown time: a new group has none; „Ändern“ opens the form
    const abschalt = page.getByRole('region', { name: 'Abschaltzeit' });
    await expect(abschalt).toContainText('Keine Abschaltzeit');
    await abschalt.getByRole('button', { name: 'Abschaltzeit ändern' }).click();
    await expect(abschalt.getByLabel('Keine Abschaltzeit (immer an)')).toBeChecked();
    await expect(abschalt.getByLabel('Aus ab')).toHaveCount(0);
    await abschalt.getByLabel('Aus zu festen Zeiten').check();
    await abschalt.getByLabel('Aus ab').fill('23:00');
    await abschalt.getByLabel('An um').fill('06:00');
    await abschalt.getByRole('button', { name: 'Abschaltzeit speichern' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Abschaltzeit gespeichert.' }),
    ).toBeVisible();
    await expect(abschalt).toContainText('Aus 23:00 – 06:00 Uhr');
    await expectNoSeriousA11yViolations(page);
    // switched off explicitly
    await abschalt.getByRole('button', { name: 'Abschaltzeit ändern' }).click();
    await abschalt.getByLabel('Keine Abschaltzeit (immer an)').check();
    await abschalt.getByRole('button', { name: 'Abschaltzeit speichern' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Abschaltzeit entfernt.' }),
    ).toBeVisible();
    await expect(abschalt).toContainText('Keine Abschaltzeit');

    // Time travel with the player UI: the images of the playlist play in the frame.
    await page.getByRole('link', { name: 'Zeitreise' }).click();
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
    const gruppenSeite = page.url().split('?')[0]!;

    // The playlist shows its assignment.
    await page.goto('/inhalte/playlists');
    await expect(page.getByRole('row', { name: new RegExp(name) })).toContainText('1 Eintrag');

    // The day overview shows the group with what plays; the row opens the group.
    await page.goto('/zeitplaene');
    const zeile = page.getByRole('row', { name: new RegExp(gruppe) });
    await expect(zeile).toContainText(name);
    await expectNoSeriousA11yViolations(page);

    // End the entry (icon in the row, with confirmation)
    await page.goto(gruppenSeite);
    await eintraege.getByRole('button', { name: `Eintrag „${name}“ beenden` }).click();
    await expect(page.getByRole('dialog', { name: 'Eintrag beenden?' })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Beenden' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Eintrag beendet.' })).toBeVisible();
    await expect(eintraege.getByRole('listitem').filter({ hasText: name })).toHaveCount(0);
  });

  test('Sonder-Eintrag, Eintrag aus dem Spielplan, Bearbeiten mit Vorschau', async ({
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
    await page.getByRole('link', { name: gruppe, exact: true }).click();
    const panel = page.getByRole('region', { name: 'Eintrag hinzufügen' });
    const eintraege = page.getByRole('region', { name: 'Einträge' });

    // Special entry on a date
    await panel.getByText('Sonder (ein Datum)').click();
    await expect(panel.getByLabel('Datum', { exact: true })).toBeVisible();
    await expect(panel.locator('#eintrag-hinweis')).toContainText('auch in der Abschaltzeit');
    await panel.getByLabel('Datum', { exact: true }).fill('2099-12-24');
    await panel.getByLabel('Von', { exact: true }).fill('14:00');
    await panel.getByLabel('Bis', { exact: true }).fill('00:00');
    await panel.getByRole('button', { name: 'Eintrag anlegen' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Eintrag angelegt.' })).toBeVisible();
    const sonder = eintraege.getByRole('listitem').filter({ hasText: '24.12.2099' });
    await expect(sonder).toContainText('Sonder');
    await expect(sonder).toContainText('14:00–24:00 Uhr');

    // Overlap on the same date is refused, the values stay.
    await page.getByRole('link', { name: 'Eintrag hinzufügen' }).click();
    await panel.getByLabel('Playlist').selectOption({ label: name });
    await panel.getByText('Sonder (ein Datum)').click();
    await panel.getByLabel('Datum', { exact: true }).fill('2099-12-24');
    await panel.getByLabel('Von', { exact: true }).fill('20:00');
    await panel.getByLabel('Bis', { exact: true }).fill('21:00');
    await panel.getByRole('button', { name: 'Eintrag anlegen' }).click();
    await expect(panel.getByRole('alert')).toContainText(
      'Überschneidet sich mit dem Sonder-Eintrag',
    );
    await expect(panel.getByLabel('Datum', { exact: true })).toHaveValue('2099-12-24');

    // From the performance schedule: no times, at least one venue.
    await panel.getByText('Bei Vorstellung').click();
    await expect(panel.getByLabel('Von', { exact: true })).toHaveCount(0);
    const orte = panel.getByRole('group', { name: 'Vorstellungen in' });
    await panel.getByRole('button', { name: 'Eintrag anlegen' }).click();
    await expect(orte).toContainText('Wähle mindestens eine Spielstätte.');
    await orte.getByRole('checkbox', { name: 'Spielstätte A' }).check();
    await panel.getByRole('button', { name: 'Eintrag anlegen' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Eintrag angelegt.' })).toBeVisible();
    const vorstellung = eintraege.getByRole('listitem').filter({ hasText: 'bei Vorstellung in' });
    await expect(vorstellung).toContainText(
      'täglich bei Vorstellung in Spielstätte A · Einlass bis Ende',
    );

    // Edit: fixed times from 09:00, the week shows the change dashed before saving
    await vorstellung.getByRole('link', { name: `Eintrag „${name}“ bearbeiten` }).click();
    const bearbeiten = page.getByRole('region', { name: `Eintrag bearbeiten: ${name}` });
    await expect(bearbeiten).toBeVisible();
    await bearbeiten.getByText('Feste Uhrzeit').click();
    await bearbeiten.getByLabel('Von', { exact: true }).fill('09:00');
    await bearbeiten.getByLabel('Bis', { exact: true }).fill('10:00');
    const woche = page.getByRole('region', { name: /^Woche / });
    await expect(
      woche.getByText(/09:00–10:00: „.*“ \(Feste Uhrzeit\), neu oder geändert/).first(),
    ).toBeAttached();
    await expect(page.getByText('Neu oder geändert', { exact: true })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await bearbeiten.getByRole('button', { name: 'Speichern' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Eintrag gespeichert.' }),
    ).toBeVisible();
    await expect(bearbeiten).toHaveCount(0);
    await expect(
      eintraege.getByRole('listitem').filter({ hasText: '09:00–10:00 Uhr' }),
    ).toHaveCount(1);
    await expect(
      eintraege.getByRole('listitem').filter({ hasText: 'bei Vorstellung in' }),
    ).toHaveCount(0);

    // Shutdown time, on during performances
    const abschalt = page.getByRole('region', { name: 'Abschaltzeit' });
    await abschalt.getByRole('button', { name: 'Abschaltzeit ändern' }).click();
    await abschalt.getByLabel('Aus zu festen Zeiten').check();
    await abschalt.getByLabel('Aus ab').fill('23:00');
    await abschalt.getByLabel('An um').fill('06:00');
    await abschalt.getByLabel('Bei Vorstellungen an').check();
    await abschalt
      .getByRole('group', { name: 'Vorstellungen in' })
      .getByRole('checkbox', { name: 'Spielstätte A' })
      .check();
    await abschalt.getByRole('button', { name: 'Abschaltzeit speichern' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Abschaltzeit gespeichert.' }),
    ).toBeVisible();
    await page.reload();
    await expect(abschalt).toContainText('bei Vorstellungen an (Spielstätte A)');
  });

  test('Ausnahmen: anlegen für alle Gruppen oder eine, Überschneidung, löschen', async ({
    page,
  }, info) => {
    const gruppe = await gruppeAnlegen(page, info.project.name);
    await ssoLogin(page, 'redaktion');
    await page.goto('/zeitplaene');
    await page.getByRole('link', { name: /^Ausnahmen \(\d+\)$/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Ausnahmen' })).toBeVisible();
    await page.getByRole('button', { name: 'Ausnahme anlegen' }).click();
    const neu = page.getByRole('region', { name: 'Ausnahme anlegen' });
    const liste = page.getByRole('region', { name: 'Anstehende Ausnahmen' });
    // A year per project, so runs do not collide.
    const jahr = { desktop: 2097, tablet: 2098, handy: 2099 }[info.project.name] ?? 2096;
    const name = `Betriebsferien ${rand()}`;
    // leaving with a half-filled form asks first
    await neu.getByLabel('Name').click();
    await neu.getByLabel('Name').fill(name);
    await page
      .getByRole('navigation', { name: 'Pfad' })
      .getByRole('link', { name: 'Zeitpläne' })
      .click();
    await page
      .getByRole('dialog', { name: 'Seite verlassen?' })
      .getByRole('button', { name: 'Bleiben' })
      .click();
    await expect(neu.getByLabel('Name')).toHaveValue(name);
    await neu.getByLabel('Gilt für').selectOption({ label: 'Alle Gruppen' });
    await neu.getByLabel('Erster Tag').fill(`${jahr}-07-20`);
    await neu.getByLabel('Letzter Tag').fill(`${jahr}-07-31`);
    await neu.getByLabel('An diesen Tagen').selectOption({ label: 'Displays aus' });
    await neu.getByRole('button', { name: 'Ausnahme anlegen' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Ausnahme angelegt.' })).toBeVisible();
    const zeile = liste.getByRole('row', { name: new RegExp(name) });
    await expect(zeile).toContainText(`20.7.${jahr} –`);
    await expect(zeile).toContainText('Alle Gruppen');
    await expect(zeile).toContainText('Displays aus');

    // Same days for all groups again: refused, the values stay.
    await page.getByRole('button', { name: 'Ausnahme anlegen' }).click();
    await neu.getByLabel('Name').fill('Doppelt');
    await neu.getByLabel('Erster Tag').fill(`${jahr}-07-30`);
    await neu.getByLabel('Letzter Tag').fill(`${jahr}-08-02`);
    await neu.getByRole('button', { name: 'Ausnahme anlegen' }).click();
    await expect(neu.getByRole('alert')).toContainText(`Überschneidet sich mit „${name}“`);
    await expect(neu.getByLabel('Name')).toHaveValue('Doppelt');

    // For one group the weekly plan applies.
    const offen = `Kasse offen ${rand()}`;
    await neu.getByLabel('Name').fill(offen);
    await neu.getByLabel('Gilt für').selectOption({ label: gruppe });
    await neu.getByLabel('Erster Tag').fill(`${jahr}-07-20`);
    await neu.getByLabel('Letzter Tag').fill(`${jahr}-07-20`);
    await neu.getByLabel('An diesen Tagen').selectOption({ label: 'Wochenplan gilt' });
    await neu.getByRole('button', { name: 'Ausnahme anlegen' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Ausnahme angelegt.' })).toBeVisible();
    await expect(liste.getByRole('row', { name: new RegExp(offen) })).toContainText(gruppe);
    await expectNoSeriousA11yViolations(page);

    for (const n of [name, offen]) {
      await liste.getByRole('button', { name: `Ausnahme „${n}“ löschen` }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Löschen' }).click();
      await expect(liste.getByRole('row', { name: new RegExp(n) })).toHaveCount(0);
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
    await page.getByRole('link', { name: gruppe, exact: true }).click();
    const panel = page.getByRole('region', { name: 'Eintrag hinzufügen' });
    await panel.getByLabel('Von', { exact: true }).click();
    await panel.getByLabel('Von', { exact: true }).fill('07:00');
    await panel.getByLabel('Bis', { exact: true }).fill('21:00');
    // the preview stays on the page; leaving it asks first
    await page
      .getByRole('navigation', { name: 'Pfad' })
      .getByRole('link', { name: 'Zeitpläne' })
      .click();
    await page
      .getByRole('dialog', { name: 'Seite verlassen?' })
      .getByRole('button', { name: 'Bleiben' })
      .click();
    await panel.getByLabel('Bis', { exact: true }).fill('22:00');
    await panel.getByRole('button', { name: 'Eintrag anlegen' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Eintrag angelegt.' })).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: `Zeitplan: ${gruppe}` }),
    ).toBeVisible();

    // Check: the playlist has no slides; gaps without a shutdown time
    const pruefung = page.getByRole('region', { name: 'Prüfung' });
    await expect(pruefung).toContainText(`„${name}“ hat keine Folien.`);
    await expect(pruefung).toContainText('Jeden Tag 00:00–07:00, 22:00–24:00 Uhr nur Rückfall');

    // Week: seven days
    const woche = page.getByRole('region', { name: /^Woche / });
    await expect(woche.getByRole('heading', { level: 3 })).toHaveCount(7);
    await expect(woche.getByText(`07:00–22:00: „${name}“ (Feste Uhrzeit)`).first()).toBeAttached();
    await expectNoSeriousA11yViolations(page);
    await woche.getByRole('link', { name: 'Nächste Woche' }).click();
    await expect(page.getByRole('link', { name: 'Vorherige Woche' })).toBeVisible();

    // Time travel
    await page.getByRole('link', { name: 'Zeitreise' }).click();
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
    await page.getByLabel('Von', { exact: true }).fill('08:00');
    await page.getByLabel('Bis', { exact: true }).fill('18:00');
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
    await page.getByLabel('Von', { exact: true }).fill('09:00');
    await page.getByLabel('Bis', { exact: true }).fill('10:00');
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
    await uploadOeffnen(page);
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
    const kacheln = page.getByRole('list', { name: 'Medien' }).getByRole('listitem');
    await expect(kacheln.filter({ hasText: a })).toBeVisible();
    await expect(kacheln.filter({ hasText: b })).toBeVisible();

    // The same file again: recognised before the upload, with a link to the medium
    await uploadOeffnen(page);
    await page.getByLabel('Dateien auswählen').setInputFiles(motivA);
    const zeile = liste.getByRole('listitem');
    await expect(zeile).toContainText('Schon vorhanden als');
    await expect(zeile.getByRole('link', { name: `„${a}“` })).toBeVisible();
    await page.getByRole('button', { name: 'Hochladen', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('Wähle mindestens eine Datei aus.');
    await expectNoSeriousA11yViolations(page);
  });

  test('Medien-Übersicht: Suche, Filter, Liste und Sammelaktion Löschen', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    const tag = rand();
    const a = `Suchbild A ${tag}`;
    const b = `Suchbild B ${tag}`;
    await page.goto('/inhalte/medien');
    await hochladen(page, 'motiv-a.png', a);
    await hochladen(page, 'motiv-b.png', b);
    // the upload area closes again after a reload
    await page.goto('/inhalte/medien');
    await expect(page.getByRole('button', { name: 'Dateien hochladen' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await page.getByLabel('Name oder Kürzel suchen').fill(tag);
    await expect(page).toHaveURL(new RegExp(`q=${tag}`));
    const kacheln = page.getByRole('list', { name: 'Medien' }).getByRole('listitem');
    await expect(kacheln).toHaveCount(2);
    await expect(page.getByText(`2 von`)).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Medien filtern' })
      .getByRole('link', { name: /Videos/ })
      .click();
    await expect(page.getByText('Keine Medien für diese Auswahl.')).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Medien filtern' })
      .getByRole('link', { name: /Unbenutzt/ })
      .click();
    await expect(kacheln).toHaveCount(2);
    // click anywhere on the tile opens the medium
    await kacheln.filter({ hasText: a }).locator('.nutzung').click();
    await expect(page.getByRole('heading', { level: 1, name: a })).toBeVisible();
    await page.goBack();

    await page
      .getByRole('navigation', { name: 'Ansicht' })
      .getByRole('link', { name: 'Liste' })
      .click();
    await expect(page.getByRole('row', { name: new RegExp(a) })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByLabel(`${a} auswählen`).check();
    await page.getByLabel(`${b} auswählen`).check();
    const sammel = page.getByRole('group', { name: 'Sammelaktion' });
    await expect(sammel).toContainText('2 ausgewählt');
    await expectNoSeriousA11yViolations(page);
    await sammel.getByRole('button', { name: '2 löschen' }).click();
    await page
      .getByRole('dialog', { name: /löschen\?/ })
      .getByRole('button', { name: /löschen/i })
      .click();
    await expect(page.getByRole('status').filter({ hasText: /2 Medien gelöscht/ })).toBeVisible();
    await expect(page.getByRole('row', { name: new RegExp(a) })).toHaveCount(0);
  });

  test('Upload lehnt Dateien ab, die kein Bild und kein Video sind', async ({ page }) => {
    await ssoLogin(page, 'redaktion');
    await page.goto('/inhalte/medien');
    await uploadOeffnen(page);
    await page.getByLabel('Dateien auswählen').setInputFiles({
      name: 'notiz.png',
      mimeType: 'image/png',
      buffer: Buffer.from('Das ist nur Text, kein Bild.'),
    });
    await page.getByRole('button', { name: 'Hochladen', exact: true }).click();
    const eintrag = page.getByRole('list', { name: 'Ausgewählte Dateien' }).getByRole('listitem');
    await expect(eintrag).toContainText('Fehler: Nur Bilder (JPEG, PNG, WebP) und Videos');
    await expectNoSeriousA11yViolations(page);
    // removed from the list, nothing left to upload
    await eintrag.getByRole('button', { name: '„notiz.png“ entfernen' }).click();
    await expect(eintrag).toHaveCount(0);
    await page.getByRole('button', { name: 'Hochladen', exact: true }).click();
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
