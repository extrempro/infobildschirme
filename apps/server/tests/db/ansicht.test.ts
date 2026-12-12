// „Ansicht als …“ (from 0.65.0): only views of non-IT accounts or roles, bound to the
// session, ends after 30 minutes or on request, logged.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ansichtBeenden,
  ansichtKonto,
  ansichtLaden,
  ansichtRolle,
} from '../../src/lib/server/auth/ansicht.ts';
import { createSession } from '../../src/lib/server/auth/sessions.ts';
import { createTestDb, type TestDb } from './setup.ts';

let db: TestDb;
let it_: { id: string; anzeigename: string };
let redaktion: string;
let kollege: string;
let bereichA: string;
let token: string;

beforeAll(async () => {
  db = await createTestDb();
  bereichA = (
    await db.owner.query<{ id: string }>("SELECT id FROM bereiche WHERE kuerzel = 'oeffentlich'")
  ).rows[0]!.id;
  const neu = async (name: string) =>
    (
      await db.owner.query<{ id: string }>(
        `INSERT INTO benutzer (art, anzeigename, email) VALUES ('lokal', $1, $2) RETURNING id`,
        [name, `${name.toLowerCase().replace(/\W/g, '')}@example.com`],
      )
    ).rows[0]!.id;
  const itId = await neu('[Name IT]');
  redaktion = await neu('[Name Redaktion]');
  kollege = await neu('[Name IT 2]');
  await db.owner.query(
    `INSERT INTO rollen_zuweisungen (benutzer_id, rolle, bereich_id, quelle) VALUES
       ($1, 'verwaltung', NULL, 'manuell'), ($2, 'redaktion', $4, 'manuell'),
       ($3, 'verwaltung', NULL, 'manuell')`,
    [itId, redaktion, kollege, bereichA],
  );
  it_ = { id: itId, anzeigename: '[Name IT]' };
  token = await createSession(db.appPool, { benutzerId: itId, art: 'lokal', ip: null }, () => null);
});

afterAll(async () => {
  await db?.drop();
});

describe('Ansicht als', () => {
  it('ein Konto der Redaktion: Rollen des Kontos, Protokoll', async () => {
    await ansichtKonto(db.appPool, token, redaktion, it_, null);
    const a = await ansichtLaden(db.appPool, token);
    expect(a?.quelle).toBe('konto');
    expect(a?.name).toBe('[Name Redaktion]');
    expect(a?.rollen).toEqual([{ rolle: 'redaktion', bereich_id: bereichA, standort_id: null }]);
    expect(a!.bis.getTime() - Date.now()).toBeGreaterThan(29 * 60_000);
    const log = await db.owner.query<{ objekt: string }>(
      "SELECT objekt FROM audit_log WHERE aktion = 'ansicht_begonnen'",
    );
    expect(log.rows.map((r) => r.objekt)).toContain('[Name Redaktion]');
  });

  it('nicht für die IT und nicht für sich selbst', async () => {
    await expect(ansichtKonto(db.appPool, token, kollege, it_, null)).rejects.toThrow(
      /Konten der IT/,
    );
    await expect(ansichtKonto(db.appPool, token, it_.id, it_, null)).rejects.toThrow(/selbst/);
    await expect(
      ansichtRolle(
        db.appPool,
        token,
        [{ rolle: 'verwaltung', bereich_id: null, standort_id: null }],
        it_,
        null,
      ),
    ).rejects.toThrow(/Verwaltung/);
  });

  it('eine Rolle ohne Konto; beenden mit Protokoll', async () => {
    await ansichtRolle(
      db.appPool,
      token,
      [{ rolle: 'notfall', bereich_id: bereichA, standort_id: null }],
      it_,
      null,
    );
    const a = await ansichtLaden(db.appPool, token);
    expect(a?.quelle).toBe('rolle');
    expect(a?.name).toBe('Rolle Notfall auslösen');
    await ansichtBeenden(db.appPool, token, it_, null);
    expect(await ansichtLaden(db.appPool, token)).toBeNull();
    const n = await db.owner.query("SELECT 1 FROM audit_log WHERE aktion = 'ansicht_beendet'");
    expect(n.rowCount).toBe(1);
  });

  it('endet nach Ablauf und wenn das Konto IT wird', async () => {
    await ansichtKonto(db.appPool, token, redaktion, it_, null);
    await db.owner.query("UPDATE sitzungen SET ansicht_bis = now() - interval '1 second'");
    expect(await ansichtLaden(db.appPool, token)).toBeNull();
    await ansichtKonto(db.appPool, token, redaktion, it_, null);
    await db.owner.query(
      `INSERT INTO rollen_zuweisungen (benutzer_id, rolle, quelle) VALUES ($1, 'verwaltung', 'manuell')`,
      [redaktion],
    );
    expect(await ansichtLaden(db.appPool, token)).toBeNull();
  });

  it('die Datenbank lässt Konto und Rolle nicht gleichzeitig zu', async () => {
    await expect(
      db.owner.query(
        `UPDATE sitzungen SET ansicht_benutzer = $1, ansicht_rollen = '[]', ansicht_bis = now()`,
        [redaktion],
      ),
    ).rejects.toThrow(/sitzungen_ansicht_check/);
  });
});
