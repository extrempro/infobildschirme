// pg-boss in the worker (spec 15.3). The owner installs the pg-boss schema and the queues
// during migration; at runtime the worker works with the jobs role (no DDL).
// The server never talks to pg-boss: database triggers notify the worker (LISTEN) about new
// media and changed contents, and the worker turns that into jobs.
import { PgBoss } from 'pg-boss';
import { hinweiseAufraeumen } from '../hinweise.ts';
import pg from 'pg';
import {
  anmeldungAufraeumen,
  benutzerAufraeumen,
  fokusAufraeumen,
  dateienAufraeumen,
  kopplungenAufraeumen,
  liegengebliebeneMedien,
  logoPruefen,
  manifesteAktualisieren,
  mediumArt,
  mediumUmrechnen,
  diagnoseBereinigen,
  messwerteBereinigen,
  protokollBereinigen,
  type Log,
} from './auftraege.ts';
import type { Signierer } from '../manifest/signatur.ts';
import { sicherungPruefen, type SicherungsKonfig } from '../sicherung/lauf.ts';
import { spielplanEintrag, wirksameAdresse } from '../spielplan/einstellung.ts';
import { spielplanAktualisieren } from '../spielplan/speichern.ts';
import { bilderAktualisieren } from '../spielplan/bilder.ts';
import { kampagnenBeenden } from '../kampagnen.ts';
import { offenePruefungen, updatePruefen } from '../update/pruefen.ts';
import { bauAufraeumen, bauEinstellungen } from '../bau.ts';
import { abrufeBereinigen, datenquellenAbrufen } from '../datenquellen.ts';

export const BOSS_SCHEMA = 'pgboss';

/** Queues with their limits; names as in spec 15.3. */
export const QUEUES = {
  'bilder.umrechnen': { expireInSeconds: 15 * 60, retryLimit: 2, retryDelay: 30 },
  'video.umrechnen': { expireInSeconds: 4 * 60 * 60, retryLimit: 1, retryDelay: 60 },
  'manifest.bauen': { expireInSeconds: 5 * 60, retryLimit: 3, retryDelay: 10 },
  'protokoll.bereinigen': { expireInSeconds: 5 * 60, retryLimit: 2, retryDelay: 60 },
  // Readings for the diagnosis curves: 14 days (spec 12.1, technical data)
  'messwerte.bereinigen': { expireInSeconds: 5 * 60, retryLimit: 2, retryDelay: 60 },
  // Screenshots after 30 days, player logs after 14 days (spec 16)
  'diagnose.bereinigen': { expireInSeconds: 5 * 60, retryLimit: 2, retryDelay: 600 },
  'kopplungen.aufraeumen': { expireInSeconds: 5 * 60, retryLimit: 2, retryDelay: 60 },
  'anmeldung.aufraeumen': { expireInSeconds: 5 * 60, retryLimit: 2, retryDelay: 60 },
  'dateien.aufraeumen': { expireInSeconds: 30 * 60, retryLimit: 2, retryDelay: 300 },
  'zertifikate.pruefen': { expireInSeconds: 5 * 60, retryLimit: 2, retryDelay: 600 },
  // No retries: the next regular fetch comes in 5 minutes anyway.
  'api.abruf': { expireInSeconds: 4 * 60, retryLimit: 0, retryDelay: 0 },
  // Images of the API after each fetch; failed ones are retried by the next runs.
  'spielplan.bilder': { expireInSeconds: 15 * 60, retryLimit: 0, retryDelay: 0 },
  // Image update from the admin UI: unpack, check (unpacked system), sign (spec 6.6)
  'update.pruefen': { expireInSeconds: 60 * 60, retryLimit: 0, retryDelay: 0 },
  // Backup (spec 12.2): checked every minute; a run may take hours, no retries (one try a day).
  'sicherung.pruefen': { expireInSeconds: 6 * 60 * 60, retryLimit: 0, retryDelay: 0 },
  // Campaigns end after their last day (spec 7.5, hourly)
  'kampagnen.beenden': { expireInSeconds: 5 * 60, retryLimit: 2, retryDelay: 300 },
  // Single focus slides of productions without dates, after FOKUS_FRIST_TAGE (0.56.0)
  'fokus.aufraeumen': { expireInSeconds: 5 * 60, retryLimit: 2, retryDelay: 600 },
  // Build from the admin UI (0.84.0): sticks after 24 hours, stuck jobs after 3 hours
  'bau.aufraeumen': { expireInSeconds: 5 * 60, retryLimit: 2, retryDelay: 300 },
  // Company accounts without a role after the set number of days (Verwaltung › Benutzer)
  'benutzer.aufraeumen': { expireInSeconds: 5 * 60, retryLimit: 2, retryDelay: 600 },
  // Notes ended more than 30 days ago (spec 7.4, 0.98.0)
  'hinweise.aufraeumen': { expireInSeconds: 5 * 60, retryLimit: 2, retryDelay: 600 },
  // Further data sources (Zabbix, 0.112.0): every minute, no retries (the next minute comes).
  'datenquellen.abruf': { expireInSeconds: 55, retryLimit: 0, retryDelay: 0 },
} as const;
export type QueueName = keyof typeof QUEUES;

const ZEITPLAENE: [QueueName, string][] = [
  ['protokoll.bereinigen', '7 * * * *'],
  ['messwerte.bereinigen', '37 * * * *'],
  ['bau.aufraeumen', '23 * * * *'],
  ['diagnose.bereinigen', '47 3 * * *'],
  ['kopplungen.aufraeumen', '17 * * * *'],
  ['anmeldung.aufraeumen', '27 * * * *'],
  ['dateien.aufraeumen', '40 3 * * *'],
  ['zertifikate.pruefen', '50 3 * * *'],
  // After midnight: exceptions and performances move into the window of the manifests.
  ['manifest.bauen', '5 0 * * *'],
  ['sicherung.pruefen', '* * * * *'],
  ['kampagnen.beenden', '2 * * * *'],
  ['fokus.aufraeumen', '20 4 * * *'],
  ['benutzer.aufraeumen', '35 4 * * *'],
  ['hinweise.aufraeumen', '45 4 * * *'],
];

/** Seconds in which changes are collected before manifests are built. */
export const MANIFEST_BUENDEL_S = 3;

/**
 * Installs or updates the pg-boss schema and the queues as owner, then grants the jobs role
 * what it needs at runtime. Runs after the migrations.
 */
export async function bossEinrichten(ownerUrl: string): Promise<void> {
  const boss = new PgBoss({
    connectionString: ownerUrl,
    schema: BOSS_SCHEMA,
    supervise: false,
    schedule: false,
    migrate: true,
    max: 2,
  });
  boss.on('error', () => undefined);
  await boss.start();
  try {
    for (const [name, options] of Object.entries(QUEUES)) {
      if (await boss.getQueue(name)) await boss.updateQueue(name, options);
      else await boss.createQueue(name, options);
    }
  } finally {
    await boss.stop({ graceful: false, close: true });
  }
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    await client.query(`
      GRANT USAGE ON SCHEMA ${BOSS_SCHEMA} TO signage_jobs;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${BOSS_SCHEMA} TO signage_jobs;
      GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA ${BOSS_SCHEMA} TO signage_jobs;
      GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA ${BOSS_SCHEMA} TO signage_jobs;
    `);
  } finally {
    await client.end();
  }
}

export interface DienstOptionen {
  jobsUrl: string;
  medienRoot: string | null;
  signierer: Signierer | null;
  /**
   * Checks and renews the server certificates (spec 3.2); returns a new signer when the
   * manifest certificate changed. Runs at start and daily.
   */
  zertifikatePruefen?: (pool: pg.Pool) => Promise<Signierer | null | undefined>;
  /**
   * Address of the Spielplan-API from the configuration (SPIELPLAN_URL); an entry in the
   * admin UI takes precedence (spec 8.1). Without either there is no fetch.
   */
  spielplanUrl?: string | null;
  /** Only for tests on one machine: allow loopback addresses for the API. */
  spielplanLoopback?: boolean;
  /**
   * Directory with only the tokens of data sources (DATENQUELLEN_SECRETS, default
   * /run/datenquellen) – never /run/secrets, which holds the worker's own credentials.
   */
  geheimnisse?: string;
  /** Backup (spec 12.2) with the owner connection; missing = no backup configured. */
  sicherung?: { pool: pg.Pool; konfig: SicherungsKonfig } | null;
  log?: Log;
}

export interface Dienst {
  boss: PgBoss;
  pool: pg.Pool;
  stop(): Promise<void>;
}

function meldung(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export async function dienstStarten(o: DienstOptionen): Promise<Dienst> {
  const log = o.log ?? ((m: string) => console.log(m));
  const pool = new pg.Pool({
    connectionString: o.jobsUrl,
    max: 4,
    application_name: 'infobildschirme-worker',
  });
  pool.on('error', (err) => log(`Datenbankverbindung im Leerlauf fehlerhaft: ${err.message}`));

  const boss = new PgBoss({
    connectionString: o.jobsUrl,
    schema: BOSS_SCHEMA,
    migrate: false,
    max: 4,
    application_name: 'infobildschirme-boss',
  });
  boss.on('error', (err) => log(`pg-boss: ${meldung(err)}`));
  await boss.start();

  const root = o.medienRoot;
  const umrechnen = async (jobs: { data: { medium_id: string } }[]) => {
    if (!root) throw new Error('MEDIEN_PFAD fehlt');
    for (const job of jobs) await mediumUmrechnen(pool, root, job.data.medium_id, log);
  };
  await boss.work('bilder.umrechnen', { localConcurrency: 2 }, umrechnen);
  await boss.work('video.umrechnen', { localConcurrency: 1 }, umrechnen);
  let signierer = o.signierer;
  await boss.work('manifest.bauen', { localConcurrency: 1 }, async () => {
    // A logo waiting for conversion first; its result queues the next build.
    if (root) await logoPruefen(pool, root, log);
    await manifesteAktualisieren(pool, signierer, log);
  });
  await boss.work('diagnose.bereinigen', async () => {
    await diagnoseBereinigen(pool);
  });
  await boss.work('bau.aufraeumen', async () => {
    const n = await bauAufraeumen(pool, bauEinstellungen().ausgabe);
    if (n > 0) log(`Bau: ${n} Installations-Stick(s) nach 24 Stunden gelöscht`);
  });
  await boss.work('messwerte.bereinigen', async () => {
    await messwerteBereinigen(pool);
  });
  await boss.work('protokoll.bereinigen', async () => {
    await protokollBereinigen(pool);
  });
  await boss.work('kopplungen.aufraeumen', async () => {
    await kopplungenAufraeumen(pool);
  });
  await boss.work('anmeldung.aufraeumen', async () => {
    await anmeldungAufraeumen(pool);
  });
  await boss.work('sicherung.pruefen', { localConcurrency: 1 }, async () => {
    if (o.sicherung) await sicherungPruefen(o.sicherung.pool, o.sicherung.konfig, new Date(), log);
  });
  await boss.work('kampagnen.beenden', async () => {
    const n = await kampagnenBeenden(pool);
    if (n > 0) log(`Kampagnen beendet: ${n}`);
  });
  await boss.work('fokus.aufraeumen', async () => {
    const n = await fokusAufraeumen(pool);
    if (n > 0) log(`Fokus-Folien ohne Termine entfernt: ${n}`);
  });
  await boss.work('benutzer.aufraeumen', async () => {
    const n = await benutzerAufraeumen(pool);
    if (n > 0) log(`Benutzer ohne Rolle aufgeräumt: ${n}`);
  });
  await boss.work('hinweise.aufraeumen', async () => {
    const n = await hinweiseAufraeumen(pool);
    if (n > 0) log(`Abgelaufene Hinweise entfernt: ${n}`);
  });
  await boss.work('dateien.aufraeumen', async () => {
    if (root) await dateienAufraeumen(pool, root);
  });
  for (const [name, cron] of ZEITPLAENE) {
    await boss.schedule(name, cron, null, { tz: 'Europe/Berlin' });
  }

  const manifesteEinreihen = () =>
    boss.sendDebounced('manifest.bauen', null, null, MANIFEST_BUENDEL_S, 'alle');

  // Spielplan-API every 5 minutes, at start and on request from the admin UI (spec 8.1).
  // The address is read before each fetch, so a change in the admin UI needs no restart.
  await boss.work('api.abruf', async () => {
    const url = wirksameAdresse(await spielplanEintrag(pool), o.spielplanUrl ?? null);
    if (!url) return;
    const b = await spielplanAktualisieren(pool, url, { loopback: o.spielplanLoopback });
    if (b.ergebnis !== 'ok') {
      log(`Spielplan-Abruf ${b.ergebnis}: ${b.meldung ?? ''}`);
      return;
    }
    // The snapshot for template slides lives in the manifests; images follow separately.
    await manifesteEinreihen();
    await boss.send('spielplan.bilder', null, { singletonKey: 'bilder' });
  });
  await boss.work('spielplan.bilder', async () => {
    if (!root) return;
    const r = await bilderAktualisieren(pool, root, { loopback: o.spielplanLoopback, log });
    if (r.fehler > 0) log(`Spielplan-Bilder: ${r.geladen} geladen, ${r.fehler} fehlgeschlagen`);
  });
  const abrufEinreihen = () => boss.send('api.abruf', null, { singletonKey: 'abruf' });

  // Further data sources (0.112.0): every minute and on „Jetzt abrufen“.
  await boss.work('datenquellen.abruf', async () => {
    const r = await datenquellenAbrufen(pool, {
      geheimnisse: o.geheimnisse ?? '/run/datenquellen',
      loopback: o.spielplanLoopback,
      log,
    });
    if (r.fehler > 0) log(`Datenquellen: ${r.ok} abgerufen, ${r.fehler} fehlgeschlagen`);
    await abrufeBereinigen(pool);
  });
  const datenquellenEinreihen = () =>
    boss.send('datenquellen.abruf', null, { singletonKey: 'datenquellen' });
  await boss.schedule('datenquellen.abruf', '* * * * *', null, { tz: 'Europe/Berlin' });
  await boss.schedule('api.abruf', '*/5 * * * *', null, { tz: 'Europe/Berlin' });
  await abrufEinreihen();

  await boss.work(
    'update.pruefen',
    { localConcurrency: 1 },
    async (jobs: { data: { id: string } }[]) => {
      if (!root) throw new Error('MEDIEN_PFAD fehlt');
      for (const job of jobs) await updatePruefen(pool, root, job.data.id, signierer, log);
    },
  );
  const updateEinreihen = (id: string) => boss.send('update.pruefen', { id }, { singletonKey: id });

  const mediumEinreihen = async (id: string, art?: string | null) => {
    const a = art ?? (await mediumArt(pool, id));
    if (!a) return;
    await boss.send(
      a === 'video' ? 'video.umrechnen' : 'bilder.umrechnen',
      { medium_id: id },
      {
        singletonKey: id,
      },
    );
  };

  const zertifikate = async () => {
    const neu = await o.zertifikatePruefen?.(pool);
    if (neu) {
      signierer = neu;
      await manifesteEinreihen();
    }
  };
  await boss.work('zertifikate.pruefen', zertifikate);
  // At start, before the first manifests: issue missing certificates right away.
  await zertifikate().catch((err: unknown) => log(`Zertifikate nicht geprüft: ${meldung(err)}`));

  // LISTEN on a dedicated connection; reconnects with a growing pause.
  let hoerer: pg.Client | null = null;
  let beendet = false;
  let geplant = false;
  let pause = 1000;
  const neuVerbinden = () => {
    if (beendet || geplant) return;
    geplant = true;
    setTimeout(() => {
      geplant = false;
      void hoeren();
    }, pause);
    pause = Math.min(pause * 2, 60_000);
  };
  const hoeren = async (): Promise<void> => {
    if (beendet) return;
    const client = new pg.Client({ connectionString: o.jobsUrl });
    client.on('notification', (n) => {
      const auftrag =
        n.channel === 'signage_medien' && n.payload
          ? mediumEinreihen(n.payload)
          : n.channel === 'signage_spielplan'
            ? abrufEinreihen()
            : n.channel === 'signage_datenquellen'
              ? datenquellenEinreihen()
              : n.channel === 'signage_updates' && n.payload
                ? updateEinreihen(n.payload)
                : manifesteEinreihen();
      auftrag.catch((err: unknown) => log(`Auftrag nicht angelegt: ${meldung(err)}`));
    });
    client.on('error', (err) => log(`LISTEN-Verbindung: ${err.message}`));
    client.on('end', () => {
      if (hoerer === client) hoerer = null;
      neuVerbinden();
    });
    try {
      await client.connect();
      await client.query(
        'LISTEN signage_medien; LISTEN signage_inhalte; LISTEN signage_spielplan; LISTEN signage_updates; LISTEN signage_datenquellen',
      );
      hoerer = client;
      pause = 1000;
      // Catch up on everything that happened while nobody was listening.
      for (const m of await liegengebliebeneMedien(pool)) await mediumEinreihen(m.id, m.art);
      for (const id of await offenePruefungen(pool)) await updateEinreihen(id);
      await manifesteEinreihen();
    } catch (err) {
      log(`LISTEN fehlgeschlagen: ${meldung(err)}`);
      await client.end().catch(() => undefined);
      neuVerbinden();
    }
  };
  await hoeren();

  return {
    boss,
    pool,
    async stop() {
      beendet = true;
      await (hoerer as pg.Client | null)?.end().catch(() => undefined);
      await boss.stop({ graceful: true, timeout: 20_000, close: true });
      await pool.end();
    },
  };
}
