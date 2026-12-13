// Flotte & Diagnose (spec 6.4): technical state of all players for the IT. Reads only what
// heartbeat, commands, updates and the log already hold; nothing here changes data.
import { prozentText } from '#lib/prozent.ts';
import { BILD_TEXT, START_GRUND } from '#lib/diagnose-text.ts';
import type { PoolClient } from 'pg';
import { bildschirmStatus, STATUS_TEXT, type Status } from './bildschirm-status.ts';
import { kuerzel } from './bildschirme.ts';
import type { VersionHinweis } from './manifest/bauen.ts';
import { agentVersion } from './update/seite.ts';
import { BEFEHL_TEXT as BEFEHLE_TEXT } from '../befehle.ts';

/** Hint when the device certificate expires this soon (renewal starts 30 days before). */
export const ZERTIFIKAT_WARNUNG_TAGE = 14;

export interface FlotteRoh {
  id: string;
  gruppe_id: string;
  bereich_id: string;
  aktiv: boolean;
  nummer: number;
  name: string;
  gruppe: string | null;
  standort: string;
  bereich: string;
  letzter_heartbeat: Date | null;
  messwerte: Record<string, unknown>;
  update_ring: number;
  version: string | null;
  zertifikat_gueltig_bis: Date | null;
  update_version: string | null;
  update_zustand: string | null;
  manifest_version: string | null;
  version_hinweis: unknown;
  gesperrt: boolean;
  /** Reachability over 7 days (seconds observed and without heartbeat); null without device. */
  gesamt_s?: number | null;
  ausfall_s?: number | null;
  /** Since when the server's manifest is current (from 0.71.0: age of a waiting stand). */
  manifest_seit?: Date | null;
}

export type Sync = 'aktuell' | 'laedt' | 'unbekannt';

export interface FlotteZeile {
  id: string;
  gruppeId: string;
  bereichId: string;
  /** Has an active device (commands can be sent). */
  aktiv: boolean;
  /**
   * Released update the IT can install at once (command „update_jetzt“, agent from 0.26.0):
   * newer than the running version, waiting for the night window; null otherwise.
   */
  updateJetzt: string | null;
  /** Display: switchable by HDMI-CEC, switched off by the IT (agent from 0.19.0). */
  display: { steuerbar: boolean; aus: boolean };
  kuerzel: string;
  name: string;
  gruppe: string | null;
  standort: string;
  bereich: string;
  status: Status;
  statusText: string;
  version: string | null;
  ring: number;
  laufzeitS: number | null;
  temperatur: number | null;
  speicher: number | null;
  /** From agent 0.68.0. */
  speicherFreiGb: number | null;
  ram: number | null;
  cpu: number | null;
  /** From agent 0.79.0: size of the RAM (MB) and number of CPUs. */
  ramGesamtMb: number | null;
  cpuKerne: number | null;
  /** From agent 0.69.0: seconds the player's clock is off (+ ahead), HDMI output. */
  uhrAbweichungS: number | null;
  hdmi: HdmiStand | null;
  /** Last start of the agent with its reason (agent from 0.69.0). */
  start: { grund: string; zeit: Date } | null;
  /** Share reachable over the last 7 days (0…1), null if observed less than an hour. */
  verfuegbarkeit7: number | null;
  /** From agent 0.70.0: playback health. */
  gesundheit: GesundheitStand | null;
  /** From agent 0.71.0: connection, hardware, synchronisation; packet loss from the gateway. */
  netzStand: VerbindungStand | null;
  verlustProzent: number | null;
  hardware: HardwareStand | null;
  syncStand: SyncStand | null;
  /** The server has a newer stand the player has not taken over since … (null if current). */
  neuerStandSeit: Date | null;
  signal: number | null;
  latenzMs: number | null;
  /** „Kabel“, „WLAN“ or null (agent before 0.17.0 or no route). */
  verbindung: string | null;
  sync: Sync;
  letzteMeldung: Date | null;
  hinweise: string[];
}

export interface HdmiStand {
  verbunden: boolean;
  modell: string | null;
  modus: string | null;
}

/** Clock offset from which the fleet shows a hint (seconds; TLS and schedules suffer beyond). */
export const UHR_GRENZE_S = 30;

export { START_GRUND };

export interface GesundheitStand {
  uiNeustarts: number;
  uiFehler: number;
  bilderVerworfen: number;
  bild: { zustand: 'ok' | 'schwarz' | 'haengt'; geprueft: Date } | null;
}

export interface VerbindungStand {
  abbrueche24h: number;
  dnsOk: boolean | null;
  dnsMs: number | null;
  wlanKanal: number | null;
  wlanMhz: number | null;
}

export interface HardwareStand {
  drosselungen: number | null;
  taktProzent: number | null;
  dateisystemFehler: number | null;
  ioFehler: number | null;
  wurzelSchreibgeschuetzt: boolean | null;
  ssd: {
    gesund: boolean;
    verschleissProzent: number | null;
    medienfehler: number | null;
    geprueft: Date | null;
  } | null;
}

export interface SyncStand {
  letzterAbgleich: Date | null;
  offenDateien: number;
  offenBytes: number;
  pruefsummenfehler: number;
  letzterFehler: string | null;
}

/** Limits of the hints (from 0.71.0). */
export const GRENZEN_2B = {
  verlustProzent: 5,
  abbrueche24h: 5,
  ssdVerschleiss: 80,
  standStunden: 24,
} as const;

const objekt = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
const wahr = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);

function verbindungAus(v: unknown): VerbindungStand | null {
  const o = objekt(v);
  if (!o || zahl(o.abbrueche_24h) === null) return null;
  return {
    abbrueche24h: zahl(o.abbrueche_24h) ?? 0,
    dnsOk: wahr(o.dns_ok),
    dnsMs: zahl(o.dns_ms),
    wlanKanal: zahl(o.wlan_kanal),
    wlanMhz: zahl(o.wlan_mhz),
  };
}

function hardwareAus(v: unknown): HardwareStand | null {
  const o = objekt(v);
  if (!o) return null;
  const s = objekt(o.ssd);
  return {
    drosselungen: zahl(o.drosselungen),
    taktProzent: zahl(o.takt_prozent),
    dateisystemFehler: zahl(o.dateisystem_fehler),
    ioFehler: zahl(o.io_fehler),
    wurzelSchreibgeschuetzt: wahr(o.wurzel_schreibgeschuetzt),
    ssd:
      s && typeof s.gesund === 'boolean'
        ? {
            gesund: s.gesund,
            verschleissProzent: zahl(s.verschleiss_prozent),
            medienfehler: zahl(s.medienfehler),
            geprueft: datumOderNull(s.geprueft),
          }
        : null,
  };
}

function syncAus(v: unknown): SyncStand | null {
  const o = objekt(v);
  if (!o || zahl(o.offen_dateien) === null) return null;
  return {
    letzterAbgleich: datumOderNull(o.letzter_abgleich),
    offenDateien: zahl(o.offen_dateien) ?? 0,
    offenBytes: zahl(o.offen_bytes) ?? 0,
    pruefsummenfehler: zahl(o.pruefsummenfehler) ?? 0,
    letzterFehler: textOderNull(o.letzter_fehler),
  };
}

/** Hints of connection, hardware and synchronisation (from 0.71.0). */
export function hinweise2b(z: {
  online: boolean;
  verbindung: VerbindungStand | null;
  verlustProzent: number | null;
  hardware: HardwareStand | null;
  sync: SyncStand | null;
  neuerStandSeit: Date | null;
  now: number;
}): string[] {
  const h: string[] = [];
  const de = (n: number) => n.toLocaleString('de-DE');
  if (z.online) {
    if (z.verlustProzent !== null && z.verlustProzent > GRENZEN_2B.verlustProzent) {
      h.push(`Paketverlust ${de(z.verlustProzent)} %`);
    }
    if (z.verbindung && z.verbindung.abbrueche24h >= GRENZEN_2B.abbrueche24h) {
      h.push(`${de(z.verbindung.abbrueche24h)} Verbindungsabbrüche in 24 Std.`);
    }
    if (z.verbindung?.dnsOk === false) h.push('Namensauflösung (DNS) fehlgeschlagen');
    if (
      z.neuerStandSeit &&
      z.now - z.neuerStandSeit.getTime() > GRENZEN_2B.standStunden * 3600_000
    ) {
      h.push('Neuer Inhaltsstand seit über 24 Std. nicht übernommen');
    }
  }
  const hw = z.hardware;
  if (hw) {
    if (hw.ssd && !hw.ssd.gesund) h.push('SSD meldet Fehler (SMART)');
    if (
      hw.ssd?.verschleissProzent != null &&
      hw.ssd.verschleissProzent >= GRENZEN_2B.ssdVerschleiss
    ) {
      h.push(`SSD zu ${de(hw.ssd.verschleissProzent)} % verschlissen`);
    }
    if (hw.ssd?.medienfehler) h.push(`SSD: ${de(hw.ssd.medienfehler)} Medienfehler`);
    if (hw.ioFehler) h.push(`${de(hw.ioFehler)} Lese-/Schreibfehler am Datenträger`);
    if (hw.dateisystemFehler) h.push('Dateisystem meldet Fehler');
    if (hw.wurzelSchreibgeschuetzt === false) h.push('System nicht schreibgeschützt');
  }
  if (z.sync?.pruefsummenfehler) {
    h.push(
      `${de(z.sync.pruefsummenfehler)} ${z.sync.pruefsummenfehler === 1 ? 'Datei' : 'Dateien'} mit falscher Prüfsumme verworfen`,
    );
  }
  return h;
}

/** Below this share over 7 days the fleet shows a hint (only after a day of observation). */
export const VERFUEGBARKEIT_GRENZE = 0.95;

export { BILD_TEXT };

function gesundheitAus(v: unknown): GesundheitStand | null {
  if (!v || typeof v !== 'object') return null;
  const g = v as Record<string, unknown>;
  const b = (g.bild && typeof g.bild === 'object' ? g.bild : null) as Record<
    string,
    unknown
  > | null;
  const zustand = b?.zustand;
  const geprueft = typeof b?.geprueft === 'string' ? new Date(b.geprueft) : null;
  return {
    uiNeustarts: zahl(g.ui_neustarts) ?? 0,
    uiFehler: zahl(g.ui_fehler) ?? 0,
    bilderVerworfen: zahl(g.bilder_verworfen) ?? 0,
    bild:
      (zustand === 'ok' || zustand === 'schwarz' || zustand === 'haengt') &&
      geprueft &&
      !Number.isNaN(geprueft.getTime())
        ? { zustand, geprueft }
        : null,
  };
}

function hdmiAus(v: unknown): HdmiStand | null {
  if (!v || typeof v !== 'object') return null;
  const h = v as Record<string, unknown>;
  if (typeof h.verbunden !== 'boolean') return null;
  return {
    verbunden: h.verbunden,
    modell: typeof h.modell === 'string' ? h.modell : null,
    modus: typeof h.modus === 'string' ? h.modus : null,
  };
}

function startAus(v: unknown): { grund: string; zeit: Date } | null {
  if (!v || typeof v !== 'object') return null;
  const st = v as Record<string, unknown>;
  if (typeof st.grund !== 'string' || typeof st.zeit !== 'string') return null;
  const zeit = new Date(st.zeit);
  return Number.isNaN(zeit.getTime()) ? null : { grund: st.grund, zeit };
}

const zahl = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

/** Manifest on the player compared with the one on the server. */
export function syncStand(serverVersion: string | null, playerVersion: unknown): Sync {
  if (!serverVersion || typeof playerVersion !== 'string' || !playerVersion) return 'unbekannt';
  return serverVersion === playerVersion ? 'aktuell' : 'laedt';
}

export const SYNC_TEXT: Record<Sync, string> = {
  aktuell: 'aktuell',
  laedt: 'lädt neuen Stand',
  unbekannt: '–',
};

const anzahl = (n: number, eins: string, viele: string) =>
  `${n.toLocaleString('de-DE')} ${n === 1 ? eins : viele}`;

/** Hint for a player that is too old for parts of its content (spec 6.6); null if none. */
export function versionHinweisText(h: unknown): string | null {
  if (!h || typeof h !== 'object') return null;
  const v = h as Partial<VersionHinweis>;
  if (typeof v.ab !== 'string') return null;
  if (v.leer) return `Zeigt nur den Rückfall: Inhalte brauchen Player ab ${v.ab}`;
  const teile: string[] = [];
  if (typeof v.folien === 'number' && v.folien > 0) {
    teile.push(`${anzahl(v.folien, 'Folie', 'Folien')} nicht gezeigt`);
  }
  if (typeof v.eintraege === 'number' && v.eintraege > 0) {
    teile.push(`${anzahl(v.eintraege, 'Zeitplan-Eintrag', 'Zeitplan-Einträge')} ausgelassen`);
  }
  if (teile.length === 0) return `Anzeige vereinfacht: vollständig ab Player ${v.ab}`;
  return `${teile.join(', ')}: braucht Player ab ${v.ab}`;
}

/** One row of the fleet with status and all hints (status never only by colour). */
export function flotteZeile(r: FlotteRoh, now = Date.now()): FlotteZeile {
  const s = bildschirmStatus(
    { letzterHeartbeat: r.letzter_heartbeat, messwerte: r.messwerte, gesperrt: r.gesperrt },
    now,
  );
  const hinweise = [...s.gruende];
  if (s.status === 'offline') hinweise.push('Keine Meldung seit mehr als 5 Minuten');
  if (s.status === 'nie_verbunden') hinweise.push('Noch nie verbunden');
  if (s.status === 'gesperrt') hinweise.push('Gerät gesperrt');
  const netz = netzAus(r.messwerte);
  if (s.status === 'online' || s.status === 'warnung') {
    if (netz.vpnFehler) hinweise.push(`VPN ${netz.vpn}`);
  }
  if (r.update_zustand === 'fehler' && r.update_version) {
    hinweise.push(`Update ${r.update_version} fehlgeschlagen`);
  }
  if (r.update_zustand === 'zurueckgesetzt' && r.update_version) {
    hinweise.push(`Update ${r.update_version} zurückgesetzt`);
  }
  if (
    r.zertifikat_gueltig_bis &&
    r.zertifikat_gueltig_bis.getTime() - now < ZERTIFIKAT_WARNUNG_TAGE * 864e5
  ) {
    hinweise.push('Gerätezertifikat läuft bald ab');
  }
  const m = r.messwerte ?? {};
  const d = (m.display && typeof m.display === 'object' ? m.display : {}) as Record<
    string,
    unknown
  >;
  const display = { steuerbar: d.steuerbar === true, aus: d.aus === true };
  if (display.aus && (s.status === 'online' || s.status === 'warnung')) {
    hinweise.push('Display von der IT ausgeschaltet');
  }
  const vh = versionHinweisText(r.version_hinweis);
  if (vh) hinweise.push(vh);
  const uhr = zahl(m.uhr_abweichung_s);
  const hdmi = hdmiAus(m.hdmi);
  const gesundheit = gesundheitAus(m.gesundheit);
  const gesamt = r.gesamt_s ?? null;
  const verfuegbarkeit7 =
    gesamt !== null && gesamt >= 3600
      ? Math.max(0, Math.min(1, 1 - (r.ausfall_s ?? 0) / gesamt))
      : null;
  if (
    verfuegbarkeit7 !== null &&
    gesamt !== null &&
    gesamt >= 86_400 &&
    verfuegbarkeit7 < VERFUEGBARKEIT_GRENZE
  ) {
    hinweise.push(`Nur ${prozentText(verfuegbarkeit7)} erreichbar in 7 Tagen`);
  }
  const verbindung = verbindungAus(m.verbindung);
  const verlustProzent = zahl(m.verlust_prozent);
  const hardware = hardwareAus(m.hardware);
  const sync = syncAus(m.sync);
  const neuerStandSeit =
    syncStand(r.manifest_version, m.manifest_version) === 'laedt'
      ? (r.manifest_seit ?? null)
      : null;
  hinweise.push(
    ...hinweise2b({
      online: s.status === 'online' || s.status === 'warnung',
      verbindung,
      verlustProzent,
      hardware,
      sync,
      neuerStandSeit,
      now,
    }),
  );
  if (s.status === 'online' || s.status === 'warnung') {
    if (uhr !== null && Math.abs(uhr) > UHR_GRENZE_S) {
      hinweise.push(`Uhr weicht um ${Math.round(Math.abs(uhr)).toLocaleString('de-DE')} s ab`);
    }
    if (hdmi && !hdmi.verbunden && !display.aus) hinweise.push('Kein Bildschirm-Signal (HDMI)');
    if (gesundheit?.bild && gesundheit.bild.zustand !== 'ok') {
      hinweise.push(BILD_TEXT[gesundheit.bild.zustand]);
    }
  }
  return {
    id: r.id,
    gruppeId: r.gruppe_id,
    bereichId: r.bereich_id,
    aktiv: r.aktiv,
    display,
    updateJetzt: updateJetzt(r.aktiv, agentVersion(r.version), r.update_version, r.update_zustand),
    kuerzel: kuerzel(r.nummer),
    name: r.name,
    gruppe: r.gruppe,
    standort: r.standort,
    bereich: r.bereich,
    status: s.status,
    statusText: STATUS_TEXT[s.status],
    version: agentVersion(r.version),
    ring: r.update_ring,
    laufzeitS: zahl(m.laufzeit_s),
    temperatur: zahl(m.temperatur_c),
    speicher: zahl(m.speicher_belegt_prozent),
    speicherFreiGb: zahl(m.speicher_frei_gb),
    ram: zahl(m.ram_belegt_prozent),
    cpu: zahl(m.cpu_last_prozent),
    ramGesamtMb: zahl(m.ram_gesamt_mb),
    cpuKerne: zahl(m.cpu_kerne),
    uhrAbweichungS: uhr,
    hdmi,
    start: startAus(m.start),
    verfuegbarkeit7,
    gesundheit,
    netzStand: verbindung,
    verlustProzent,
    hardware,
    syncStand: sync,
    neuerStandSeit,
    signal: zahl(m.signal_dbm),
    latenzMs: zahl(m.latenz_ms),
    verbindung: netzAus(m).art,
    sync: syncStand(r.manifest_version, m.manifest_version),
    letzteMeldung: r.letzter_heartbeat,
    hinweise,
  };
}

const SELECT_FLOTTE = `
  SELECT b.id, b.gruppe_id, b.bereich_id, (p.id IS NOT NULL) AS aktiv, b.nummer, b.name, g.name AS gruppe, s.name AS standort, br.name AS bereich,
         b.letzter_heartbeat, b.messwerte, b.update_ring, p.version, p.zertifikat_gueltig_bis,
         us.version AS update_version, us.zustand AS update_zustand, m.version AS manifest_version,
         m.version_hinweis,
         (p.id IS NULL AND EXISTS (SELECT 1 FROM player x WHERE x.bildschirm_id = b.id AND x.gesperrt_am IS NOT NULL)) AS gesperrt,
         v.gesamt_s, v.ausfall_s, m.erstellt_am AS manifest_seit
    FROM bildschirme b
    JOIN standorte s ON s.id = b.standort_id
    JOIN bereiche br ON br.id = b.bereich_id
    LEFT JOIN gruppen g ON g.id = b.gruppe_id
    LEFT JOIN player p ON p.bildschirm_id = b.id AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
    LEFT JOIN player_update_stand us ON us.player_id = p.id
    LEFT JOIN manifeste m ON m.bildschirm_id = b.id
    -- Reachability over 7 days (since pairing at most): gaps between samples longer than
    -- 12 minutes, before the first and after the last sample (as verfuegbarkeit() in verlauf.ts).
    LEFT JOIN LATERAL (
      SELECT extract(epoch FROM now() - a.ab)::float8 AS gesamt_s,
             extract(epoch FROM coalesce(sum(l.luecke) FILTER (WHERE l.luecke > interval '12 minutes'),
                                         interval '0'))::float8 AS ausfall_s
        FROM (SELECT greatest(now() - interval '7 days', p.gekoppelt_am) AS ab) a
        CROSS JOIN LATERAL (
          SELECT x.zeit - coalesce(lag(x.zeit) OVER (ORDER BY x.zeit), a.ab) AS luecke
            FROM player_messwerte x WHERE x.bildschirm_id = b.id AND x.zeit > a.ab
          UNION ALL
          SELECT now() - coalesce((SELECT max(y.zeit) FROM player_messwerte y
                                    WHERE y.bildschirm_id = b.id AND y.zeit > a.ab), a.ab)
        ) l
       GROUP BY a.ab
    ) v ON p.id IS NOT NULL
   WHERE b.ausgemustert_am IS NULL`;

export async function listFlotte(c: PoolClient, now = Date.now()): Promise<FlotteZeile[]> {
  const { rows } = await c.query<FlotteRoh>(`${SELECT_FLOTTE} ORDER BY b.nummer`);
  return rows.map((r) => flotteZeile(r, now));
}

export interface Kennzahlen {
  gesamt: number;
  online: number;
  mitHinweisen: number;
  offline: number;
  /** Released update waiting (installable at once). */
  update: number;
}

export function kennzahlen(zeilen: readonly FlotteZeile[]): Kennzahlen {
  return {
    gesamt: zeilen.length,
    online: zeilen.filter((z) => z.status === 'online' || z.status === 'warnung').length,
    mitHinweisen: zeilen.filter((z) => z.hinweise.length > 0).length,
    offline: zeilen.filter((z) => z.status === 'offline' || z.status === 'nie_verbunden').length,
    update: zeilen.filter((z) => z.updateJetzt !== null).length,
  };
}

// ---------- Network and playback from the heartbeat (agent from 0.17.0) ----------

const VPN_TEXT: Record<string, string> = {
  verbunden: 'verbunden',
  getrennt: 'nicht verbunden',
  anmeldung: 'Anmeldung läuft',
  anmeldung_fehler: 'Anmeldung fehlgeschlagen',
  dienst_aus: 'Dienst läuft nicht',
  unbekannt: 'unbekannt',
};

export interface NetzStand {
  art: 'Kabel' | 'WLAN' | null;
  schnittstelle: string | null;
  adresse: string | null;
  router: string | null;
  geschwindigkeit: string | null;
  ssid: string | null;
  vpn: string | null;
  vpnFehler: boolean;
  vpnAdresse: string | null;
}

const textOderNull = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

/** Network summary from the readings; all null for agents that do not send it. */
export function netzAus(m: Record<string, unknown> | null | undefined): NetzStand {
  const n = (m?.netz && typeof m.netz === 'object' ? m.netz : {}) as Record<string, unknown>;
  const vpn = textOderNull(n.vpn);
  return {
    art: n.art === 'kabel' ? 'Kabel' : n.art === 'wlan' ? 'WLAN' : null,
    schnittstelle: textOderNull(n.schnittstelle),
    adresse: textOderNull(n.adresse),
    router: textOderNull(n.router),
    geschwindigkeit: textOderNull(n.geschwindigkeit),
    ssid: textOderNull(n.ssid),
    vpn: vpn ? (VPN_TEXT[vpn] ?? vpn) : null,
    vpnFehler: !!vpn && vpn !== 'verbunden',
    vpnAdresse: textOderNull(n.vpn_adresse),
  };
}

export interface WiedergabeStand {
  zustand: string | null;
  playlist: string | null;
  folie: number | null;
  folien: number | null;
  /** When the shown slide last changed (agent from 0.70.0). */
  folieSeit: Date | null;
}

const ZUSTAND_TEXT: Record<string, string> = {
  playlist: 'spielt eine Playlist',
  wegweiser: 'zeigt den Wegweiser',
  rueckfall: 'Rückfall (Logo, Uhr, Datum)',
  aus: 'Abschaltzeit',
  koppeln: 'wartet auf die Kopplung',
  notfall: 'Notfall-Meldung',
};

/** What the UI shows, as reported with its last life sign (null = no report). */
export function wiedergabeAus(m: Record<string, unknown> | null | undefined): WiedergabeStand {
  const w = (m?.wiedergabe && typeof m.wiedergabe === 'object' ? m.wiedergabe : {}) as Record<
    string,
    unknown
  >;
  const z = textOderNull(w.zustand);
  return {
    zustand: z ? (ZUSTAND_TEXT[z] ?? z) : null,
    playlist: textOderNull(w.playlist),
    folie: zahl(w.folie),
    folien: zahl(w.folien),
    folieSeit: datumOderNull(w.folie_seit),
  };
}

function datumOderNull(v: unknown): Date | null {
  if (typeof v !== 'string') return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

// ---------- Diagnose of one player ----------

export interface MesswertZeile {
  zeit: Date;
  temperatur_c: number | null;
  speicher_belegt_prozent: number | null;
  signal_dbm: number | null;
  latenz_ms: number | null;
  /** From 0.79.0 (agent from 0.68.0 reports them). */
  ram_belegt_prozent: number | null;
  cpu_last_prozent: number | null;
}

/** Samples of the last `stunden` hours, oldest first. */
export async function messwertVerlauf(
  c: PoolClient,
  bildschirmId: string,
  stunden = 24,
): Promise<MesswertZeile[]> {
  const { rows } = await c.query<MesswertZeile>(
    `SELECT zeit, temperatur_c, speicher_belegt_prozent, signal_dbm, latenz_ms,
            ram_belegt_prozent, cpu_last_prozent FROM player_messwerte
      WHERE bildschirm_id = $1 AND zeit > now() - make_interval(hours => $2)
      ORDER BY zeit`,
    [bildschirmId, stunden],
  );
  return rows;
}

export interface EreignisRoh {
  zeit: Date;
  anzeigename: string | null;
  modul: string;
  aktion: string;
  ergebnis: 'ok' | 'fehler' | 'abgelehnt';
  details: Record<string, unknown> | null;
}

export interface Ereignis {
  zeit: Date;
  /** Short label (kind), e.g. „Befehl“, „Update“. */
  art: string;
  text: string;
  wer: string | null;
  fehler: boolean;
}

const BEFEHL_TEXT: Record<string, string> = BEFEHLE_TEXT;
const BEFEHL_STATUS: Record<string, string> = {
  ok: 'ausgeführt',
  fehler: 'fehlgeschlagen',
  nicht_zugestellt: 'nicht zugestellt',
};

function text(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

/** Readable entry for the diagnosis from a log entry about the screen. */
export function ereignis(r: EreignisRoh): Ereignis {
  const d = r.details ?? {};
  const fehler = r.ergebnis !== 'ok';
  const basis = { zeit: r.zeit, wer: r.anzeigename, fehler };
  const befehl = BEFEHL_TEXT[text(d.art)] ?? text(d.art);
  switch (r.aktion) {
    case 'befehl_gesendet':
      return { ...basis, art: 'Befehl', text: `„${befehl}“ gesendet` };
    case 'befehl_ergebnis': {
      const meldung = text(d.meldung);
      return {
        ...basis,
        art: 'Befehl',
        text: `„${befehl}“ ${BEFEHL_STATUS[text(d.status)] ?? text(d.status)}${meldung ? `: ${meldung}` : ''}`,
      };
    }
    case 'gekoppelt':
      return { ...basis, art: 'Gerät', text: 'Gekoppelt' };
    case 'neu_gestartet':
      return { ...basis, art: 'Gerät', text: START_GRUND[text(d.grund)] ?? 'Neu gestartet' };
    case 'oberflaeche_neu_gestartet': {
      const n = typeof d.anzahl === 'number' && d.anzahl > 1 ? ` (${d.anzahl}×)` : '';
      return {
        ...basis,
        art: 'Wiedergabe',
        text: `Oberfläche neu gestartet, weil sie nicht mehr reagierte${n}`,
      };
    }
    case 'gedrosselt':
      return {
        ...basis,
        art: 'Gerät',
        text: 'CPU wegen Hitze gedrosselt',
      };
    case 'hohe_last':
      return {
        ...basis,
        art: 'Gerät',
        text: `Hohe Last über 5 Minuten${text(d.prozesse) ? ` – ${text(d.prozesse)}` : ''}`,
      };
    case 'pruefsumme_falsch':
      return {
        ...basis,
        art: 'Inhalte',
        text: `Datei mit falscher Prüfsumme verworfen${text(d.datei) ? ` (${text(d.datei)}…)` : ''}`,
      };
    case 'bild_geprueft': {
      const z = text(d.zustand);
      return {
        ...basis,
        art: 'Wiedergabe',
        text:
          z === 'schwarz'
            ? 'Bild schwarz erkannt'
            : z === 'haengt'
              ? 'Bild hängt (keine neue Folie zu sehen)'
              : 'Bild wieder in Ordnung',
      };
    }
    case 'gesperrt':
      return { ...basis, art: 'Gerät', text: 'Gerät gesperrt' };
    case 'ausgemustert':
      return { ...basis, art: 'Gerät', text: 'Bildschirm ausgemustert' };
    case 'gruppe_geaendert':
      return { ...basis, art: 'Einstellung', text: 'Gruppe geändert' };
    case 'montage_geaendert':
      return { ...basis, art: 'Einstellung', text: 'Montage geändert' };
    case 'ring_gesetzt':
      return {
        ...basis,
        art: 'Update',
        text: `Update-Ring von ${String(d.vorher ?? '–')} auf ${String(d.nachher ?? '–')} gesetzt`,
      };
    default:
      return { ...basis, art: 'Protokoll', text: r.aktion.replaceAll('_', ' ') };
  }
}

/** Log entries about the screen of the last `tage` days, newest first. */
export async function ereignisse(
  c: PoolClient,
  bildschirmId: string,
  tage = 14,
  limit = 50,
): Promise<Ereignis[]> {
  const { rows } = await c.query<EreignisRoh>(
    `SELECT zeit, anzeigename, modul, aktion, ergebnis, details FROM audit_log
      WHERE objekt = $1 AND zeit > now() - make_interval(days => $2)
      ORDER BY zeit DESC LIMIT $3`,
    [bildschirmId, tage, limit],
  );
  return rows.map(ereignis);
}

export interface DiagnoseKopf {
  zeile: FlotteZeile;
  updateVersion: string | null;
  updateZustand: string | null;
  manifestVersion: string | null;
  playerManifest: string | null;
  netz: NetzStand;
  wiedergabe: WiedergabeStand;
}

export async function diagnoseKopf(
  c: PoolClient,
  id: string,
  now = Date.now(),
): Promise<DiagnoseKopf | null> {
  const { rows } = await c.query<FlotteRoh>(`${SELECT_FLOTTE} AND b.id = $1`, [id]);
  const r = rows[0];
  if (!r) return null;
  const pm = r.messwerte?.manifest_version;
  return {
    zeile: flotteZeile(r, now),
    updateVersion: r.update_version,
    updateZustand: r.update_zustand,
    manifestVersion: r.manifest_version,
    playerManifest: typeof pm === 'string' && pm ? pm : null,
    netz: netzAus(r.messwerte),
    wiedergabe: wiedergabeAus(r.messwerte),
  };
}

// ---------- Screenshot and logs (step 3, only the IT: RLS app_voll) ----------

export interface ScreenshotKopf {
  id: string;
  zeit: Date;
  groesse: number;
}

export async function letzterScreenshot(
  c: PoolClient,
  bildschirmId: string,
): Promise<ScreenshotKopf | null> {
  const { rows } = await c.query<ScreenshotKopf>(
    `SELECT id, zeit, groesse FROM screenshots WHERE bildschirm_id = $1
      ORDER BY zeit DESC LIMIT 1`,
    [bildschirmId],
  );
  return rows[0] ?? null;
}

export async function screenshotDaten(
  c: PoolClient,
  bildschirmId: string,
  id: string,
): Promise<{ daten: Buffer; zeit: Date } | null> {
  const { rows } = await c.query<{ daten: Buffer; zeit: Date }>(
    'SELECT daten, zeit FROM screenshots WHERE id = $1 AND bildschirm_id = $2',
    [id, bildschirmId],
  );
  return rows[0] ?? null;
}

export interface LogZeile {
  t: string;
  p: number;
  q: string;
  m: string;
}

export interface Logs {
  id: string;
  zeit: Date;
  zeilen: LogZeile[];
}

export async function letzteLogs(
  c: PoolClient,
  bildschirmId: string,
  id?: string,
): Promise<Logs | null> {
  const { rows } = await c.query<Logs>(
    `SELECT id, zeit, zeilen FROM player_logs WHERE bildschirm_id = $1
        AND ($2::uuid IS NULL OR id = $2)
      ORDER BY zeit DESC LIMIT 1`,
    [bildschirmId, id ?? null],
  );
  return rows[0] ?? null;
}

export const PRIORITAET_TEXT = [
  'Notfall',
  'Alarm',
  'Kritisch',
  'Fehler',
  'Warnung',
  'Hinweis',
  'Info',
  'Debug',
] as const;

export type LogFilter = 'alle' | 'warnungen' | 'fehler';

/** Lines of a filter: warnings and errors (priority ≤ 4) or only errors (≤ 3). */
export function logFilter(zeilen: readonly LogZeile[], f: LogFilter): LogZeile[] {
  if (f === 'alle') return [...zeilen];
  const grenze = f === 'fehler' ? 3 : 4;
  return zeilen.filter((z) => z.p <= grenze);
}

/** Plain text for the download: time (Europe/Berlin), level, source, message. */
export function logText(zeilen: readonly LogZeile[]): string {
  const fmt = new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'Europe/Berlin',
  });
  return zeilen
    .map(
      (z) =>
        `${fmt.format(new Date(z.t))}  ${(PRIORITAET_TEXT[z.p] ?? String(z.p)).padEnd(8)}  ${z.q}  ${z.m}`,
    )
    .join('\n');
}

// ---------- Bulk action in the fleet (step 4) ----------

/** Commands for several players at once (spec 6.3); no screenshot/logs, no display. */
export const SAMMEL_BEFEHLE = [
  'neu_laden',
  'identifizieren',
  'testbild',
  'neu_starten',
  'update_jetzt',
] as const;
export type SammelBefehl = (typeof SAMMEL_BEFEHLE)[number];

/** Agents that know the command „update_jetzt“. */
export const UPDATE_JETZT_AB = [0, 26, 0] as const;

function versionTeile(v: string): number[] | null {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** a > b for versions „1.2.3“; false if one is not a release version. */
export function versionNeuer(a: string, b: string): boolean {
  const x = versionTeile(a);
  const y = versionTeile(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i]! > y[i]!;
  return false;
}

/**
 * Version the IT can install at once: released for the ring (the agent reports it),
 * waiting for the night window or ready, newer than the running one, agent knows the command.
 */
export function updateJetzt(
  aktiv: boolean,
  version: string | null,
  updateVersion: string | null,
  updateZustand: string | null,
): string | null {
  if (!aktiv || !version || !updateVersion) return null;
  if (updateZustand !== 'wartet' && updateZustand !== 'bereit') return null;
  if (!versionNeuer(updateVersion, version)) return null;
  const ab = UPDATE_JETZT_AB.join('.');
  if (version !== ab && !versionNeuer(version, ab)) return null;
  return updateVersion;
}

/**
 * Selection: all, only with hints, or a group („gruppe:<uuid>“). „Update jetzt“ only goes to
 * players with an update to install.
 */
export function sammelZiele(
  zeilen: readonly FlotteZeile[],
  auswahl: string,
  aktion?: SammelBefehl,
): FlotteZeile[] {
  const aktiv = zeilen.filter((z) => z.aktiv && (aktion !== 'update_jetzt' || !!z.updateJetzt));
  if (auswahl === 'alle') return aktiv;
  // chosen rows (from 0.68.0): „ids:<uuid>,<uuid>,…“
  if (auswahl.startsWith('ids:')) {
    const ids = new Set(auswahl.slice(4).split(','));
    return aktiv.filter((z) => ids.has(z.id));
  }
  if (auswahl === 'hinweise') return aktiv.filter((z) => z.hinweise.length > 0);
  const m = /^gruppe:([0-9a-f-]{36})$/.exec(auswahl);
  return m ? aktiv.filter((z) => z.gruppeId === m[1]) : [];
}

/**
 * Screens whose player is too old for slides of the playlist (spec 6.6): one line each, e.g.
 * „S-03 Foyer zeigt 1 Folie dieser Playlist nicht: braucht Player ab 0.40.0“.
 */
export async function playlistVersionHinweise(
  c: PoolClient,
  playlistId: string,
): Promise<string[]> {
  const { rows } = await c.query<{ nummer: number; name: string; ab: string; fehlt: number }>(
    `SELECT b.nummer, b.name, m.version_hinweis->>'ab' AS ab,
            (m.version_hinweis->'playlists'->>$1::text)::int AS fehlt
       FROM manifeste m JOIN bildschirme b ON b.id = m.bildschirm_id
      WHERE b.ausgemustert_am IS NULL AND m.version_hinweis->'playlists' ? $1::text
      ORDER BY b.nummer`,
    [playlistId],
  );
  return rows.map(
    (r) =>
      `${kuerzel(r.nummer)} ${r.name} zeigt ${anzahl(r.fehlt, 'Folie', 'Folien')} dieser Playlist nicht: braucht Player ab ${r.ab}`,
  );
}
