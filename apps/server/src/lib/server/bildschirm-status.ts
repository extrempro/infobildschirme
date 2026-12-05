// Status of a screen from heartbeat and readings (spec 6.2).

export type Status = 'online' | 'warnung' | 'offline' | 'nie_verbunden' | 'gesperrt';

export const ONLINE_MS = 2 * 60_000;
export const OFFLINE_MS = 5 * 60_000;
export const TEMPERATUR_GRENZE_C = 70;
export const SPEICHER_GRENZE_PROZENT = 90;
export const SIGNAL_GRENZE_DBM = -80;

export interface StatusErgebnis {
  status: Status;
  /** Reasons for „Warnung“ as text (status never only by colour). */
  gruende: string[];
}

export const STATUS_TEXT: Record<Status, string> = {
  online: 'Online',
  warnung: 'Warnung',
  offline: 'Offline',
  nie_verbunden: 'Noch nie verbunden',
  gesperrt: 'Gesperrt',
};

export function bildschirmStatus(
  input: {
    letzterHeartbeat: Date | null;
    messwerte: Record<string, unknown> | null;
    gesperrt?: boolean;
  },
  now = Date.now(),
): StatusErgebnis {
  if (input.gesperrt) return { status: 'gesperrt', gruende: [] };
  if (!input.letzterHeartbeat) return { status: 'nie_verbunden', gruende: [] };
  const alter = now - input.letzterHeartbeat.getTime();
  if (alter > OFFLINE_MS) return { status: 'offline', gruende: [] };
  const gruende: string[] = [];
  if (alter > ONLINE_MS) gruende.push('Letzte Meldung vor mehr als 2 Minuten');
  const m = input.messwerte ?? {};
  if (typeof m.temperatur_c === 'number' && m.temperatur_c > TEMPERATUR_GRENZE_C) {
    gruende.push(`Temperatur ${Math.round(m.temperatur_c)} °C`);
  }
  if (
    typeof m.speicher_belegt_prozent === 'number' &&
    m.speicher_belegt_prozent > SPEICHER_GRENZE_PROZENT
  ) {
    gruende.push(`Speicher zu ${Math.round(m.speicher_belegt_prozent)} % belegt`);
  }
  if (typeof m.signal_dbm === 'number' && m.signal_dbm < SIGNAL_GRENZE_DBM) {
    gruende.push(`Signal schwach (${m.signal_dbm} dBm)`);
  }
  return { status: gruende.length ? 'warnung' : 'online', gruende };
}
