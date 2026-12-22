// Size of the live data for a player (0.133.5). Agents up to 0.133.4 drop answers over 256 KiB
// silently and keep showing old figures („Zabbix ist gerade nicht erreichbar“); from 0.133.5 they
// take 2 MiB. The gateway warns in its log before a player runs into the limit – at most once per
// player and hour, the live data are fetched every minute.

/** Limit of agents up to 0.133.4. */
export const LIVE_GRENZE_ALT = 256 * 1024;
/** Limit of agents from 0.133.5 (agent/internal/live MaxBytes). */
export const LIVE_GRENZE = 2 * 1024 * 1024;
/** Warn from here: three quarters of the old limit. */
export const LIVE_WARNUNG_AB = (LIVE_GRENZE_ALT * 3) / 4;
const ABSTAND_MS = 60 * 60_000;

/** Warning text, or null when the size is fine or the player was warned within the last hour. */
export function liveGroesseWarnung(
  playerId: string,
  bytes: number,
  jetzt: number,
  gemeldet: Map<string, number>,
): string | null {
  if (bytes < LIVE_WARNUNG_AB) return null;
  const zuletzt = gemeldet.get(playerId);
  if (zuletzt !== undefined && jetzt - zuletzt < ABSTAND_MS) return null;
  gemeldet.set(playerId, jetzt);
  const kib = Math.round(bytes / 1024);
  const grenze =
    bytes > LIVE_GRENZE
      ? 'über der Grenze aller Agents (2.048 KiB) – der Player bekommt keine neuen Zahlen'
      : bytes > LIVE_GRENZE_ALT
        ? 'über der Grenze von Agents bis 0.133.4 (256 KiB) – diese bekommen keine neuen Zahlen'
        : 'nahe der Grenze von Agents bis 0.133.4 (256 KiB)';
  return `Live-Daten für Player ${playerId}: ${kib} KiB, ${grenze}. Weniger Datenquellen oder Ansichten je Bildschirm, oder Player aktualisieren.`;
}
