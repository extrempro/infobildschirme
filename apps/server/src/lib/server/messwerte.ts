// Readings for the monitoring in Prometheus text format (spec 3.1, 6.1, 12.2): backup, device
// certificates, screens, Spielplan-API and, the diagnosis of every screen (for
// alarms in the monitoring, e.g. Zabbix). Only with the token METRICS_TOKEN.
import { timingSafeEqual } from 'node:crypto';
import type { PoolClient } from 'pg';
import { type FlotteZeile, listFlotte } from './flotte.ts';
import { geraeteMitHinweis } from './geraet.ts';

export function tokenPasst(kopf: string | null, token: string | undefined): boolean {
  if (!token || !kopf?.startsWith('Bearer ')) return false;
  const a = Buffer.from(kopf.slice(7));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

interface Wert {
  name: string;
  hilfe: string;
  werte: { labels?: Record<string, string>; wert: number }[];
}

export function textformat(werte: Wert[]): string {
  return (
    werte
      .flatMap((w) => [
        `# HELP ${w.name} ${w.hilfe}`,
        `# TYPE ${w.name} gauge`,
        ...w.werte.map((x) => {
          const l = x.labels
            ? `{${Object.entries(x.labels)
                .map(([k, v]) => `${k}="${v.replace(/["\\\n]/g, '')}"`)
                .join(',')}}`
            : '';
          return `${w.name}${l} ${Number.isFinite(x.wert) ? x.wert : 0}`;
        }),
      ])
      .join('\n') + '\n'
  );
}

const b01 = (v: boolean) => (v ? 1 : 0);

/**
 * Readings per screen, labelled with the short code and name. A value the
 * player does not report (older agent, no source) is left out, never sent as 0.
 */
export function bildschirmWerte(zeilen: readonly FlotteZeile[], now = Date.now()): Wert[] {
  const def: [string, string, (z: FlotteZeile) => number | boolean | null | undefined][] = [
    [
      'online',
      'Meldet sich (1) oder nicht (0) – Heartbeat in den letzten 5 Minuten',
      (z) => z.status === 'online' || z.status === 'warnung',
    ],
    [
      'letzte_meldung_sekunden',
      'Sekunden seit der letzten Meldung',
      (z) => (z.letzteMeldung ? Math.round((now - z.letzteMeldung.getTime()) / 1000) : null),
    ],
    ['hinweise', 'Zahl der aktiven Hinweise (wie in der Flotte)', (z) => z.hinweise.length],
    [
      'verfuegbarkeit_7t_prozent',
      'Erreichbar in den letzten 7 Tagen (%)',
      (z) => (z.verfuegbarkeit7 === null ? null : Math.round(z.verfuegbarkeit7 * 1000) / 10),
    ],
    ['display_aus_it', 'Display von der IT ausgeschaltet (1) oder nicht (0)', (z) => z.display.aus],
    ['temperatur_celsius', 'Temperatur', (z) => z.temperatur],
    ['speicher_belegt_prozent', 'Belegter Speicher (%)', (z) => z.speicher],
    ['speicher_frei_gb', 'Freier Speicher (GB)', (z) => z.speicherFreiGb],
    ['ram_prozent', 'Belegter Arbeitsspeicher (%)', (z) => z.ram],
    ['cpu_prozent', 'CPU-Last (%)', (z) => z.cpu],
    [
      'drosselungen',
      'Drosselungen der CPU durch Hitze seit dem Start',
      (z) => z.hardware?.drosselungen,
    ],
    ['ssd_gesund', 'SSD laut SMART in Ordnung (1) oder nicht (0)', (z) => z.hardware?.ssd?.gesund],
    [
      'ssd_verschleiss_prozent',
      'Verschleiß der SSD (%)',
      (z) => z.hardware?.ssd?.verschleissProzent,
    ],
    ['ssd_medienfehler', 'Medienfehler der SSD', (z) => z.hardware?.ssd?.medienfehler],
    ['io_fehler', 'Lese-/Schreibfehler der Datenträger', (z) => z.hardware?.ioFehler],
    ['dateisystem_fehler', 'Fehler der Dateisysteme', (z) => z.hardware?.dateisystemFehler],
    [
      'system_schreibgeschuetzt',
      'System schreibgeschützt (1) oder nicht (0)',
      (z) => z.hardware?.wurzelSchreibgeschuetzt,
    ],
    ['latenz_ms', 'Latenz zum Gateway (ms)', (z) => z.latenzMs],
    [
      'paketverlust_prozent',
      'Unbeantwortete Pings der letzten 10 Minuten (%)',
      (z) => z.verlustProzent,
    ],
    ['abbrueche_24h', 'Verbindungsabbrüche in 24 Stunden', (z) => z.netzStand?.abbrueche24h],
    ['abbrueche_2h', 'Verbindungsabbrüche in 2 Stunden', (z) => z.netzStand?.abbrueche2h],
    [
      'dns_ok',
      'Namensauflösung des Servers in Ordnung (1) oder nicht (0)',
      (z) => z.netzStand?.dnsOk,
    ],
    ['uhr_abweichung_sekunden', 'Abweichung der Uhr (s, + vorgehend)', (z) => z.uhrAbweichungS],
    [
      'hdmi_signal',
      'Bildschirm-Signal (HDMI) verbunden (1) oder nicht (0)',
      (z) => z.hdmi?.verbunden,
    ],
    [
      'bild_gestoert',
      'Bildprüfung: schwarz, hängt oder kein Bildschirmfoto (1), in Ordnung (0)',
      (z) => (z.gesundheit?.bild ? z.gesundheit.bild.zustand !== 'ok' : null),
    ],
    [
      'ui_neustarts',
      'Neustarts der Oberfläche durch Watchdog oder Bildprüfung seit dem Start',
      (z) => z.gesundheit?.uiNeustarts,
    ],
    [
      'pruefsummenfehler',
      'Verworfene Dateien (Prüfsumme) seit dem Start',
      (z) => z.syncStand?.pruefsummenfehler,
    ],
    [
      'neuer_stand_wartet_sekunden',
      'Seit wann ein neuer Inhaltsstand nicht übernommen ist (s, 0 = aktuell)',
      (z) =>
        z.neuerStandSeit
          ? Math.round((now - z.neuerStandSeit.getTime()) / 1000)
          : z.sync === 'aktuell'
            ? 0
            : null,
    ],
  ];
  return def.map(([name, hilfe, f]) => ({
    name: `infobildschirme_bildschirm_${name}`,
    hilfe,
    werte: zeilen.flatMap((z) => {
      const v = f(z);
      if (v === null || v === undefined) return [];
      return [
        {
          labels: { bildschirm: z.kuerzel, name: z.name, gruppe: z.gruppe ?? '' },
          wert: typeof v === 'boolean' ? b01(v) : v,
        },
      ];
    }),
  }));
}

/** Collects the readings (needs full access). */
export async function messwerte(c: PoolClient): Promise<string> {
  const s = await c.query<{
    letzter_ok: Date | null;
    letzter_status: string | null;
    ausser_haus: boolean | null;
  }>(
    `SELECT (SELECT max(beendet_am) FROM sicherungen WHERE status = 'ok') AS letzter_ok,
            (SELECT status FROM sicherungen WHERE status IN ('ok', 'fehler')
              ORDER BY nummer DESC LIMIT 1) AS letzter_status,
            (SELECT ausser_haus FROM sicherungen WHERE status = 'ok'
              ORDER BY nummer DESC LIMIT 1) AS ausser_haus`,
  );
  const b = await c.query<{ zustand: string; n: number }>(
    `SELECT CASE WHEN letzter_heartbeat IS NULL THEN 'nie'
                 WHEN letzter_heartbeat > now() - interval '5 minutes' THEN 'online'
                 ELSE 'offline' END AS zustand, count(*)::int AS n
       FROM bildschirme WHERE ausgemustert_am IS NULL GROUP BY 1`,
  );
  const api = await c.query<{ zeit: Date | null }>(
    "SELECT max(zeit) AS zeit FROM api_abrufe WHERE ergebnis = 'ok'",
  );
  const geraete = await geraeteMitHinweis(c);
  const flotte = await listFlotte(c);
  const sek = (d: Date | null | undefined) => (d ? Math.floor(d.getTime() / 1000) : 0);
  const z = s.rows[0];
  return textformat([
    {
      name: 'infobildschirme_sicherung_letzter_erfolg_zeitstempel',
      hilfe: 'Ende der letzten erfolgreichen Sicherung (Unix-Sekunden, 0 = keine)',
      werte: [{ wert: sek(z?.letzter_ok) }],
    },
    {
      name: 'infobildschirme_sicherung_fehlgeschlagen',
      hilfe: 'Der letzte Sicherungslauf ist fehlgeschlagen (1) oder nicht (0)',
      werte: [{ wert: z?.letzter_status === 'fehler' ? 1 : 0 }],
    },
    {
      name: 'infobildschirme_sicherung_ausser_haus',
      hilfe: 'Die letzte erfolgreiche Sicherung liegt auch außer Haus (1) oder nicht (0)',
      werte: [{ wert: z?.ausser_haus ? 1 : 0 }],
    },
    {
      name: 'infobildschirme_bildschirme',
      hilfe: 'Bildschirme nach Verbindung (online: Heartbeat in den letzten 5 Minuten)',
      werte: ['online', 'offline', 'nie'].map((zustand) => ({
        labels: { zustand },
        wert: b.rows.find((r) => r.zustand === zustand)?.n ?? 0,
      })),
    },
    {
      name: 'infobildschirme_geraete_aufmerksamkeit',
      hilfe: 'Bildschirme mit nötiger Kopplung oder (bald) abgelaufenem Gerätezertifikat',
      werte: ['kopplung', 'abgelaufen', 'knapp'].map((grund) => ({
        labels: { grund },
        wert: geraete.filter((g) => g.grund === grund).length,
      })),
    },
    {
      name: 'infobildschirme_spielplan_letzter_abruf_zeitstempel',
      hilfe: 'Letzter erfolgreicher Abruf der Spielplan-API (Unix-Sekunden, 0 = keiner)',
      werte: [{ wert: sek(api.rows[0]?.zeit) }],
    },
    ...bildschirmWerte(flotte),
  ]);
}
