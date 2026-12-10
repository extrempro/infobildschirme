// Deleting updates (decision 12/2026): only not released and not in use.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import {
  freigabeSetzen,
  pruefungLoeschen,
  updateLoeschen,
} from '../../src/lib/server/update/seite.ts';
import { createTestDb, type TestDb } from './setup.ts';

const it_ = { id: '00000000-0000-4000-8000-000000000001', anzeigename: '[Name IT]' };
let db: TestDb;
let voll: DbContext;
const SYS = 'a'.repeat(64);
const KERN = 'b'.repeat(64);

function umschlag(version: string, system = SYS, kernel = KERN) {
  return JSON.stringify({
    version: 'x'.repeat(32),
    erstellt_am: '2026-12-10T10:00:00.000Z',
    inhalt: JSON.stringify({
      art: 'infobildschirme-update',
      version,
      system: { sha256: system },
      kernel: { sha256: kernel },
    }),
    signatur: 'c2ln',
    zertifikat: 'x',
  });
}

beforeAll(async () => {
  db = await createTestDb();
  const { rows } = await db.owner.query<{ id: string }>('SELECT id FROM bereiche');
  voll = { bereiche: rows.map((r) => r.id), voll: true, standorte: [] };
  await db.owner.query(
    `INSERT INTO image_updates (version, umschlag, ring) VALUES
       ('0.30.0', $1, NULL), ('0.31.0', $2, 0), ('0.32.0', $3, NULL)`,
    [umschlag('0.30.0'), umschlag('0.31.0', 'c'.repeat(64)), umschlag('0.32.0', 'd'.repeat(64))],
  );
});

afterAll(async () => {
  await db?.drop();
});

describe('Updates löschen', () => {
  it('nicht freigegeben: weg, Dateien frei, die ein anderes Update braucht, bleiben', async () => {
    const frei = await withContext(db.appPool, voll, (c) => updateLoeschen(c, '0.30.0', it_, null));
    // The kernel is also in 0.31.0 and 0.32.0: only the system file is free.
    expect(frei).toEqual([SYS]);
    const r = await db.owner.query("SELECT 1 FROM image_updates WHERE version = '0.30.0'");
    expect(r.rowCount).toBe(0);
    const log = await db.owner.query<{ aktion: string }>(
      "SELECT aktion FROM audit_log WHERE modul = 'updates' AND objekt = '0.30.0'",
    );
    expect(log.rows.map((x) => x.aktion)).toEqual(['geloescht']);
  });

  it('freigegeben oder in Gebrauch: abgelehnt', async () => {
    await expect(
      withContext(db.appPool, voll, (c) => updateLoeschen(c, '0.31.0', it_, null)),
    ).rejects.toThrow(/Freigabe zuerst zurück/);
    await withContext(db.appPool, voll, (c) => freigabeSetzen(c, '0.31.0', null, it_, null));

    // A player that is loading 0.32.0 blocks deletion.
    const g = await db.owner.query<{ id: string; bereich_id: string }>(
      "INSERT INTO gruppen (bereich_id, name) SELECT id, 'Gruppe A' FROM bereiche LIMIT 1 RETURNING id, bereich_id",
    );
    const ort = await db.owner.query<{ id: string }>(
      "INSERT INTO standorte (kuerzel, name) VALUES ('standort-a', 'Standort A') RETURNING id",
    );
    const b = await db.owner.query<{ id: string }>(
      `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung)
       VALUES ($1, $2, $3, 'Foyer', 'quer') RETURNING id`,
      [g.rows[0]!.bereich_id, g.rows[0]!.id, ort.rows[0]!.id],
    );
    const p = await db.owner.query<{ id: string }>(
      `INSERT INTO player (bildschirm_id, geraetekennung, zertifikat_seriennummer,
                           zertifikat_fingerabdruck, zertifikat_gueltig_bis, version)
       VALUES ($1, $2, 'ab12', $3, now() + interval '1 year', 'infobildschirme-agent/0.31.0')
       RETURNING id`,
      [b.rows[0]!.id, 'e'.repeat(64), Buffer.alloc(32, 7)],
    );
    await db.owner.query(
      "INSERT INTO player_update_stand (player_id, version, zustand) VALUES ($1, '0.32.0', 'laedt')",
      [p.rows[0]!.id],
    );
    await expect(
      withContext(db.appPool, voll, (c) => updateLoeschen(c, '0.32.0', it_, null)),
    ).rejects.toThrow(/gerade geladen/);
    // Running version (player reports 0.31.0) blocks too, even without release.
    await expect(
      withContext(db.appPool, voll, (c) => updateLoeschen(c, '0.31.0', it_, null)),
    ).rejects.toThrow(/läuft auf einem Bildschirm/);

    // Failed loading frees it.
    await db.owner.query("UPDATE player_update_stand SET zustand = 'fehler'");
    const frei = await withContext(db.appPool, voll, (c) => updateLoeschen(c, '0.32.0', it_, null));
    expect(frei).toEqual(['d'.repeat(64)]);
  });

  it('fehlgeschlagene Prüfung löschen, andere nicht', async () => {
    const r = await db.owner.query<{ id: string; status: string }>(
      `INSERT INTO update_pruefungen (datei, dateiname, groesse, sha256, status) VALUES
         ($1, 'kaputt.tar', 10, $3, 'fehler'), ($2, 'gut.tar', 10, $3, 'ok')
       RETURNING id, status`,
      [
        `${'1'.repeat(8)}-1111-4111-8111-${'1'.repeat(12)}.part`,
        `${'2'.repeat(8)}-2222-4222-8222-${'2'.repeat(12)}.part`,
        'f'.repeat(64),
      ],
    );
    const fehler = r.rows.find((x) => x.status === 'fehler')!.id;
    const ok = r.rows.find((x) => x.status === 'ok')!.id;
    await expect(
      withContext(db.appPool, voll, (c) => pruefungLoeschen(c, ok, it_, null)),
    ).rejects.toThrow(/Nur fehlgeschlagene/);
    await withContext(db.appPool, voll, (c) => pruefungLoeschen(c, fehler, it_, null));
    const rest = await db.owner.query<{ dateiname: string }>(
      'SELECT dateiname FROM update_pruefungen',
    );
    expect(rest.rows.map((x) => x.dateiname)).toEqual(['gut.tar']);
  });
});
