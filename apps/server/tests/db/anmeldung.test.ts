import { randomBytes } from 'node:crypto';
import { generate } from 'otplib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { shortenIp } from '../../src/lib/server/audit.ts';
import { loadAccess } from '../../src/lib/server/auth/access.ts';
import { encryptSecret } from '../../src/lib/server/auth/crypto.ts';
import {
  completeInvitation,
  createInvitation,
  findInvitation,
  resetAccess,
  revokeInvitation,
} from '../../src/lib/server/auth/einladungen.ts';
import {
  checkPassword,
  MAX_FEHLVERSUCHE,
  verifyTotpStep,
} from '../../src/lib/server/auth/local.ts';
import { hashPassword } from '../../src/lib/server/auth/password.ts';
import { createSession, loadSession } from '../../src/lib/server/auth/sessions.ts';
import { ssoLogin } from '../../src/lib/server/auth/sso.ts';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import { addGruppe, resyncSsoRollen } from '../../src/lib/server/verwaltung.ts';
import { createTestDb, type TestDb } from './setup.ts';

let db: TestDb;
let A: string;
let B: string;
let voll: DbContext;
const key = randomBytes(32);
const admin = { id: '00000000-0000-4000-8000-000000000001', anzeigename: '[Name IT]' };
const FAST = { memory: 1024, passes: 1, parallelism: 1 };

beforeAll(async () => {
  db = await createTestDb();
  const { rows } = await db.appPool.query<{ id: string; kuerzel: string }>(
    'SELECT id, kuerzel FROM bereiche_liste()',
  );
  A = rows.find((r) => r.kuerzel === 'oeffentlich')!.id;
  B = rows.find((r) => r.kuerzel === 'intern')!.id;
  voll = { bereiche: rows.map((r) => r.id), voll: true };
});

afterAll(async () => {
  await db?.drop();
});

const auditAktionen = async (objekt?: string) => {
  const { rows } = await db.owner.query<{ aktion: string }>(
    `SELECT aktion FROM audit_log ${objekt ? 'WHERE objekt = $1' : ''} ORDER BY id`,
    objekt ? [objekt] : [],
  );
  return rows.map((r) => r.aktion);
};

describe('Definer-Funktionen', () => {
  it('bereiche_liste liefert die Bereiche auch ohne Kontext', async () => {
    const { rows } = await db.appPool.query('SELECT * FROM bereiche_liste()');
    expect(rows.length).toBe(3);
  });

  it('sso_gruppen sind nur mit voller Sicht sichtbar und änderbar', async () => {
    await expect(
      withContext(db.appPool, { bereiche: [A], voll: false }, (c) =>
        c.query(
          "INSERT INTO sso_gruppen (gruppe, rolle, bereich_id) VALUES ('x', 'redaktion', $1)",
          [A],
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });
});

describe('SSO-Anmeldung und Rollen aus Gruppen', () => {
  it('legt das Konto an und vergibt Rollen aus den Gruppen; ohne passende Gruppe keine Rolle', async () => {
    await withContext(db.appPool, voll, (c) =>
      addGruppe(
        c,
        { gruppe: 'grp-redaktion-a', rolle: 'redaktion', bereichId: A, standortId: null },
        admin,
        null,
      ),
    );
    const ok = await ssoLogin(
      db.appPool,
      {
        sub: 'sub-red',
        anzeigename: '[Name A]',
        email: 'a@example.com',
        gruppen: ['grp-redaktion-a', 'andere'],
      },
      null,
      '10.0.0.5',
    );
    expect(ok.hatRollen).toBe(true);
    const zugriff = await loadAccess(db.appPool, ok.benutzer.id, null);
    expect(zugriff.rollen).toEqual([{ rolle: 'redaktion', bereich_id: A, standort_id: null }]);
    expect(zugriff.voll).toBe(false);

    const ohne = await ssoLogin(
      db.appPool,
      { sub: 'sub-ohne', anzeigename: '[Name B]', email: null, gruppen: ['andere'] },
      null,
      null,
    );
    expect(ohne.hatRollen).toBe(false);
    expect(await auditAktionen(ok.benutzer.id)).toContain('rollen_geaendert');
  });

  it('die Gruppe aus der Einrichtung ergibt Verwaltung', async () => {
    const r = await ssoLogin(
      db.appPool,
      { sub: 'sub-it', anzeigename: '[Name IT]', email: null, gruppen: ['grp-it'] },
      'grp-it',
      null,
    );
    const zugriff = await loadAccess(db.appPool, r.benutzer.id, null);
    expect(zugriff.voll).toBe(true);
  });

  it('entfernt Rollen, wenn die Gruppe fehlt, und lässt manuelle Rollen stehen', async () => {
    const first = await ssoLogin(
      db.appPool,
      { sub: 'sub-wechsel', anzeigename: '[Name C]', email: null, gruppen: ['grp-redaktion-a'] },
      null,
      null,
    );
    await db.owner.query(
      "INSERT INTO rollen_zuweisungen (benutzer_id, rolle, bereich_id, quelle) VALUES ($1, 'notfall', $2, 'manuell')",
      [first.benutzer.id, B],
    );
    await ssoLogin(
      db.appPool,
      { sub: 'sub-wechsel', anzeigename: '[Name C]', email: null, gruppen: [] },
      null,
      null,
    );
    const zugriff = await loadAccess(db.appPool, first.benutzer.id, null);
    expect(zugriff.rollen).toEqual([{ rolle: 'notfall', bereich_id: B, standort_id: null }]);
  });

  it('neue Zuordnungen wirken sofort für vorhandene Konten (letzte Gruppen)', async () => {
    const r = await ssoLogin(
      db.appPool,
      { sub: 'sub-spaeter', anzeigename: '[Name D]', email: null, gruppen: ['grp-intern'] },
      null,
      null,
    );
    expect(r.hatRollen).toBe(false);
    await withContext(db.appPool, voll, async (c) => {
      await addGruppe(
        c,
        { gruppe: 'grp-intern', rolle: 'redaktion', bereichId: B, standortId: null },
        admin,
        null,
      );
      await resyncSsoRollen(c, null, admin, null);
    });
    const zugriff = await loadAccess(db.appPool, r.benutzer.id, null);
    expect(zugriff.bereiche.map((b) => b.id)).toEqual([B]);
  });

  it('deaktivierte Konten haben keine Rollen', async () => {
    const r = await ssoLogin(
      db.appPool,
      { sub: 'sub-aus', anzeigename: '[Name E]', email: null, gruppen: ['grp-redaktion-a'] },
      null,
      null,
    );
    await db.owner.query('UPDATE benutzer SET aktiv = false WHERE id = $1', [r.benutzer.id]);
    expect((await loadAccess(db.appPool, r.benutzer.id, null)).rollen).toEqual([]);
  });
});

describe('Sitzungen', () => {
  it('gelten bis 30 Minuten Leerlauf und höchstens 8 Stunden', async () => {
    const r = await ssoLogin(
      db.appPool,
      { sub: 'sub-sitzung', anzeigename: '[Name F]', email: null, gruppen: ['grp-redaktion-a'] },
      null,
      null,
    );
    const t1 = await createSession(
      db.appPool,
      { benutzerId: r.benutzer.id, art: 'sso', ip: '10.0.0.9' },
      shortenIp,
    );
    expect((await loadSession(db.appPool, t1))?.benutzer.id).toBe(r.benutzer.id);

    await db.owner.query("UPDATE sitzungen SET letzte_aktivitaet = now() - interval '31 minutes'");
    expect(await loadSession(db.appPool, t1)).toBeNull();

    const t2 = await createSession(
      db.appPool,
      { benutzerId: r.benutzer.id, art: 'sso', ip: null },
      shortenIp,
    );
    await db.owner.query("UPDATE sitzungen SET laeuft_ab = now() - interval '1 second'");
    expect(await loadSession(db.appPool, t2)).toBeNull();
  });

  it('speichert nur den Hash des Tokens und die gekürzte IP', async () => {
    const r = await ssoLogin(
      db.appPool,
      { sub: 'sub-hash', anzeigename: '[Name G]', email: null, gruppen: ['grp-redaktion-a'] },
      null,
      null,
    );
    const token = await createSession(
      db.appPool,
      { benutzerId: r.benutzer.id, art: 'sso', ip: '10.0.0.77' },
      shortenIp,
    );
    const { rows } = await db.owner.query<{ token_hash: Buffer; ip_gekuerzt: string }>(
      'SELECT token_hash, ip_gekuerzt FROM sitzungen WHERE benutzer_id = $1',
      [r.benutzer.id],
    );
    expect(rows[0]!.token_hash.toString('base64url')).not.toBe(token);
    expect(rows[0]!.ip_gekuerzt).toBe('10.0.0.0');
  });
});

describe('Einladung und lokale Anmeldung', () => {
  let benutzerId: string;
  let einladungsToken: string;
  const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

  it('legt ein lokales Konto mit Rolle und Link an', async () => {
    const r = await withContext(db.appPool, voll, (c) =>
      createInvitation(
        c,
        {
          anzeigename: '[Name Extern]',
          email: 'Extern@Example.com',
          rolle: 'lokale_redaktion',
          bereichId: A,
        },
        admin,
        null,
      ),
    );
    benutzerId = r.benutzerId;
    einladungsToken = r.token;
    const e = await findInvitation(db.appPool, r.token);
    expect(e?.email).toBe('extern@example.com');
    await expect(
      withContext(db.appPool, voll, (c) =>
        createInvitation(
          c,
          { anzeigename: 'x', email: 'extern@example.com', rolle: 'redaktion', bereichId: A },
          admin,
          null,
        ),
      ),
    ).rejects.toThrow(/schon ein lokales Konto/);
  });

  it('ohne zweiten Faktor ist keine Anmeldung möglich', async () => {
    await db.owner.query('UPDATE benutzer SET passwort_hash = $2 WHERE id = $1', [
      benutzerId,
      await hashPassword('vorher gesetzt 123', FAST),
    ]);
    const r = await checkPassword(db.appPool, 'extern@example.com', 'vorher gesetzt 123', null);
    expect(r.ok).toBe(false);
    await db.owner.query('UPDATE benutzer SET passwort_hash = NULL WHERE id = $1', [benutzerId]);
  });

  it('schließt die Einladung mit Passwort und TOTP zusammen ab, nur einmal', async () => {
    const e = (await findInvitation(db.appPool, einladungsToken))!;
    await completeInvitation(
      db.appPool,
      {
        einladungId: e.id,
        benutzerId,
        passwortHash: await hashPassword('ein gutes langes passwort', FAST),
        faktor: { art: 'totp', geheimnis: encryptSecret(secret, key), schritt: 0 },
      },
      null,
    );
    expect(await findInvitation(db.appPool, einladungsToken)).toBeNull();
    await expect(
      completeInvitation(
        db.appPool,
        {
          einladungId: e.id,
          benutzerId,
          passwortHash: 'x',
          faktor: { art: 'totp', geheimnis: encryptSecret(secret, key), schritt: 0 },
        },
        null,
      ),
    ).rejects.toThrow(/nicht mehr gültig/);
  });

  it('meldet bei falschem Passwort und unbekannter E-Mail dasselbe', async () => {
    const falsch = await checkPassword(
      db.appPool,
      'extern@example.com',
      'falsches passwort!!',
      null,
    );
    const unbekannt = await checkPassword(
      db.appPool,
      'niemand@example.com',
      'falsches passwort!!',
      null,
    );
    expect(falsch).toEqual({ ok: false, grund: 'falsch' });
    expect(unbekannt).toEqual({ ok: false, grund: 'falsch' });
  });

  it('nimmt das richtige Passwort an und nennt die Methoden', async () => {
    const r = await checkPassword(
      db.appPool,
      'EXTERN@example.com',
      'ein gutes langes passwort',
      null,
    );
    expect(r).toMatchObject({ ok: true, methoden: { totp: true, passkey: false } });
  });

  it('nimmt einen gültigen Code einmal an', async () => {
    const benutzer = { id: benutzerId, anzeigename: '[Name Extern]' };
    const code = await generate({ secret });
    expect(await verifyTotpStep(db.appPool, benutzer, code, key, null)).toEqual({ ok: true });
    expect((await verifyTotpStep(db.appPool, benutzer, code, key, null)).ok).toBe(false);
    await db.owner.query('UPDATE benutzer SET fehlversuche = 0 WHERE id = $1', [benutzerId]);
  });

  it(`sperrt nach ${MAX_FEHLVERSUCHE} falschen Codes für 15 Minuten und protokolliert jeden Fehlversuch`, async () => {
    const benutzer = { id: benutzerId, anzeigename: '[Name Extern]' };
    const r1 = await verifyTotpStep(db.appPool, benutzer, '000000', key, null);
    const r2 = await verifyTotpStep(db.appPool, benutzer, '000001', key, null);
    const r3 = await verifyTotpStep(db.appPool, benutzer, '000002', key, null);
    expect(r1).toEqual({ ok: false, gesperrt: false, uebrig: 2 });
    expect(r2).toEqual({ ok: false, gesperrt: false, uebrig: 1 });
    expect(r3).toMatchObject({ ok: false, gesperrt: true });
    // Locked: even the correct code is refused.
    const code = await generate({ secret, epoch: Math.floor(Date.now() / 1000) + 30 });
    expect(await verifyTotpStep(db.appPool, benutzer, code, key, null)).toMatchObject({
      gesperrt: true,
    });
    const { rows } = await db.owner.query<{ minuten: number }>(
      'SELECT round(extract(epoch FROM gesperrt_bis - now()) / 60) AS minuten FROM benutzer WHERE id = $1',
      [benutzerId],
    );
    expect(Number(rows[0]!.minuten)).toBe(15);
    const { rows: log } = await db.owner.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM audit_log WHERE benutzer_id = $1 AND aktion = 'zweiter_faktor_falsch'",
      [benutzerId],
    );
    expect(log[0]!.n).toBeGreaterThanOrEqual(3);
    expect(
      await checkPassword(db.appPool, 'extern@example.com', 'ein gutes langes passwort', null),
    ).toMatchObject({
      ok: false,
      grund: 'gesperrt',
    });
  });

  it('speichert einen Passkey mit langer Credential-ID beim Abschluss der Einladung', async () => {
    const r = await withContext(db.appPool, voll, (c) =>
      createInvitation(
        c,
        {
          anzeigename: '[Name Passkey]',
          email: 'passkey@example.com',
          rolle: 'redaktion',
          bereichId: A,
        },
        admin,
        null,
      ),
    );
    const e = (await findInvitation(db.appPool, r.token))!;
    const id = randomBytes(300).toString('base64url');
    await completeInvitation(
      db.appPool,
      {
        einladungId: e.id,
        benutzerId: r.benutzerId,
        passwortHash: await hashPassword('ein gutes langes passwort', FAST),
        faktor: {
          art: 'passkey',
          passkey: { id, publicKey: randomBytes(77), counter: 0, transports: ['internal'] },
          name: 'Passkey',
        },
      },
      null,
    );
    const { rows } = await db.owner.query(
      'SELECT length(id) AS n FROM passkeys WHERE benutzer_id = $1',
      [r.benutzerId],
    );
    expect(rows[0]).toMatchObject({ n: 400 });
  });

  it('Zurücksetzen löscht Passwort, Faktoren und Sitzungen und erzeugt einen neuen Link', async () => {
    await createSession(db.appPool, { benutzerId, art: 'lokal', ip: null }, shortenIp);
    const token = await withContext(db.appPool, voll, (c) =>
      resetAccess(c, benutzerId, admin, null),
    );
    const { rows } = await db.owner.query(
      `SELECT passwort_hash, gesperrt_bis,
              (SELECT count(*)::int FROM totp WHERE benutzer_id = b.id) AS totp,
              (SELECT count(*)::int FROM sitzungen WHERE benutzer_id = b.id) AS sitzungen
         FROM benutzer b WHERE id = $1`,
      [benutzerId],
    );
    expect(rows[0]).toMatchObject({
      passwort_hash: null,
      gesperrt_bis: null,
      totp: 0,
      sitzungen: 0,
    });
    expect((await findInvitation(db.appPool, token))?.art).toBe('zuruecksetzen');
    const e = (await findInvitation(db.appPool, token))!;
    expect(await withContext(db.appPool, voll, (c) => revokeInvitation(c, e.id, admin, null))).toBe(
      true,
    );
    expect(await findInvitation(db.appPool, token)).toBeNull();
  });
});
