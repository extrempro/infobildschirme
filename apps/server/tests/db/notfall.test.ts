// Notfall (migration 0019, spec 10): rights by area, no deleting, manifest of the worker.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../../src/lib/server/db/context.ts';
import { bestandLaden, manifestFuer } from '../../src/lib/server/manifest/bauen.ts';
import {
  ausloesen,
  beenden,
  betroffen,
  listAktive,
  NotfallFehler,
  textAnlegen,
} from '../../src/lib/server/notfall.ts';
import { BereichFehler, inBenutzung, updateBereich } from '../../src/lib/server/bereiche.ts';
import type { Funktion } from '../../src/lib/server/auth/rights.ts';
import { createTestDb, type TestDb } from './setup.ts';

let db: TestDb;
let a: string;
let b: string;
let gruppe: string;
let bildschirm: string;
const person = { id: '00000000-0000-4000-8000-000000000005', anzeigename: '[Name Notfall]' };
const als = <T>(bereiche: string[], fn: Parameters<typeof withContext<T>>[2], voll = false) =>
  withContext(db.appPool, { bereiche, voll, standorte: [] }, fn);

beforeAll(async () => {
  db = await createTestDb();
  const r = await db.owner.query<{ id: string; kuerzel: string }>(
    'SELECT id, kuerzel FROM bereiche',
  );
  a = r.rows.find((x) => x.kuerzel === 'oeffentlich')!.id;
  b = r.rows.find((x) => x.kuerzel !== 'oeffentlich')!.id;
  gruppe = (
    await db.owner.query<{ id: string }>(
      "INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Foyer') RETURNING id",
      [a],
    )
  ).rows[0]!.id;
  const s = await db.owner.query<{ id: string }>(
    "INSERT INTO standorte (kuerzel, name) VALUES ('standort-a', 'Standort A') RETURNING id",
  );
  bildschirm = (
    await db.owner.query<{ id: string }>(
      `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung)
       VALUES ($1, $2, $3, 'Foyer', 'quer') RETURNING id`,
      [a, gruppe, s.rows[0]!.id],
    )
  ).rows[0]!.id;
});

afterAll(async () => {
  await db?.drop();
});

describe('Notfall', () => {
  it('Texte pflegt nur die IT', async () => {
    await als(
      [a],
      (c) => textAnlegen(c, 'Räumung', 'Bitte verlassen Sie das Gebäude.', person, null),
      true,
    );
    await expect(als([a], (c) => textAnlegen(c, 'X', 'Y', person, null))).rejects.toThrow(
      /row-level security/,
    );
  });

  it('auslösen im eigenen Bereich, nicht im fremden; Ziel ohne Bildschirme abgelehnt', async () => {
    const ziel = { bereichId: a, art: 'gruppe' as const, id: gruppe };
    expect((await als([a], (c) => betroffen(c, ziel))).anzahl).toBe(1);
    const r = await als([a], (c) =>
      ausloesen(c, ziel, '  Bitte\n\n\n\nruhig bleiben. ', person, null),
    );
    expect(r.anzahl).toBe(1);
    const n = await db.owner.query('SELECT text, ziel_art FROM notfaelle WHERE id = $1', [r.id]);
    expect(n.rows[0]).toEqual({ text: 'Bitte\n\nruhig bleiben.', ziel_art: 'gruppe' });
    await expect(
      als([b], (c) => ausloesen(c, { bereichId: a, art: 'bereich', id: null }, 'x', person, null)),
    ).rejects.toThrow();
    await expect(
      als([b], (c) => ausloesen(c, { bereichId: b, art: 'bereich', id: null }, 'x', person, null)),
    ).rejects.toThrow(NotfallFehler);
    // The worker builds the manifest with the emergency.
    const bestand = await bestandLaden(db.jobsPool);
    const zeile = bestand.bildschirme.find((x) => x.id === bildschirm)!;
    expect(manifestFuer(zeile, bestand).notfall?.text).toBe('Bitte\n\nruhig bleiben.');
    expect(await als([b], (c) => listAktive(c))).toEqual([]);
    const aktiv = await als([a], (c) => listAktive(c));
    expect(aktiv).toHaveLength(1);
    expect(aktiv[0]!.ziel).toBe('Gruppe „Foyer“ (Öffentlich)');

    // Not deletable; only the end columns can be changed.
    await expect(als([a], (c) => c.query('DELETE FROM notfaelle'), true)).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      als([a], (c) => c.query("UPDATE notfaelle SET text = 'anders'"), true),
    ).rejects.toThrow(/permission denied/);

    // End: only in the own areas, only once; the log has the duration.
    await expect(als([a], (c) => beenden(c, r.id, [b], person, null))).rejects.toThrow(
      NotfallFehler,
    );
    await als([a], (c) => beenden(c, r.id, [a], person, null));
    await expect(als([a], (c) => beenden(c, r.id, [a], person, null))).rejects.toThrow(
      NotfallFehler,
    );
    const log = await db.owner.query<{ aktion: string; details: Record<string, unknown> }>(
      "SELECT aktion, details FROM audit_log WHERE modul = 'notfall' AND objekt = $1 ORDER BY id",
      [r.id],
    );
    expect(log.rows.map((x) => x.aktion)).toEqual(['notfall_ausgeloest', 'notfall_beendet']);
    expect(log.rows[0]!.details).toMatchObject({
      bildschirme: 1,
      ziel: 'Gruppe „Foyer“ (Öffentlich)',
    });
    expect(typeof log.rows[1]!.details.dauer_minuten).toBe('number');
    const nachher = await bestandLaden(db.jobsPool);
    expect(nachher.notfaelle).toEqual([]);
  });
});

describe('Notfall als Funktion des Bereichs (Migration 0065)', () => {
  it('ohne Funktion kein Auslösen; ausschalten erst nach dem Beenden', async () => {
    const ziel = { bereichId: a, art: 'bereich' as const, id: null };
    const r = await als([a], (c) => ausloesen(c, ziel, 'Bitte ruhig bleiben.', person, null));
    const eingabe = (funktionen: Funktion[]) => ({
      name: 'Öffentlich',
      beschreibung: null,
      funktionen,
    });
    const alt = (
      await db.owner.query<{ funktionen: Funktion[] }>(
        'SELECT funktionen FROM bereiche WHERE id = $1',
        [a],
      )
    ).rows[0]!.funktionen;
    expect(alt).toContain('notfall');
    const ohne = alt.filter((f) => f !== 'notfall');
    // while one runs: refused
    await expect(
      als([a], (c) => updateBereich(c, a, eingabe(ohne), person, null), true),
    ).rejects.toThrow(BereichFehler);
    await als([a], (c) => beenden(c, r.id, [a], person, null));
    await als([a], (c) => updateBereich(c, a, eingabe(ohne), person, null), true);
    // switched off: even a direct insert is refused by the database
    await expect(
      als([a], (c) => ausloesen(c, ziel, 'Bitte ruhig bleiben.', person, null)),
    ).rejects.toThrow(/ausgeschaltet/);
    const benutzt = await als([a], (c) => inBenutzung(c, a), true);
    expect(benutzt.notfall).toBeNull();
    await als([a], (c) => updateBereich(c, a, eingabe(alt), person, null), true);
    const r2 = await als([a], (c) => ausloesen(c, ziel, 'Bitte ruhig bleiben.', person, null));
    expect((await als([a], (c) => inBenutzung(c, a), true)).notfall).toMatchObject({ anzahl: 1 });
    await als([a], (c) => beenden(c, r2.id, [a], person, null));
  });
});
