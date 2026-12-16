// Mounting of a display (migration 0009): orientation and rotation belong together, a
// change is logged and reaches the manifest.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  getBildschirm,
  retireBildschirm,
  setGruppe,
  setDisplayEingang,
  setMontage,
  umbenennen,
} from '../../src/lib/server/bildschirme.ts';
import { withContext } from '../../src/lib/server/db/context.ts';
import { bestandLaden, manifestFuer } from '../../src/lib/server/manifest/bauen.ts';
import { createTestDb, type TestDb } from './setup.ts';

const it_ = { id: '00000000-0000-4000-8000-000000000003', anzeigename: '[Name IT]' };
let db: TestDb;
let b: {
  id: string;
  bereich_id: string;
  name: string;
  ausrichtung: 'quer' | 'hoch';
  drehung: number;
};

beforeAll(async () => {
  db = await createTestDb();
  const bereich = (
    await db.owner.query<{ id: string }>("SELECT id FROM bereiche WHERE kuerzel = 'oeffentlich'")
  ).rows[0]!.id;
  const g = await db.owner.query<{ id: string }>(
    "INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Foyer') RETURNING id",
    [bereich],
  );
  const s = await db.owner.query<{ id: string }>(
    "INSERT INTO standorte (kuerzel, name) VALUES ('standort-a', 'Standort A') RETURNING id",
  );
  const r = await db.owner.query<{ id: string }>(
    `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung, drehung, aufloesung)
     VALUES ($1, $2, $3, 'Stele', 'hoch', 90, '1080x1920') RETURNING id`,
    [bereich, g.rows[0]!.id, s.rows[0]!.id],
  );
  b = { id: r.rows[0]!.id, bereich_id: bereich, name: 'Stele', ausrichtung: 'hoch', drehung: 90 };
});

afterAll(async () => {
  await db?.drop();
});

describe('Montage', () => {
  it('Ausrichtung und Drehung passen immer zusammen', async () => {
    await expect(
      db.owner.query('UPDATE bildschirme SET drehung = 0 WHERE id = $1', [b.id]),
    ).rejects.toThrow(/bildschirme_montage_check/);
    await expect(
      db.owner.query('UPDATE bildschirme SET drehung = 45 WHERE id = $1', [b.id]),
    ).rejects.toThrow(/check/);
  });

  it('Ändern schreibt Protokoll und landet im Manifest', async () => {
    await withContext(db.appPool, { bereiche: [b.bereich_id], voll: true, standorte: [] }, (c) =>
      setMontage(c, b, 'hoch270', it_, null),
    );
    const a = await db.owner.query<{ details: { vorher: string; nachher: string } }>(
      "SELECT details FROM audit_log WHERE aktion = 'montage_geaendert'",
    );
    expect(a.rows[0]!.details).toMatchObject({ vorher: 'hoch90', nachher: 'hoch270' });
    const bestand = await bestandLaden(db.jobsPool);
    const zeile = bestand.bildschirme.find((z) => z.id === b.id)!;
    expect(manifestFuer(zeile, bestand).bildschirm).toMatchObject({
      ausrichtung: 'hoch',
      drehung: 270,
    });
  });

  it('Umbenennen: prüft den Namen, schreibt Protokoll, Manifest folgt', async () => {
    const ctx = { bereiche: [b.bereich_id], voll: true, standorte: [] };
    await expect(
      withContext(db.appPool, ctx, (c) => umbenennen(c, b, '  ', it_, null)),
    ).rejects.toThrow(/Namen/);
    await expect(
      withContext(db.appPool, ctx, (c) => umbenennen(c, b, 'x'.repeat(81), it_, null)),
    ).rejects.toThrow(/zu lang/);
    await withContext(db.appPool, ctx, (c) => umbenennen(c, b, '  Stele Ost ', it_, null));
    const a = await db.owner.query<{ details: { vorher: string; nachher: string } }>(
      "SELECT details FROM audit_log WHERE aktion = 'umbenannt'",
    );
    expect(a.rows[0]!.details).toEqual({ vorher: 'Stele', nachher: 'Stele Ost' });
    const bestand = await bestandLaden(db.jobsPool);
    const zeile = bestand.bildschirme.find((z) => z.id === b.id)!;
    expect(manifestFuer(zeile, bestand).bildschirm.name).toBe('Stele Ost');
    await withContext(db.appPool, ctx, (c) =>
      umbenennen(c, { ...b, name: 'Stele Ost' }, 'Stele', it_, null),
    );
  });

  it('Gruppe wechseln: auch in einen anderen Bereich, mit Protokoll und neuem Manifest', async () => {
    const ctx = { bereiche: [b.bereich_id], voll: true, standorte: [] };
    const intern = (
      await db.owner.query<{ id: string }>("SELECT id FROM bereiche WHERE kuerzel = 'intern'")
    ).rows[0]!.id;
    const ziel = (
      await db.owner.query<{ id: string }>(
        "INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Kantine') RETURNING id",
        [intern],
      )
    ).rows[0]!.id;
    const vorher = (await withContext(db.appPool, ctx, (c) => getBildschirm(c, b.id)))!;
    const voll = { bereiche: [b.bereich_id, intern], voll: true, standorte: [] };
    const name = await withContext(db.appPool, voll, (c) => setGruppe(c, vorher, ziel, it_, null));
    expect(name).toBe('Kantine');
    const r = await db.owner.query('SELECT gruppe_id, bereich_id FROM bildschirme WHERE id = $1', [
      b.id,
    ]);
    expect(r.rows[0]).toEqual({ gruppe_id: ziel, bereich_id: intern });
    const a = await db.owner.query(
      "SELECT details FROM audit_log WHERE aktion = 'gruppe_geaendert'",
    );
    expect(a.rows[0]!.details).toMatchObject({ vorher: vorher.gruppe, nachher: 'Kantine' });
    await expect(
      withContext(db.appPool, voll, (c) =>
        setGruppe(c, vorher, '00000000-0000-4000-8000-0000000000aa', it_, null),
      ),
    ).rejects.toThrow('Diese Gruppe gibt es nicht');
    // back, so the next test finds the screen in its area
    const jetzt = (await withContext(db.appPool, voll, (c) => getBildschirm(c, b.id)))!;
    await withContext(db.appPool, voll, (c) => setGruppe(c, jetzt, vorher.gruppe_id, it_, null));
  });

  it('Ausmustern sperrt das Gerät, blendet den Bildschirm aus und protokolliert', async () => {
    await db.owner.query(
      `INSERT INTO player (bildschirm_id, geraetekennung, zertifikat_seriennummer, zertifikat_fingerabdruck,
                           zertifikat_gueltig_bis)
       VALUES ($1, $2, 'cd34', $3, now() + interval '1 year')`,
      [b.id, 'b'.repeat(64), Buffer.alloc(32, 2)],
    );
    const ctx = { bereiche: [b.bereich_id], voll: true, standorte: [] };
    await withContext(db.appPool, ctx, (c) => retireBildschirm(c, b, it_, null));
    expect(await withContext(db.appPool, ctx, (c) => getBildschirm(c, b.id))).toBeNull();
    const p = await db.owner.query(
      'SELECT gesperrt_am IS NOT NULL AS gesperrt FROM player WHERE bildschirm_id = $1',
      [b.id],
    );
    expect(p.rows[0]).toEqual({ gesperrt: true });
    const s = await db.owner.query(
      "SELECT grund FROM zertifikat_sperren WHERE seriennummer = 'cd34'",
    );
    expect(s.rows[0]).toEqual({ grund: 'ausgemustert' });
    const a = await db.owner.query("SELECT details FROM audit_log WHERE aktion = 'ausgemustert'");
    expect(a.rows[0]!.details).toMatchObject({
      bildschirm: 'Stele',
      zertifikat_seriennummer: 'cd34',
    });
    const bestand = await bestandLaden(db.jobsPool);
    expect(bestand.bildschirme.find((z) => z.id === b.id)).toBeUndefined();
    await expect(
      withContext(db.appPool, ctx, (c) => retireBildschirm(c, b, it_, null)),
    ).rejects.toThrow('gibt es nicht mehr');
  });
});

describe('Eingang am Display (Migration 0064)', () => {
  it('lernt einmal aus dem Heartbeat, IT ändert, Manifest trägt ihn', async () => {
    // a screen of its own: the one above is retired by now
    const b = (
      await db.owner.query<{
        id: string;
        bereich_id: string;
        name: string;
        display_eingang: string | null;
      }>(
        `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung, drehung, aufloesung)
         SELECT bereich_id, gruppe_id, standort_id, 'Foyer', 'quer', 0, '1920x1080'
           FROM bildschirme LIMIT 1
         RETURNING id, bereich_id, name, display_eingang`,
      )
    ).rows[0]!;
    const player = (
      await db.owner.query<{ id: string }>(
        `INSERT INTO player (bildschirm_id, geraetekennung, zertifikat_seriennummer,
                             zertifikat_fingerabdruck, zertifikat_gueltig_bis)
         VALUES ($1, $2, 'e0e0e0', $3, now() + interval '1 year') RETURNING id`,
        [b.id, 'e'.repeat(64), Buffer.alloc(32, 9)],
      )
    ).rows[0]!.id;
    const lernen = async (e: string) =>
      (
        await db.gatewayPool.query<{ ok: boolean }>(
          'SELECT gateway_display_eingang($1, $2) AS ok',
          [player, e],
        )
      ).rows[0]!.ok;
    expect(await lernen('<x>')).toBe(false);
    expect(await lernen('HDMI 2')).toBe(true);
    expect(await lernen('HDMI 1')).toBe(false); // already learnt: stays
    const manifest = async () => {
      const bestand = await bestandLaden(db.jobsPool);
      return manifestFuer(
        bestand.bildschirme.find((z) => z.id === b.id)!,
        bestand,
      ).bildschirm;
    };
    expect(await manifest()).toMatchObject({ display_eingang: 'HDMI 2' });
    const zeile = (await withContext(
      db.appPool,
      { bereiche: [b.bereich_id], voll: true, standorte: [] },
      (c) => getBildschirm(c, b.id),
    ))!;
    expect(zeile.display_eingang).toBe('HDMI 2');
    await withContext(db.appPool, { bereiche: [b.bereich_id], voll: true, standorte: [] }, (c) =>
      setDisplayEingang(c, zeile, 'nicht', it_, null),
    );
    expect(await manifest()).not.toHaveProperty('display_eingang');
    expect(await lernen('HDMI 1')).toBe(false); // 'nicht' is a choice, not „not learnt“
    const log = await db.owner.query<{ aktion: string }>(
      "SELECT aktion FROM audit_log WHERE aktion LIKE 'display_eingang_%' ORDER BY id",
    );
    expect(log.rows.map((r) => r.aktion)).toEqual([
      'display_eingang_gelernt',
      'display_eingang_gesetzt',
    ]);
    await expect(
      db.owner.query("UPDATE bildschirme SET display_eingang = 'x;y' WHERE id = $1", [b.id]),
    ).rejects.toThrow(/check/);
    await expect(
      db.appPool.query('SELECT gateway_display_eingang($1, $2)', [player, 'HDMI 1']),
    ).rejects.toThrow(/permission denied/);
  });
});
