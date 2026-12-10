// Readings for the monitoring in Prometheus text format (spec 3.1, 6.1, 12.2): backup, device
// certificates, screens, Spielplan-API. Only with the token METRICS_TOKEN.
import { timingSafeEqual } from 'node:crypto';
import type { PoolClient } from 'pg';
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
  ]);
}
