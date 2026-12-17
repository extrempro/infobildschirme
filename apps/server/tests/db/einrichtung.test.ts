// Setup checklist on the overview (0.131.0): reads with the rights of the app, skipping and
// hiding are kept for the whole IT and logged.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import { einrichtungAendern, einrichtungLaden } from '../../src/lib/server/einrichtung.ts';
import { createTestDb, type TestDb } from './setup.ts';

const it_ = { id: '00000000-0000-4000-8000-000000000001', anzeigename: '[Name IT]' };
let db: TestDb;
let voll: DbContext;
const als = <T>(fn: Parameters<typeof withContext<T>>[2]) => withContext(db.appPool, voll, fn);
const laden = () => als((c) => einrichtungLaden(c, { oidc: true, ca: false }));

beforeAll(async () => {
  db = await createTestDb();
  const { rows } = await db.owner.query<{ id: string }>('SELECT id FROM bereiche');
  voll = { bereiche: rows.map((r) => r.id), voll: true, standorte: [] };
});

afterAll(async () => {
  await db?.drop();
});

describe('Einrichtung', () => {
  it('liest den Stand jedes Schritts; Anmeldung und CA kommen aus der Konfiguration', async () => {
    const e = await laden();
    expect(e.schritte).toHaveLength(11);
    expect(e.schritte.find((s) => s.id === 'anmeldung')?.erledigt).toBe(true);
    expect(e.schritte.find((s) => s.id === 'zertifikate')?.erledigt).toBe(false);
    expect(e.ausgeblendet).toBe(false);
    expect(e.schritte.every((s) => !s.uebersprungen)).toBe(true);
  });

  it('erkennt einen angelegten Standort', async () => {
    const vorher = (await laden()).schritte.find((s) => s.id === 'standorte')!.erledigt;
    if (!vorher) {
      await db.owner.query(
        "INSERT INTO standorte (name, kuerzel) VALUES ('Standort A', 'standort-a')",
      );
    }
    expect((await laden()).schritte.find((s) => s.id === 'standorte')?.erledigt).toBe(true);
  });

  it('überspringt Schritte, nimmt sie zurück, blendet aus und ein – mit Protokoll', async () => {
    await als((c) =>
      einrichtungAendern(c, { art: 'ueberspringen', schritt: 'spielplan' }, it_, null),
    );
    await als((c) =>
      einrichtungAendern(c, { art: 'ueberspringen', schritt: 'spielplan' }, it_, null),
    );
    let e = await laden();
    expect(e.schritte.find((s) => s.id === 'spielplan')?.uebersprungen).toBe(true);
    const zahl = e.erledigt;

    await als((c) =>
      einrichtungAendern(c, { art: 'zuruecknehmen', schritt: 'spielplan' }, it_, null),
    );
    e = await laden();
    expect(e.schritte.find((s) => s.id === 'spielplan')?.uebersprungen).toBe(false);
    expect(e.erledigt).toBe(zahl - 1);

    await als((c) => einrichtungAendern(c, { art: 'ausblenden' }, it_, null));
    expect((await laden()).ausgeblendet).toBe(true);
    await als((c) => einrichtungAendern(c, { art: 'einblenden' }, it_, null));
    expect((await laden()).ausgeblendet).toBe(false);

    const p = await db.owner.query<{ aktion: string; objekt: string | null }>(
      "SELECT aktion, objekt FROM audit_log WHERE modul = 'einrichtung' ORDER BY id",
    );
    expect(p.rows.map((r) => r.aktion)).toEqual([
      'ueberspringen',
      'ueberspringen',
      'zuruecknehmen',
      'ausblenden',
      'einblenden',
    ]);
    expect(p.rows[0]?.objekt).toBe('spielplan');
  });

  it('ignoriert unbekannte Schritte in der gespeicherten Einstellung', async () => {
    await db.owner.query(
      `UPDATE einstellungen SET wert = '{"ausgeblendet": "ja", "uebersprungen": ["gibtsnicht", "sso"]}'
        WHERE schluessel = 'einrichtung'`,
    );
    const e = await laden();
    expect(e.ausgeblendet).toBe(false);
    expect(e.schritte.filter((s) => s.uebersprungen).map((s) => s.id)).toEqual(
      e.schritte.find((s) => s.id === 'sso')?.erledigt ? [] : ['sso'],
    );
  });
});
