// Deleting accounts (Verwaltung › Benutzer) and the nightly clean-up of company accounts
// without a role: never oneself or the last IT account, sessions go with the account,
// the audit log keeps the name.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import {
  aufraeumen,
  aufraeumenSetzen,
  aufraeumKandidaten,
  benutzerLoeschen,
  LoeschFehler,
  loeschSperre,
} from '../../src/lib/server/benutzer-loeschen.ts';
import { benutzerAufraeumen } from '../../src/lib/server/jobs/auftraege.ts';
import { createTestDb, type TestDb } from './setup.ts';

let db: TestDb;
let voll: DbContext;

async function konto(
  name: string,
  art: 'sso' | 'lokal',
  o: { it?: boolean; rolle?: boolean; tageHer?: number | null } = {},
): Promise<string> {
  const { rows } = await db.owner.query<{ id: string }>(
    `INSERT INTO benutzer (art, anzeigename, email, oidc_sub, letzte_anmeldung, erstellt_am)
     VALUES ($1, $2, $3, $4, $5, now() - interval '400 days') RETURNING id`,
    [
      art,
      name,
      `${name.toLowerCase().replace(/\W+/g, '-')}@example.com`,
      art === 'sso' ? `sub-${name}` : null,
      o.tageHer === null ? null : new Date(Date.now() - (o.tageHer ?? 1) * 86_400_000),
    ],
  );
  const id = rows[0]!.id;
  if (o.it) {
    await db.owner.query(
      "INSERT INTO rollen_zuweisungen (benutzer_id, rolle, quelle) VALUES ($1, 'verwaltung', 'sso')",
      [id],
    );
  }
  if (o.rolle) {
    await db.owner.query(
      `INSERT INTO rollen_zuweisungen (benutzer_id, rolle, bereich_id, quelle)
       SELECT $1, 'redaktion', id, 'sso' FROM bereiche WHERE kuerzel = 'oeffentlich'`,
      [id],
    );
  }
  return id;
}

const handelnd = (id: string) => ({ id, anzeigename: '[Name IT]' });
const imKontext = <T>(fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, voll, fn);

beforeAll(async () => {
  db = await createTestDb();
  const { rows } = await db.owner.query<{ id: string }>('SELECT id FROM bereiche');
  voll = { bereiche: rows.map((r) => r.id), voll: true, standorte: [] };
});

beforeEach(async () => {
  await db.owner.query('DELETE FROM benutzer');
  await db.owner.query("DELETE FROM einstellungen WHERE schluessel = 'benutzer.aufraeumen'");
});

afterAll(async () => {
  await db?.drop();
});

describe('Konto löschen', () => {
  it('löscht mit Sitzungen und Rollen, das Protokoll behält den Namen', async () => {
    const it1 = await konto('IT A', 'sso', { it: true });
    const p = await konto('Person A', 'sso', { rolle: true });
    await db.owner.query(
      "INSERT INTO sitzungen (token_hash, benutzer_id, art, laeuft_ab) VALUES (sha256('x'), $1, 'sso', now() + interval '1 hour')",
      [p],
    );
    const namen = await imKontext((c) => benutzerLoeschen(c, [p], handelnd(it1), null));
    expect(namen).toEqual(['Person A']);
    const rest = await db.owner.query(
      `SELECT (SELECT count(*) FROM benutzer WHERE id = $1)::int AS b,
              (SELECT count(*) FROM sitzungen WHERE benutzer_id = $1)::int AS s,
              (SELECT count(*) FROM rollen_zuweisungen WHERE benutzer_id = $1)::int AS r`,
      [p],
    );
    expect(rest.rows[0]).toEqual({ b: 0, s: 0, r: 0 });
    const log = await db.owner.query(
      "SELECT objekt, details FROM audit_log WHERE modul = 'benutzer' AND aktion = 'geloescht'",
    );
    expect(log.rows).toEqual([{ objekt: p, details: { name: 'Person A', art: 'sso' } }]);
  });

  it('sperrt das eigene Konto und das letzte IT-Konto', async () => {
    const it1 = await konto('IT A', 'sso', { it: true });
    const p = await konto('Person A', 'lokal');
    await imKontext(async (c) => {
      expect(await loeschSperre(c, it1, it1)).toMatch(/eigenes Konto/);
      expect(await loeschSperre(c, it1, p)).toMatch(/letzte Konto/);
      expect(await loeschSperre(c, p, it1)).toBeNull();
    });
    await expect(imKontext((c) => benutzerLoeschen(c, [it1], handelnd(p), null))).rejects.toThrow(
      LoeschFehler,
    );
  });

  it('löscht nicht alle IT-Konten auf einmal', async () => {
    const it1 = await konto('IT A', 'sso', { it: true });
    const it2 = await konto('IT B', 'sso', { it: true });
    const it3 = await konto('IT C', 'sso', { it: true });
    await expect(
      imKontext((c) => benutzerLoeschen(c, [it2, it3], handelnd(it1), null)),
    ).resolves.toHaveLength(2);
    const it4 = await konto('IT D', 'sso', { it: true });
    const p = await konto('Person A', 'lokal');
    await expect(
      imKontext((c) => benutzerLoeschen(c, [it1, it4], handelnd(p), null)),
    ).rejects.toThrow(/kein Konto mit der Rolle Verwaltung/);
  });
});

describe('Aufräumen', () => {
  it('ist ohne Einstellung aus', async () => {
    await konto('Alt A', 'sso', { tageHer: 200 });
    expect(await imKontext((c) => aufraeumen(c))).toEqual({ an: false, tage: 90 });
    expect(await benutzerAufraeumen(db.jobsPool)).toBe(0);
  });

  it('löscht nur Firmenkonten ohne Rolle nach der Frist und protokolliert', async () => {
    const it1 = await konto('IT A', 'sso', { it: true, tageHer: 200 });
    const alt = await konto('Alt A', 'sso', { tageHer: 120 });
    const nie = await konto('Nie A', 'sso', { tageHer: null });
    await konto('Frisch A', 'sso', { tageHer: 10 });
    await konto('Mit Rolle A', 'sso', { rolle: true, tageHer: 200 });
    await konto('Lokal A', 'lokal', { tageHer: 200 });
    await imKontext((c) => aufraeumenSetzen(c, { an: true, tage: 90 }, handelnd(it1), null));
    const kandidaten = await imKontext((c) => aufraeumKandidaten(c, 90));
    expect(kandidaten.sort()).toEqual([alt, nie].sort());

    expect(await benutzerAufraeumen(db.jobsPool)).toBe(2);
    const namen = await db.owner.query<{ anzeigename: string }>(
      'SELECT anzeigename FROM benutzer ORDER BY anzeigename',
    );
    expect(namen.rows.map((r) => r.anzeigename)).toEqual([
      'Frisch A',
      'IT A',
      'Lokal A',
      'Mit Rolle A',
    ]);
    const log = await db.owner.query<{ details: { name: string; tage: number } }>(
      "SELECT details FROM audit_log WHERE modul = 'benutzer' AND aktion = 'aufgeraeumt' ORDER BY id",
    );
    expect(log.rows.map((r) => r.details.name).sort()).toEqual(['Alt A', 'Nie A']);
    expect(log.rows[0]!.details.tage).toBe(90);
  });

  it('prüft die Tage', async () => {
    const it1 = await konto('IT A', 'sso', { it: true });
    await expect(
      imKontext((c) => aufraeumenSetzen(c, { an: true, tage: 5 }, handelnd(it1), null)),
    ).rejects.toThrow(/zwischen 30 und 730/);
  });
});
