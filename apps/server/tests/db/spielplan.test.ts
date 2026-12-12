// Spielplan-API (migration 0007): the worker stores, checks and logs; the app only reads,
// may ask for a fetch and hides kinds of performance (from 0.73.0).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../../src/lib/server/db/context.ts';
import {
  beispielAntwort,
  beispielProduktion,
  beispielTermin,
} from '../../src/lib/server/spielplan/beispiel.ts';
import {
  abdeckung,
  abrufAnfordern,
  abrufProtokoll,
  produktionenListe,
  produktionVorschau,
  spielplanStand,
  standWarnung,
  terminarten,
  terminartenSetzen,
} from '../../src/lib/server/spielplan/lesen.ts';
import {
  EinstellungFehler,
  spielplanAdresseSetzen,
  spielplanEintrag,
  wirksameAdresse,
} from '../../src/lib/server/spielplan/einstellung.ts';
import type { Holer } from '../../src/lib/server/spielplan/holen.ts';
import { spielplanAktualisieren } from '../../src/lib/server/spielplan/speichern.ts';
import { spielplanLaden } from '../../src/lib/server/manifest/bauen.ts';
import { createTestDb, type TestDb } from './setup.ts';

let db: TestDb;
let bereich: string;
const IT = { bereiche: [] as string[], voll: true };
const URL = 'https://api.example.com/spielplan';

function liefert(body: unknown, status = 200): Holer {
  return async () => ({ status, text: typeof body === 'string' ? body : JSON.stringify(body) });
}

/** n future performances in one production. */
function termine(n: number, start = 1) {
  return Array.from({ length: n }, (_, i) =>
    beispielTermin({
      auff_nr: String(start + i),
      start: `2099-01-${String(1 + (i % 28)).padStart(2, '0')} 19:00:00`,
      end: `2099-01-${String(1 + (i % 28)).padStart(2, '0')} 22:00:00`,
      show_in_display_groups: i % 2 ? ['Anzeigegruppe 1', 'Anzeigegruppe 2'] : ['Anzeigegruppe 1'],
    }),
  );
}

beforeAll(async () => {
  db = await createTestDb();
  const b = await db.owner.query<{ id: string }>(
    "SELECT id FROM bereiche WHERE kuerzel = 'oeffentlich'",
  );
  bereich = b.rows[0]!.id;
  IT.bereiche = [bereich];
});
afterAll(async () => {
  await db?.drop();
});

describe('Abruf', () => {
  it('erster Abruf übernimmt alles und steht im Protokoll', async () => {
    const b = await spielplanAktualisieren(db.jobsPool, URL, {
      holen: liefert(
        beispielAntwort([
          beispielProduktion({ termine: termine(10) }),
          beispielProduktion({ title: 'Produktion Y', picture: '', termine: termine(2, 100) }),
        ]),
      ),
    });
    expect(b).toMatchObject({
      ergebnis: 'ok',
      produktionen: 2,
      termine: 12,
      neu: 12,
      geaendert: 0,
      entfernt: 0,
    });
    const n = await db.owner.query('SELECT count(*)::int AS n FROM spielplan_termine');
    expect(n.rows[0].n).toBe(12);
  });

  it('Änderungen, neue und entfernte Termine werden gezählt; verschwundene Produktion wird inaktiv', async () => {
    const neu = termine(10);
    neu[0] = beispielTermin({
      ...neu[0],
      auff_nr: '1',
      start: '2099-01-01 19:00:00',
      status: 'Ausverkauft',
    });
    neu.push(...termine(1, 50));
    const b = await spielplanAktualisieren(db.jobsPool, URL, {
      holen: liefert(beispielAntwort([beispielProduktion({ termine: neu })])),
    });
    expect(b).toMatchObject({ ergebnis: 'ok', termine: 11, neu: 1, geaendert: 1, entfernt: 2 });
    const p = await db.owner.query(
      'SELECT titel, aktiv FROM spielplan_produktionen ORDER BY titel',
    );
    expect(p.rows).toEqual([
      { titel: 'Produktion X', aktiv: true },
      { titel: 'Produktion Y', aktiv: false },
    ]);
  });

  it('weniger als die Hälfte: verworfen, alter Stand bleibt', async () => {
    const b = await spielplanAktualisieren(db.jobsPool, URL, {
      holen: liefert(beispielAntwort([beispielProduktion({ termine: termine(3) })])),
    });
    expect(b.ergebnis).toBe('verworfen');
    expect(b.meldung).toContain('letzter guter Stand bleibt aktiv');
    const n = await db.owner.query('SELECT count(*)::int AS n FROM spielplan_termine');
    expect(n.rows[0].n).toBe(11);
  });

  it('Fehler der API: Protokoll, Daten bleiben', async () => {
    const b = await spielplanAktualisieren(db.jobsPool, URL, {
      holen: liefert('x', 502),
    });
    expect(b).toEqual({ ergebnis: 'fehler', meldung: 'API antwortet mit Fehler 502' });
    const n = await db.owner.query('SELECT count(*)::int AS n FROM spielplan_termine');
    expect(n.rows[0].n).toBe(11);
  });

  it('Protokoll alt wird gelöscht', async () => {
    await db.owner.query(
      "INSERT INTO api_abrufe (zeit, ergebnis, termine) VALUES (now() - interval '40 days', 'ok', 1)",
    );
    await spielplanAktualisieren(db.jobsPool, URL, {
      holen: liefert(beispielAntwort([beispielProduktion({ termine: termine(11) })])),
    });
    const alt = await db.owner.query(
      "SELECT count(*)::int AS n FROM api_abrufe WHERE zeit < now() - interval '30 days'",
    );
    expect(alt.rows[0].n).toBe(0);
  });
});

describe('Lesen in der Verwaltung', () => {
  it('Stand, Protokoll, Abdeckung, Vorschau', async () => {
    await withContext(db.appPool, IT, async (c) => {
      const s = await spielplanStand(c);
      expect(s).toMatchObject({ produktionen: 1, kommendeTermine: 11 });
      expect(s.letzterAbruf?.ergebnis).toBe('ok');
      expect(standWarnung(s)).toBeNull();
      expect(standWarnung(s, new Date(Date.now() + 31 * 60_000))).toContain('kein Abruf');

      const p = await abrufProtokoll(c);
      expect(p.map((a) => a.ergebnis)).toEqual(['ok', 'fehler', 'verworfen', 'ok', 'ok']);

      const a = await abdeckung(c);
      expect(a.find((x) => x.feld === 'Titel')).toMatchObject({ vorhanden: 1, von: 1 });
      expect(a.find((x) => x.feld === 'Termine: Spielstätte')).toMatchObject({
        vorhanden: 11,
        von: 11,
      });

      const liste = await produktionenListe(c);
      expect(liste.map((x) => x.titel)).toEqual(['Produktion X']);
      const v = await produktionVorschau(c, liste[0]!.id);
      expect(v?.termine).toHaveLength(10);
      expect(v?.leitung[0]).toEqual({ rolle: 'Musikalische Leitung', namen: ['[Name A]'] });
    });
  });

  it('Warnung bei fehlgeschlagenem letzten Abruf', async () => {
    await spielplanAktualisieren(db.jobsPool, URL, {
      holen: liefert('{x'),
    });
    await withContext(db.appPool, IT, async (c) => {
      expect(standWarnung(await spielplanStand(c))).toBe(
        'Letzter Abruf fehlgeschlagen: Antwort der API ist kein gültiges JSON. Es laufen die zuletzt bekannten Daten.',
      );
    });
  });

  it('„Jetzt abrufen“ meldet an den Worker und schreibt das Protokoll', async () => {
    const hoerer = await db.jobsPool.connect();
    const gemeldet = new Promise<string>((resolve) =>
      hoerer.on('notification', (n) => resolve(n.channel)),
    );
    await hoerer.query('LISTEN signage_spielplan');
    await withContext(db.appPool, IT, (c) =>
      abrufAnfordern(
        c,
        { id: '00000000-0000-4000-8000-000000000001', anzeigename: '[Name]' },
        null,
      ),
    );
    expect(await gemeldet).toBe('signage_spielplan');
    hoerer.release();
    const log = await db.owner.query(
      "SELECT modul FROM audit_log WHERE aktion = 'spielplan_abruf'",
    );
    expect(log.rows).toEqual([{ modul: 'verwaltung' }]);
  });

  it('Terminarten: zählt je Abruf; ausgeblendete übernimmt der Abruf nicht (0.73.0)', async () => {
    const von = { id: '00000000-0000-4000-8000-000000000001', anzeigename: '[Name]' };
    const mitArt = termine(11, 200).map((t, i) =>
      beispielTermin({
        ...t,
        performance_type: i < 3 ? 'Geschlossene Veranstaltung' : i < 5 ? 'Premiere' : '',
      }),
    );
    const abrufen = () =>
      spielplanAktualisieren(db.jobsPool, URL, {
        holen: liefert(beispielAntwort([beispielProduktion({ termine: mitArt })])),
      });
    expect((await abrufen()).ergebnis).toBe('ok');
    await withContext(db.appPool, IT, async (c) => {
      expect(await terminarten(c)).toEqual([
        { terminart: 'Geschlossene Veranstaltung', ausblenden: false, termine: 3 },
        { terminart: 'Premiere', ausblenden: false, termine: 2 },
      ]);
    });
    // Editors of an area see the list but cannot hide anything (RLS: only the IT).
    await withContext(db.appPool, { bereiche: [bereich], voll: false }, (c) =>
      terminartenSetzen(c, ['Premiere'], von, null),
    );
    const vorher = await db.owner.query(
      'SELECT count(*)::int AS n FROM terminarten WHERE ausblenden',
    );
    expect(vorher.rows[0].n).toBe(0);

    await withContext(db.appPool, IT, (c) =>
      terminartenSetzen(c, ['Geschlossene Veranstaltung'], von, null),
    );
    const log = await db.owner.query("SELECT details FROM audit_log WHERE aktion = 'terminarten'");
    expect(log.rows.map((r) => r.details)).toEqual([
      { ausgeblendet: ['Geschlossene Veranstaltung'] },
    ]);
    expect((await abrufen()).ergebnis).toBe('ok');
    const n = await db.owner.query(
      "SELECT count(*)::int AS n FROM spielplan_termine WHERE terminart = 'Geschlossene Veranstaltung'",
    );
    expect(n.rows[0].n).toBe(0);
    const alle = await db.owner.query('SELECT count(*)::int AS n FROM spielplan_termine');
    expect(alle.rows[0].n).toBe(8);
    await withContext(db.appPool, IT, async (c) => {
      // still listed with its count, so it can be shown again
      expect((await terminarten(c))[0]).toEqual({
        terminart: 'Geschlossene Veranstaltung',
        ausblenden: true,
        termine: 3,
      });
      await terminartenSetzen(c, [], von, null);
    });
    expect((await abrufen()).ergebnis).toBe('ok');
    const wieder = await db.owner.query('SELECT count(*)::int AS n FROM spielplan_termine');
    expect(wieder.rows[0].n).toBe(11);
  });
});

describe('Adresse in der Verwaltung', () => {
  const von = { id: '00000000-0000-4000-8000-000000000001', anzeigename: '[Name]' };

  it('ohne Eintrag gilt die Konfiguration', async () => {
    expect(await spielplanEintrag(db.jobsPool)).toBeUndefined();
    expect(wirksameAdresse(undefined, 'https://api.example.com/a')).toBe(
      'https://api.example.com/a',
    );
  });

  it('speichert, protokolliert und stößt einen Abruf an; der Worker liest sie', async () => {
    const hoerer = await db.jobsPool.connect();
    const gemeldet = new Promise<string>((resolve) =>
      hoerer.on('notification', (n) => resolve(n.channel)),
    );
    await hoerer.query('LISTEN signage_spielplan');
    await withContext(db.appPool, IT, (c) =>
      spielplanAdresseSetzen(c, ' https://api.example.com/neu ', von, null),
    );
    expect(await gemeldet).toBe('signage_spielplan');
    hoerer.release();
    const eintrag = await spielplanEintrag(db.jobsPool);
    expect(eintrag).toBe('https://api.example.com/neu');
    expect(wirksameAdresse(eintrag, 'https://api.example.com/a')).toBe(
      'https://api.example.com/neu',
    );
    const log = await db.owner.query(
      "SELECT details FROM audit_log WHERE aktion = 'spielplan_adresse' ORDER BY id",
    );
    expect(log.rows.at(-1).details).toEqual({
      vorher: null,
      nachher: 'https://api.example.com/neu',
    });
  });

  it('leer schaltet den Abruf ab, auch gegen die Konfiguration', async () => {
    await withContext(db.appPool, IT, (c) => spielplanAdresseSetzen(c, '  ', von, null));
    const eintrag = await spielplanEintrag(db.jobsPool);
    expect(eintrag).toBeNull();
    expect(wirksameAdresse(eintrag, 'https://api.example.com/a')).toBeNull();
    const log = await db.owner.query(
      "SELECT details FROM audit_log WHERE aktion = 'spielplan_adresse' ORDER BY id",
    );
    expect(log.rows.at(-1).details).toEqual({
      vorher: 'https://api.example.com/neu',
      nachher: null,
    });
  });

  it('verbotene Adresse wird nicht gespeichert', async () => {
    await expect(
      withContext(db.appPool, IT, (c) =>
        spielplanAdresseSetzen(c, 'http://169.254.169.254/latest/meta-data', von, null),
      ),
    ).rejects.toThrow(EinstellungFehler);
    expect(await spielplanEintrag(db.jobsPool)).toBeNull();
  });
});

describe('Reihe und Störer (Spec 7.4)', () => {
  it('werden gespeichert, als Änderung gezählt und je Produktion vom nächsten Termin genommen', async () => {
    const holen = (t: ReturnType<typeof termine>) =>
      spielplanAktualisieren(db.jobsPool, URL, {
        holen: liefert(beispielAntwort([beispielProduktion({ termine: t })])),
      });
    await holen(termine(12, 300));
    const mit = termine(12, 300);
    // first performance: only a note; second: series and promotional line
    mit[0] = beispielTermin({ ...mit[0], auff_nr: '300', short_notice: 'Hinweis A' });
    mit[1] = beispielTermin({
      ...mit[1],
      auff_nr: '301',
      tagline: 'Werbezeile A',
      festivals: [{ festival_id: 1, title: 'Reihe A', description: '' }],
    });
    expect(await holen(mit)).toMatchObject({ ergebnis: 'ok', geaendert: 2 });
    const t = await db.owner.query(
      "SELECT auff_nr, reihe, werbezeile FROM spielplan_termine WHERE auff_nr IN ('300', '301') ORDER BY auff_nr",
    );
    expect(t.rows).toEqual([
      { auff_nr: '300', reihe: null, werbezeile: null },
      { auff_nr: '301', reihe: 'Reihe A', werbezeile: 'Werbezeile A' },
    ]);
    const p = (await spielplanLaden(db.jobsPool)).produktionen[0]!;
    // the promotional line goes before an earlier note
    expect([p.reihe, p.stoerer]).toEqual(['Reihe A', 'Werbezeile A']);

    // without a promotional line the note becomes the „Störer“
    mit[1] = beispielTermin({ ...mit[1], tagline: '' });
    await holen(mit);
    expect((await spielplanLaden(db.jobsPool)).produktionen[0]!.stoerer).toBe('Hinweis A');
  });
});

describe('Preis und Einführung (Monatsspielplan)', () => {
  it('werden gespeichert, als Änderung gezählt und beim zweiten gleichen Abruf nicht', async () => {
    const holen = (t: ReturnType<typeof termine>) =>
      spielplanAktualisieren(db.jobsPool, URL, {
        holen: liefert(beispielAntwort([beispielProduktion({ termine: t })])),
      });
    await holen(termine(12, 400));
    const mit = termine(12, 400);
    mit[0] = beispielTermin({
      ...mit[0],
      auff_nr: '400',
      price: { min_price: '7.00', max_price: '122.00' },
      introductions: [{ start: '2099-01-01 18:15:00', description: 'Einführung im Foyer' }],
    });
    mit[1] = beispielTermin({
      ...mit[1],
      auff_nr: '401',
      price: { min_price: '0.00', max_price: '' },
    });
    expect(await holen(mit)).toMatchObject({ ergebnis: 'ok', geaendert: 2 });
    expect(await holen(mit)).toMatchObject({ ergebnis: 'ok', geaendert: 0 });
    const t = await db.owner.query(
      `SELECT auff_nr, preis_min::text, preis_max::text, einfuehrung_art,
              to_char(einfuehrung AT TIME ZONE 'Europe/Berlin', 'HH24:MI') AS einfuehrung
         FROM spielplan_termine WHERE auff_nr IN ('400', '401') ORDER BY auff_nr`,
    );
    expect(t.rows).toEqual([
      {
        auff_nr: '400',
        preis_min: '7.00',
        preis_max: '122.00',
        einfuehrung_art: 'Einführung',
        einfuehrung: '18:15',
      },
      {
        auff_nr: '401',
        preis_min: null,
        preis_max: null,
        einfuehrung_art: null,
        einfuehrung: null,
      },
    ]);
  });
});

describe('Rechte', () => {
  it('die App darf die Spielplan-Daten nur lesen', async () => {
    await expect(db.appPool.query('DELETE FROM spielplan_termine')).rejects.toThrow();
    await expect(
      db.appPool.query("UPDATE spielplan_produktionen SET titel = 'x'"),
    ).rejects.toThrow();
    await expect(
      db.appPool.query("INSERT INTO api_abrufe (ergebnis) VALUES ('ok')"),
    ).rejects.toThrow();
  });
  it('das Gateway sieht nichts davon', async () => {
    await expect(db.gatewayPool.query('SELECT 1 FROM spielplan_termine')).rejects.toThrow();
    await expect(db.gatewayPool.query('SELECT spielplan_abruf_anfordern()')).rejects.toThrow();
  });
});
