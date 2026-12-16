// Flotte & Diagnose (migration 0015, spec 6.4): samples from the heartbeat, visibility by
// area (RLS), clean-up after 14 days, fleet and events as the app role.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../../src/lib/server/db/context.ts';
import { writeAudit } from '../../src/lib/server/audit.ts';
import { diagnoseBereinigen, messwerteBereinigen } from '../../src/lib/server/jobs/auftraege.ts';
import { ereignisse, listFlotte, messwertVerlauf } from '../../src/lib/server/flotte.ts';
import { messwerte } from '../../src/lib/server/messwerte.ts';
import { createTestDb, type TestDb } from './setup.ts';

let db: TestDb;
let oeffentlich: string;
let intern: string;
let bildschirm: string;
let player: string;

const als = <T>(bereiche: string[], fn: Parameters<typeof withContext<T>>[2], voll = false) =>
  withContext(db.appPool, { bereiche, voll, standorte: [] }, fn);

async function heartbeat(messwerte: Record<string, unknown>) {
  const r = await db.gatewayPool.query<{ ok: boolean | null }>(
    'SELECT gateway_heartbeat($1, $2) AS ok',
    [player, JSON.stringify(messwerte)],
  );
  return r.rows[0]!.ok;
}

beforeAll(async () => {
  db = await createTestDb();
  const b = await db.owner.query<{ id: string; kuerzel: string }>(
    'SELECT id, kuerzel FROM bereiche',
  );
  oeffentlich = b.rows.find((x) => x.kuerzel === 'oeffentlich')!.id;
  intern = b.rows.find((x) => x.kuerzel !== 'oeffentlich')!.id;
  const g = await db.owner.query<{ id: string }>(
    "INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Gruppe A') RETURNING id",
    [oeffentlich],
  );
  const s = await db.owner.query<{ id: string }>(
    "INSERT INTO standorte (kuerzel, name) VALUES ('standort-a', 'Standort A') RETURNING id",
  );
  bildschirm = (
    await db.owner.query<{ id: string }>(
      `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung)
       VALUES ($1, $2, $3, 'Foyer', 'quer') RETURNING id`,
      [oeffentlich, g.rows[0]!.id, s.rows[0]!.id],
    )
  ).rows[0]!.id;
  player = (
    await db.owner.query<{ id: string }>(
      `INSERT INTO player (bildschirm_id, geraetekennung, zertifikat_seriennummer,
                           zertifikat_fingerabdruck, zertifikat_gueltig_bis, version)
       VALUES ($1, $2, 'ab12', $3, now() + interval '1 year', 'infobildschirme-agent/0.16.0')
       RETURNING id`,
      [bildschirm, 'a'.repeat(64), Buffer.alloc(32, 7)],
    )
  ).rows[0]!.id;
});

afterAll(async () => {
  await db?.drop();
});

describe('Messwert-Verlauf', () => {
  it('speichert höchstens eine Stichprobe alle 5 Minuten', async () => {
    expect(
      await heartbeat({ temperatur_c: 51.5, speicher_belegt_prozent: 30, laufzeit_s: 60 }),
    ).toBe(true);
    expect(await heartbeat({ temperatur_c: 52, signal_dbm: 'x' })).toBe(true);
    let n = await db.owner.query<{ temperatur_c: number; signal_dbm: number | null }>(
      'SELECT temperatur_c, signal_dbm FROM player_messwerte WHERE bildschirm_id = $1',
      [bildschirm],
    );
    expect(n.rows).toEqual([{ temperatur_c: 51.5, signal_dbm: null }]);

    await db.owner.query(
      "UPDATE player_messwerte SET zeit = zeit - interval '6 minutes' WHERE bildschirm_id = $1",
      [bildschirm],
    );
    await heartbeat({ temperatur_c: 53 });
    n = await db.owner.query('SELECT temperatur_c FROM player_messwerte WHERE bildschirm_id = $1', [
      bildschirm,
    ]);
    expect(n.rows).toHaveLength(2);
  });

  it('ein gesperrtes Gerät meldet nichts mehr', async () => {
    const zweit = await db.owner.query<{ id: string }>(
      `INSERT INTO player (bildschirm_id, geraetekennung, zertifikat_seriennummer,
                           zertifikat_fingerabdruck, zertifikat_gueltig_bis, gesperrt_am)
       VALUES ($1, $2, 'cd34', $3, now() + interval '1 year', now()) RETURNING id`,
      [bildschirm, 'b'.repeat(64), Buffer.alloc(32, 8)],
    );
    const r = await db.gatewayPool.query<{ ok: boolean | null }>(
      'SELECT gateway_heartbeat($1, $2) AS ok',
      [zweit.rows[0]!.id, '{}'],
    );
    expect(r.rows[0]!.ok).toBeNull();
  });

  it('sieht nur, wer den Bildschirm sieht (RLS)', async () => {
    const fremd = await als([intern], (c) => messwertVerlauf(c, bildschirm));
    expect(fremd).toEqual([]);
    const eigen = await als([oeffentlich], (c) => messwertVerlauf(c, bildschirm));
    expect(eigen.length).toBe(2);
    expect(eigen[0]!.zeit.getTime()).toBeLessThan(eigen[1]!.zeit.getTime());
  });

  it('die Anwendung kann den Verlauf nicht ändern', async () => {
    await expect(
      als([oeffentlich], (c) => c.query('DELETE FROM player_messwerte'), true),
    ).rejects.toThrow(/permission denied/);
  });

  it('der Aufräumauftrag löscht Stichproben nach 14 Tagen', async () => {
    await db.owner.query(
      `INSERT INTO player_messwerte (bildschirm_id, zeit, temperatur_c)
       VALUES ($1, now() - interval '15 days', 40), ($1, now() - interval '13 days', 41)`,
      [bildschirm],
    );
    expect(await messwerteBereinigen(db.jobsPool)).toBe(1);
    const r = await db.owner.query(
      "SELECT 1 FROM player_messwerte WHERE zeit < now() - interval '14 days'",
    );
    expect(r.rowCount).toBe(0);
  });
});

describe('Latenz im Verlauf (Migration 0016)', () => {
  it('speichert die vom Gateway gemessene Latenz mit der Stichprobe', async () => {
    await db.owner.query('DELETE FROM player_messwerte WHERE bildschirm_id = $1', [bildschirm]);
    await heartbeat({ temperatur_c: 50, latenz_ms: 23, netz: { art: 'kabel' } });
    const r = await als([oeffentlich], (c) => messwertVerlauf(c, bildschirm));
    expect(r.at(-1)).toMatchObject({ temperatur_c: 50, latenz_ms: 23 });
  });
});

describe('Screenshots und Logs (Migration 0017)', () => {
  it('löscht Screenshots nach 30 und Logs nach 14 Tagen; die App kann nichts schreiben', async () => {
    await db.owner.query(
      `INSERT INTO screenshots (bildschirm_id, zeit, mime, groesse, daten) VALUES
         ($1, now() - interval '31 days', 'image/jpeg', 1, '\\xff'),
         ($1, now() - interval '20 days', 'image/jpeg', 1, '\\xff')`,
      [bildschirm],
    );
    await db.owner.query(
      `INSERT INTO player_logs (bildschirm_id, zeit, zeilen) VALUES
         ($1, now() - interval '15 days', '[]'), ($1, now() - interval '1 day', '[]')`,
      [bildschirm],
    );
    expect(await diagnoseBereinigen(db.jobsPool)).toBe(2);
    expect((await db.owner.query('SELECT 1 FROM screenshots')).rowCount).toBe(1);
    expect((await db.owner.query('SELECT 1 FROM player_logs')).rowCount).toBe(1);
    await expect(
      als([oeffentlich], (c) => c.query('DELETE FROM screenshots'), true),
    ).rejects.toThrow(/permission denied/);
    // Only the IT (full view) sees them
    expect((await als([oeffentlich], (c) => c.query('SELECT 1 FROM screenshots'))).rowCount).toBe(
      0,
    );
    expect(
      (await als([oeffentlich], (c) => c.query('SELECT 1 FROM screenshots'), true)).rowCount,
    ).toBe(1);
  });
});

describe('Flotte und Ereignisse', () => {
  it('listet den Player mit Messwerten, Version und Ring', async () => {
    const zeilen = await als([oeffentlich, intern], (c) => listFlotte(c), true);
    expect(zeilen).toHaveLength(1);
    expect(zeilen[0]).toMatchObject({
      name: 'Foyer',
      kuerzel: expect.stringMatching(/^S-\d+/),
      status: 'online',
      version: '0.16.0',
      ring: 2,
      temperatur: 50,
      latenzMs: 23,
      verbindung: 'Kabel',
      sync: 'unbekannt',
    });
    expect(await als([intern], (c) => listFlotte(c))).toEqual([]);
  });

  it('zeigt Protokolleinträge zum Bildschirm als Ereignisse', async () => {
    await als(
      [oeffentlich],
      (c) =>
        writeAudit(c, {
          benutzer: { id: null, anzeigename: '[Name IT]' },
          bereichId: oeffentlich,
          modul: 'bildschirme',
          aktion: 'befehl_gesendet',
          objekt: bildschirm,
          ergebnis: 'ok',
          details: { art: 'identifizieren' },
        }),
      true,
    );
    const e = await als([oeffentlich], (c) => ereignisse(c, bildschirm), true);
    expect(e[0]).toMatchObject({
      art: 'Befehl',
      text: '„Identifizieren“ gesendet',
      wer: '[Name IT]',
    });
    expect(await als([intern], (c) => ereignisse(c, bildschirm))).toEqual([]);
  });
});

describe('Neustart im Protokoll (Migration 0042)', () => {
  it('protokolliert einen neuen Start einmal, den Erststart nicht', async () => {
    const zaehlen = async () =>
      (
        await db.owner.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM audit_log WHERE aktion = 'neu_gestartet' AND objekt = $1",
          [bildschirm],
        )
      ).rows[0]!.n;
    const vorher = await zaehlen();
    await heartbeat({ start: { grund: 'erststart', zeit: '2026-12-01T08:00:00Z' } });
    expect(await zaehlen()).toBe(vorher);
    await heartbeat({ start: { grund: 'unerwartet', zeit: '2026-12-02T08:00:00Z' } });
    await heartbeat({ start: { grund: 'unerwartet', zeit: '2026-12-02T08:00:00Z' } });
    expect(await zaehlen()).toBe(vorher + 1);
    const r = await db.owner.query<{ ergebnis: string; details: { grund: string } }>(
      "SELECT ergebnis, details FROM audit_log WHERE aktion = 'neu_gestartet' ORDER BY id DESC LIMIT 1",
    );
    expect(r.rows[0]).toMatchObject({ ergebnis: 'fehler', details: { grund: 'unerwartet' } });
  });
  it('erlaubt den Befehl „selbsttest“', async () => {
    await expect(
      db.owner.query("INSERT INTO befehle (bildschirm_id, art) VALUES ($1, 'selbsttest')", [
        bildschirm,
      ]),
    ).resolves.toBeTruthy();
  });
});

describe('Gesundheit im Protokoll (Migration 0043)', () => {
  const letzte = async (aktion: string) =>
    (
      await db.owner.query<{ ergebnis: string; details: Record<string, unknown> }>(
        'SELECT ergebnis, details FROM audit_log WHERE aktion = $1 AND objekt = $2 ORDER BY id DESC',
        [aktion, bildschirm],
      )
    ).rows;
  const start = { grund: 'watchdog', zeit: '2026-12-03T08:00:00Z' };
  const g = (ui: number, bild?: string) => ({
    ui_neustarts: ui,
    ui_fehler: 0,
    bilder_verworfen: 0,
    ...(bild ? { bild: { zustand: bild, geprueft: '2026-12-03T09:00:00Z' } } : {}),
  });

  it('Watchdog-Start als Fehler, Neustarts der Oberfläche und Bildwechsel', async () => {
    await heartbeat({ start, gesundheit: g(0) });
    expect((await letzte('neu_gestartet'))[0]).toMatchObject({
      ergebnis: 'fehler',
      details: { grund: 'watchdog' },
    });
    await heartbeat({ start, gesundheit: g(2, 'ok') });
    await heartbeat({ start, gesundheit: g(2, 'ok') });
    expect(await letzte('oberflaeche_neu_gestartet')).toHaveLength(1);
    expect((await letzte('oberflaeche_neu_gestartet'))[0]!.details).toEqual({ anzahl: 2 });
    expect(await letzte('bild_geprueft')).toHaveLength(0);
    await heartbeat({ start, gesundheit: g(2, 'schwarz') });
    await heartbeat({ start, gesundheit: g(2, 'schwarz') });
    await heartbeat({ start, gesundheit: g(2, 'ok') });
    const bild = await letzte('bild_geprueft');
    expect(bild.map((b) => b.details.zustand)).toEqual(['ok', 'schwarz']);
    expect(bild.map((b) => b.ergebnis)).toEqual(['ok', 'fehler']);
  });
});

describe('Erreichbarkeit über 7 Tage (0.70.0)', () => {
  it('rechnet Lücken über 12 Minuten wie die Diagnose', async () => {
    await db.owner.query(
      "UPDATE player SET gekoppelt_am = now() - interval '8 days' WHERE id = $1",
      [player],
    );
    await db.owner.query('DELETE FROM player_messwerte WHERE bildschirm_id = $1', [bildschirm]);
    // a sample every 5 minutes over 7 days, except one day (24 h) without
    await db.owner.query(
      `INSERT INTO player_messwerte (bildschirm_id, zeit)
       SELECT $1, t FROM generate_series(now() - interval '7 days' + interval '1 minute', now(), interval '5 minutes') t
        WHERE t NOT BETWEEN now() - interval '3 days' AND now() - interval '2 days'`,
      [bildschirm],
    );
    const zeilen = await als([oeffentlich], (c) => listFlotte(c));
    const z = zeilen.find((x) => x.id === bildschirm)!;
    expect(z.verfuegbarkeit7).toBeGreaterThan(0.84);
    expect(z.verfuegbarkeit7).toBeLessThan(0.86);
    expect(z.hinweise.join()).toMatch(/erreichbar in 7 Tagen/);
  });
});

describe('Hardware und Sync im Protokoll (Migration 0044)', () => {
  const anzahl = async (aktion: string) =>
    (
      await db.owner.query<{ n: number }>(
        'SELECT count(*)::int AS n FROM audit_log WHERE aktion = $1 AND objekt = $2',
        [aktion, bildschirm],
      )
    ).rows[0]!.n;
  it('Drosselung höchstens einmal je Stunde, Prüfsummenfehler je Anstieg', async () => {
    const start = { grund: 'sauber', zeit: '2026-12-04T08:00:00Z' };
    const m = (drossel: number, pruef: number) => ({
      start,
      hardware: { drosselungen: drossel, takt_prozent: 40 },
      sync: {
        offen_dateien: 0,
        offen_bytes: 0,
        pruefsummenfehler: pruef,
        letzter_fehler: 'abcdef012345',
      },
    });
    await heartbeat(m(0, 0));
    await heartbeat(m(2, 0));
    await heartbeat(m(5, 1));
    await heartbeat(m(5, 1));
    expect(await anzahl('gedrosselt')).toBe(1);
    expect(await anzahl('pruefsumme_falsch')).toBe(1);
  });
});

describe('Hohe Last im Protokoll (Migration 0049)', () => {
  it('die Prozessliste aus dem Heartbeat steht einmal als Ereignis', async () => {
    const start = { grund: 'sauber', zeit: '2026-12-04T08:00:00Z' };
    await heartbeat({ start, ram_belegt_prozent: 95, prozesse: 'Chromium ×3: 900 MB, 80 %' });
    await heartbeat({ start, ram_belegt_prozent: 95 });
    const { rows } = await db.owner.query<{ details: { prozesse: string; ram: number } }>(
      "SELECT details FROM audit_log WHERE aktion = 'hohe_last' AND objekt = $1",
      [bildschirm],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.details).toMatchObject({ prozesse: 'Chromium ×3: 900 MB, 80 %', ram: 95 });
  });
});

describe('Messwerte je Bildschirm (0.72.0)', () => {
  it('der Endpunkt liefert den Bildschirm mit Kürzel und seinen Werten', async () => {
    await heartbeat({ temperatur_c: 47, start: { grund: 'sauber', zeit: '2026-12-04T08:00:00Z' } });
    // the endpoint passes all areas (without them RLS shows no screens)
    expect(await als([], (c) => messwerte(c), true)).not.toMatch(/bildschirm_online\{/);
    const text = await als([oeffentlich, intern], (c) => messwerte(c), true);
    expect(text).toMatch(
      /infobildschirme_bildschirm_online\{bildschirm="S-\d+",name="Foyer",gruppe="Gruppe A"\} 1/,
    );
    expect(text).toMatch(
      /infobildschirme_bildschirm_temperatur_celsius\{[^}]*name="Foyer"[^}]*\} 47/,
    );
  });
});

describe('Anmeldung an der Notfall-Konsole im Protokoll (Migration 0060)', () => {
  it('jede neue Anmeldezeit steht einmal als Ereignis, ohne Feld keines', async () => {
    const start = { grund: 'sauber', zeit: '2026-12-04T08:00:00Z' };
    const zaehlen = async () =>
      (
        await db.owner.query<{ details: { zeit: string } }>(
          "SELECT details FROM audit_log WHERE aktion = 'konsole_angemeldet' AND objekt = $1 ORDER BY zeit, id",
          [bildschirm],
        )
      ).rows.map((r) => r.details.zeit);
    await heartbeat({ start });
    await heartbeat({ start, wartung: { anmeldung: '2026-12-04T09:00:00Z' } });
    await heartbeat({ start, wartung: { anmeldung: '2026-12-04T09:00:00Z' } });
    // the field is gone (e.g. older agent) and comes back with the same time: no new entry
    await heartbeat({ start });
    expect(await zaehlen()).toEqual(['2026-12-04T09:00:00Z']);
    await heartbeat({ start, wartung: { anmeldung: '2026-12-04T10:30:00Z' } });
    expect(await zaehlen()).toEqual(['2026-12-04T09:00:00Z', '2026-12-04T10:30:00Z']);
  });
});

describe('Display prüfen (Migration 0061)', () => {
  it('erlaubt den Befehl „display_pruefen“, Unbekanntes nicht', async () => {
    await expect(
      db.owner.query("INSERT INTO befehle (bildschirm_id, art) VALUES ($1, 'display_pruefen')", [
        bildschirm,
      ]),
    ).resolves.toBeTruthy();
    await expect(
      db.owner.query("INSERT INTO befehle (bildschirm_id, art) VALUES ($1, 'display_lan')", [
        bildschirm,
      ]),
    ).rejects.toThrow(/befehle_art_check/);
  });
});

describe('Geräteangaben aus hello (Migration 0062)', () => {
  const hallo = async (geraet: Record<string, unknown> | null) =>
    (
      await db.gatewayPool.query<{ ok: boolean | null }>(
        'SELECT gateway_hallo($1, $2, $3, $4) AS ok',
        [player, 'infobildschirme-agent/0.107.0', 'test', geraet && JSON.stringify(geraet)],
      )
    ).rows[0]!.ok;
  const geaendert = async () =>
    (
      await db.owner.query<{ details: Record<string, string> }>(
        "SELECT details FROM audit_log WHERE aktion = 'geraet_geaendert' AND objekt = $1 ORDER BY zeit, id",
        [bildschirm],
      )
    ).rows.map((r) => r.details);

  it('speichert die Angaben, protokolliert Modell- und BIOS-Wechsel, nicht das erste Melden', async () => {
    const a = { hersteller: 'Hersteller A', modell: 'Mini-PC X', bios: '1.07' };
    expect(await hallo(a)).toBe(true);
    expect(await hallo(a)).toBe(true);
    expect(await hallo(null)).toBe(true); // older agent: details stay
    expect(await geaendert()).toEqual([]);
    const zeilen = await als([oeffentlich, intern], (c) => listFlotte(c), true);
    expect(zeilen[0]!.geraet).toMatchObject({ hersteller: 'Hersteller A', modell: 'Mini-PC X' });

    await hallo({ ...a, bios: '1.08' });
    await hallo({ ...a, modell: 'Mini-PC Y', bios: '1.08' });
    expect(await geaendert()).toEqual([
      expect.objectContaining({ bios_vorher: '1.07', bios: '1.08' }),
      expect.objectContaining({
        modell_vorher: 'Hersteller A Mini-PC X',
        modell: 'Hersteller A Mini-PC Y',
      }),
    ]);
  });

  it('die App darf die Funktion nicht aufrufen', async () => {
    await expect(
      db.appPool.query('SELECT gateway_hallo($1, $2, $3, $4)', [player, 'a', 'b', null]),
    ).rejects.toThrow(/permission denied/);
  });
});

describe('Abbrüche im Verlauf (Migration 0063)', () => {
  it('die Stichprobe speichert die Abbrüche der letzten zwei Stunden', async () => {
    await db.owner.query('DELETE FROM player_messwerte WHERE bildschirm_id = $1', [bildschirm]);
    await heartbeat({ temperatur_c: 45, verbindung: { abbrueche_24h: 20, abbrueche_2h: 7 } });
    const v = await als([oeffentlich], (c) => messwertVerlauf(c, bildschirm), true);
    expect(v.at(-1)).toMatchObject({ abbrueche_2h: 7 });
  });
});
