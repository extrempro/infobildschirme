// Kind of device (migration 0076): profile and address belong to a terminal, a change is
// logged, other areas see nothing, and the manifest stays as it is until players know it.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Terminal } from '../../src/lib/bedienung.ts';
import { getBildschirm, setBedienung, terminalVon } from '../../src/lib/server/bildschirme.ts';
import { withContext } from '../../src/lib/server/db/context.ts';
import { bestandLaden, manifestFuer } from '../../src/lib/server/manifest/bauen.ts';
import { createTestDb, type TestDb } from './setup.ts';

const it_ = { id: '00000000-0000-4000-8000-000000000003', anzeigename: '[Name IT]' };
const terminal: Terminal = {
  profil: 'intranet',
  adresse: 'https://intranet.example.com/terminal',
};
let db: TestDb;
let id: string;
let bereich: string;
let anderer: string;

const kontext = (b: string) => ({ bereiche: [b], voll: true, standorte: [] });
const lesen = async () =>
  (await withContext(db.appPool, kontext(bereich), (c) => getBildschirm(c, id)))!;
const setzen = async (t: Terminal | null) => {
  const b = await lesen();
  await withContext(db.appPool, kontext(bereich), (c) => setBedienung(c, b, t, it_, null));
};
const protokoll = async () =>
  (
    await db.owner.query<{ details: Record<string, unknown> }>(
      "SELECT details FROM audit_log WHERE aktion = 'bedienung_geaendert' ORDER BY zeit",
    )
  ).rows.map((r) => r.details);

beforeAll(async () => {
  db = await createTestDb();
  const b = await db.owner.query<{ id: string; kuerzel: string }>(
    "SELECT id, kuerzel FROM bereiche WHERE kuerzel IN ('oeffentlich', 'intern')",
  );
  bereich = b.rows.find((r) => r.kuerzel === 'intern')!.id;
  anderer = b.rows.find((r) => r.kuerzel === 'oeffentlich')!.id;
  const g = await db.owner.query<{ id: string }>(
    "INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Flur') RETURNING id",
    [bereich],
  );
  const s = await db.owner.query<{ id: string }>(
    "INSERT INTO standorte (kuerzel, name) VALUES ('standort-a', 'Standort A') RETURNING id",
  );
  const r = await db.owner.query<{ id: string }>(
    `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung, aufloesung)
     VALUES ($1, $2, $3, 'Terminal A', 'quer', '1920x1080') RETURNING id`,
    [bereich, g.rows[0]!.id, s.rows[0]!.id],
  );
  id = r.rows[0]!.id;
});

afterAll(async () => {
  await db?.drop();
});

describe('Bedienung', () => {
  it('Vorgabe ist ein Bildschirm', async () => {
    const b = await lesen();
    expect(b.geraeteart).toBe('bildschirm');
    expect(terminalVon(b)).toBeNull();
  });

  it('die Datenbank lehnt Halbes und andere Adressen als https ab', async () => {
    const versuch = (sql: string) =>
      db.owner.query(`UPDATE bildschirme SET ${sql} WHERE id = $1`, [id]);
    await expect(versuch("geraeteart = 'terminal'")).rejects.toThrow(/bildschirme_terminal_check/);
    await expect(versuch("terminal_adresse = 'https://intranet.example.com/'")).rejects.toThrow(
      /bildschirme_terminal_check/,
    );
    await expect(
      versuch(
        "geraeteart = 'terminal', terminal_profil = 'intranet', terminal_adresse = 'http://intranet.example.com/'",
      ),
    ).rejects.toThrow(/check/);
  });

  it('Terminal und zurück: gespeichert, protokolliert, Manifest unverändert', async () => {
    const manifest = async () => {
      const bestand = await bestandLaden(db.jobsPool);
      return manifestFuer(
        bestand.bildschirme.find((z) => z.id === id)!,
        bestand,
      ).bildschirm;
    };
    const vorher = await manifest();
    await setzen(terminal);
    const b = await lesen();
    expect(b.geraeteart).toBe('terminal');
    expect(terminalVon(b)).toEqual(terminal);
    expect(await manifest()).toEqual(vorher);

    // saving the same again writes nothing
    await setzen(terminal);
    expect(await protokoll()).toEqual([
      { bildschirm: 'Terminal A', vorher: null, nachher: terminal },
    ]);

    await setzen(null);
    expect((await lesen()).geraeteart).toBe('bildschirm');
    expect((await protokoll())[1]).toEqual({
      bildschirm: 'Terminal A',
      vorher: terminal,
      nachher: null,
    });
  });

  it('ein anderer Bereich sieht und ändert nichts', async () => {
    const b = await lesen();
    const fremd = kontext(anderer);
    expect(await withContext(db.appPool, fremd, (c) => getBildschirm(c, id))).toBeNull();
    await expect(
      withContext(db.appPool, fremd, (c) => setBedienung(c, b, terminal, it_, null)),
    ).rejects.toThrow('gibt es nicht mehr');
    expect((await lesen()).geraeteart).toBe('bildschirm');
  });
});
