// Zabbix slide (spec 8.3): what the overview shows from the live figures of its source.
import {
  LIVE_ALT_MS,
  ZABBIX_SCHWEREGRADE,
  type Live,
  type ZabbixFolie,
  type ZabbixProblem,
} from '@infobildschirme/manifest';

/** Problems in the list: as many as fit the orientation; the rest as „+N weitere“. */
export const ZEILEN = { quer: 4, hoch: 6 } as const;

export interface Kachel {
  grad: number;
  name: string;
  n: number;
}

export interface ZabbixDaten {
  titel: string;
  /** Severities from the highest down; null = no figures yet. */
  kacheln: Kachel[] | null;
  hosts: number | null;
  probleme: (ZabbixProblem & { dauer: string; grad: string })[];
  weitere: number;
  /** Time of the figures (HH:MM, Berlin) or null. */
  stand: string | null;
  /** Note when the figures are old or missing; null = all fine. */
  hinweis: string | null;
}

const uhrzeit = (d: Date, zone: string) =>
  new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: zone }).format(
    d,
  );

/** „seit 5 Min.“, „seit 3 Std. 10 Min.“, „seit 2 Tagen“. */
export function dauerText(seit: string, jetzt: number): string {
  const min = Math.max(0, Math.floor((jetzt - Date.parse(seit)) / 60_000));
  if (min < 1) return 'gerade eben';
  if (min < 60) return `seit ${min} Min.`;
  const std = Math.floor(min / 60);
  if (std < 24) return min % 60 ? `seit ${std} Std. ${min % 60} Min.` : `seit ${std} Std.`;
  const tage = Math.floor(std / 24);
  return tage === 1 ? 'seit 1 Tag' : `seit ${tage} Tagen`;
}

/**
 * Data of the overview. `jetzt` is the real clock (not the time travel of the preview): the age
 * of the figures counts against it.
 */
export function zabbixDaten(
  folie: ZabbixFolie,
  live: Live | null,
  hoch: boolean,
  zone: string,
  jetzt: number,
): ZabbixDaten {
  const q = live?.quellen[folie.quelle];
  const titel = folie.titel ?? q?.name ?? 'Zabbix';
  const s = q?.stand ?? null;
  const stand = q?.stand_am ? new Date(q.stand_am) : null;
  let hinweis: string | null = null;
  if (!s || !stand) {
    hinweis = 'Noch keine Zahlen von Zabbix.';
  } else if (jetzt - stand.getTime() > LIVE_ALT_MS) {
    hinweis = `Zahlen von ${uhrzeit(stand, zone)} Uhr – Zabbix ist gerade nicht erreichbar.`;
  }
  if (!s) {
    return { titel, kacheln: null, hosts: null, probleme: [], weitere: 0, stand: null, hinweis };
  }
  const kacheln = s.probleme
    .map((n, grad) => ({ grad, name: ZABBIX_SCHWEREGRADE[grad]!, n }))
    .reverse();
  const max = hoch ? ZEILEN.hoch : ZEILEN.quer;
  const top = s.top ?? [];
  const probleme = top.slice(0, max).map((p) => ({
    ...p,
    dauer: dauerText(p.seit, jetzt),
    grad: ZABBIX_SCHWEREGRADE[p.schweregrad]!,
  }));
  const gesamt = s.probleme.reduce((a, b) => a + b, 0);
  return {
    titel,
    kacheln,
    hosts: s.hosts,
    probleme,
    weitere: Math.max(0, gesamt - probleme.length),
    stand: stand ? uhrzeit(stand, zone) : null,
    hinweis,
  };
}
