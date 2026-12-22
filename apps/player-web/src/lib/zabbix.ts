// Zabbix slide (spec 8.3): what the overview shows from the live figures of its source.
import {
  LIVE_ALT_MS,
  ZABBIX_SCHWEREGRADE,
  engpassSchluessel,
  tunnelZiel,
  ZABBIX_ZEITRAUM_TEXT,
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

/**
 * Notice for figures older than 5 minutes (0.133.5). Two causes look the same on screen but need
 * different help: the player gets no new live data from the server (offline, live data too big),
 * or it does, but the server gets nothing new from Zabbix.
 */
export function altHinweis(stand: Date, live: Live | null, zone: string, jetzt: number): string {
  const abgerufen = live?.abgerufen_am ? Date.parse(live.abgerufen_am) : Number.NaN;
  if (!Number.isFinite(abgerufen) || jetzt - abgerufen > LIVE_ALT_MS) {
    return `Zahlen von ${uhrzeit(stand, zone)} Uhr – keine neuen Daten vom Server.`;
  }
  return `Zahlen von ${uhrzeit(stand, zone)} Uhr – Zabbix ist gerade nicht erreichbar.`;
}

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
    hinweis = altHinweis(stand, live, zone, jetzt);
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

// ---------- „Statistik“ (0.114.0) ----------

const zahl = (v: number) => {
  const a = Math.abs(v);
  const stellen = a >= 100 ? 0 : a >= 10 ? 1 : 2;
  return v.toLocaleString('de-DE', { maximumFractionDigits: stellen });
};

/** A value with the unit of Zabbix: bytes in steps of 1024, bit rates of 1000, else as is. */
export function wertText(v: number, einheit: string): string {
  const stufen = (basis: number, namen: string[]) => {
    let i = 0;
    let x = v;
    while (Math.abs(x) >= basis && i < namen.length - 1) {
      x /= basis;
      i++;
    }
    return `${zahl(x)} ${namen[i]}`;
  };
  if (einheit === 'B') return stufen(1024, ['B', 'KB', 'MB', 'GB', 'TB', 'PB']);
  if (einheit === 'bps') return stufen(1000, ['bps', 'Kbps', 'Mbps', 'Gbps', 'Tbps']);
  if (einheit === 'Bps') return stufen(1024, ['B/s', 'KB/s', 'MB/s', 'GB/s', 'TB/s']);
  if (einheit === 's' && Math.abs(v) < 1 && v !== 0) return `${zahl(v * 1000)} ms`;
  if (einheit === '%') return `${zahl(v)} %`;
  return einheit ? `${zahl(v)} ${einheit}` : zahl(v);
}

export interface Feld {
  itemid: string;
  name: string;
  host: string;
  /** Last value with unit; null = no values. */
  aktuell: string | null;
  min: string | null;
  max: string | null;
  /** Points of the line in a 1000 × 300 box (y down), empty without values. */
  linie: string;
  /** Labels below the line: start, middle, end. */
  zeiten: [string, string, string] | null;
  /** Text for screen readers. */
  beschreibung: string;
}

export interface StatistikDaten {
  titel: string;
  untertitel: string;
  felder: Feld[];
  stand: string | null;
  hinweis: string | null;
}

/** Data of the „Statistik“: one field per item, in the order of the slide. */
export function statistikDaten(
  folie: ZabbixFolie,
  live: Live | null,
  zone: string,
  jetzt: number,
): StatistikDaten {
  const q = live?.quellen[folie.quelle];
  const zeitraum = folie.zeitraum ?? '24h';
  const zeit = (s: number) =>
    new Intl.DateTimeFormat('de-DE', {
      timeZone: zone,
      ...(zeitraum === '7d'
        ? { weekday: 'short', day: 'numeric', month: 'numeric' }
        : { hour: '2-digit', minute: '2-digit' }),
    }).format(new Date(s * 1000));
  let aeltester: number | null = null;
  const felder = (folie.items ?? []).map((itemid): Feld => {
    const r = q?.reihen?.[`${itemid}|${zeitraum}`];
    if (!r) {
      return {
        itemid,
        name: 'Wert fehlt',
        host: '',
        aktuell: null,
        min: null,
        max: null,
        linie: '',
        zeiten: null,
        beschreibung: 'Für diesen Wert liegen keine Zahlen vor.',
      };
    }
    const t = Date.parse(r.stand_am);
    aeltester = aeltester === null ? t : Math.min(aeltester, t);
    const p = r.punkte;
    if (p.length === 0) {
      return {
        itemid,
        name: r.name,
        host: r.host,
        aktuell: null,
        min: null,
        max: null,
        linie: '',
        zeiten: null,
        beschreibung: `${r.name}, ${r.host}: keine Werte im Zeitraum.`,
      };
    }
    const werte = p.map(([, v]) => v);
    const lo = Math.min(...werte);
    const hi = Math.max(...werte);
    const t0 = p[0]![0];
    const t1 = p.at(-1)![0];
    const breite = Math.max(1, t1 - t0);
    const hoehe = hi - lo;
    const linie = p
      .map(([ts, v]) => {
        const x = p.length === 1 ? 500 : ((ts - t0) / breite) * 1000;
        const y = hoehe === 0 ? 150 : 290 - ((v - lo) / hoehe) * 280;
        return `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`;
      })
      .join(' ');
    const aktuell = wertText(werte.at(-1)!, r.einheit);
    const min = wertText(lo, r.einheit);
    const max = wertText(hi, r.einheit);
    return {
      itemid,
      name: r.name,
      host: r.host,
      aktuell,
      min,
      max,
      linie,
      zeiten: [zeit(t0), zeit(Math.round((t0 + t1) / 2)), zeit(t1)],
      beschreibung: `${r.name}, ${r.host}: zuletzt ${aktuell}, Minimum ${min}, Maximum ${max}.`,
    };
  });
  const stand = aeltester !== null ? new Date(aeltester) : null;
  let hinweis: string | null = null;
  if (!stand) hinweis = 'Noch keine Zahlen von Zabbix.';
  else if (jetzt - stand.getTime() > LIVE_ALT_MS) {
    hinweis = altHinweis(stand, live, zone, jetzt);
  }
  return {
    titel: folie.titel ?? q?.name ?? 'Zabbix',
    untertitel: ZABBIX_ZEITRAUM_TEXT[zeitraum].replace(/^l/, 'L'),
    felder,
    stand: stand ? uhrzeit(stand, zone) : null,
    hinweis,
  };
}

// ---------- „Karte“ (0.115.0) ----------

export type KnotenZustand = 'ok' | 'problem' | 'fehlt' | 'unbekannt';

export interface KartenKnoten {
  id: string;
  name: string;
  x: number;
  y: number;
  zustand: KnotenZustand;
  /** Severity 0–5 for problems, else null. */
  grad: number | null;
  /** Word next to the name: severity, „Fehlt in Zabbix“ or null for OK. */
  wort: string | null;
}

export interface KartenDaten {
  titel: string;
  knoten: KartenKnoten[];
  linien: { x1: number; y1: number; x2: number; y2: number; schwer: boolean }[];
  zusammenfassung: string;
  stand: string | null;
  hinweis: string | null;
}

export function karteDaten(
  folie: ZabbixFolie,
  live: Live | null,
  zone: string,
  jetzt: number,
): KartenDaten {
  const q = live?.quellen[folie.quelle];
  const status = q?.stand?.hoststatus;
  const k = folie.karte!;
  const knoten = k.knoten.map((n): KartenKnoten => {
    const s = status?.[n.hostid];
    if (!status) return { ...n, zustand: 'unbekannt', grad: null, wort: null };
    if (s === undefined) return { ...n, zustand: 'fehlt', grad: null, wort: 'Fehlt in Zabbix' };
    if (s < 0) return { ...n, zustand: 'ok', grad: null, wort: null };
    return { ...n, zustand: 'problem', grad: s, wort: ZABBIX_SCHWEREGRADE[s]! };
  });
  const nach = new Map(knoten.map((n) => [n.id, n]));
  const linien = k.verbindungen.flatMap((v) => {
    const a = nach.get(v.von);
    const b = nach.get(v.nach);
    return a && b
      ? [
          {
            x1: a.x,
            y1: a.y,
            x2: b.x,
            y2: b.y,
            schwer: a.zustand === 'problem' || b.zustand === 'problem',
          },
        ]
      : [];
  });
  const zahl = (z: KnotenZustand) => knoten.filter((n) => n.zustand === z).length;
  const teile = status
    ? [
        `${zahl('problem')} ${zahl('problem') === 1 ? 'Host' : 'Hosts'} mit Problemen`,
        `${zahl('ok')} ohne Problem`,
        ...(zahl('fehlt')
          ? [`${zahl('fehlt')} ${zahl('fehlt') === 1 ? 'fehlt' : 'fehlen'} in Zabbix`]
          : []),
      ]
    : [];
  const stand = q?.stand_am ? new Date(q.stand_am) : null;
  let hinweis: string | null = null;
  if (!status || !stand) hinweis = 'Noch keine Zahlen von Zabbix.';
  else if (jetzt - stand.getTime() > LIVE_ALT_MS) {
    hinweis = altHinweis(stand, live, zone, jetzt);
  }
  return {
    titel: folie.titel ?? q?.name ?? 'Zabbix',
    knoten,
    linien,
    zusammenfassung: teile.join(' · '),
    stand: stand && status ? uhrzeit(stand, zone) : null,
    hinweis,
  };
}

// ---------- „Internet und WAN“ (0.116.0) ----------

/** Above these a health check counts as „Erhöht“ (ms, ms, %). */
export const WAN_GRENZEN = { latenz: 40, jitter: 10, verlust: 1 } as const;

export type WanZustand = 'gut' | 'erhoeht' | 'aus' | 'unbekannt';

export interface WanLeitungZeile {
  name: string;
  zustand: WanZustand;
  wort: string;
  ein: string;
  aus: string;
  /** Share of the bandwidth 0–100, null when unknown. */
  einProzent: number | null;
  ausProzent: number | null;
}

export interface WanPruefungZeile {
  name: string;
  zustand: WanZustand;
  wort: string;
  werte: string;
}

export interface WanGruppe {
  /** Firewall (with site), only shown when the source has more than one. */
  name: string | null;
  leitungen: WanLeitungZeile[];
  pruefungen: WanPruefungZeile[];
}

export interface WanDaten {
  titel: string;
  gruppen: WanGruppe[];
  zusammenfassung: string;
  stand: string | null;
  hinweis: string | null;
}

const deZahl = (n: number, stellen = 0) =>
  new Intl.NumberFormat('de-DE', { maximumFractionDigits: stellen }).format(n);

/** bit/s as „412 Mbit/s“, „1,2 Gbit/s“, „800 kbit/s“. */
export function bitText(bps: number): string {
  if (bps >= 1e9) return `${deZahl(bps / 1e9, 1)} Gbit/s`;
  if (bps >= 1e6) return `${deZahl(bps / 1e6, bps >= 1e8 ? 0 : 1)} Mbit/s`;
  if (bps >= 1e3) return `${deZahl(bps / 1e3)} kbit/s`;
  return `${deZahl(bps)} bit/s`;
}

/** Next round scale above a value: 1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6 or 8 times a power of ten. */
export function skalaWert(max: number): number {
  if (!(max > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  for (const f of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (f * p >= max) return f * p;
  return 10 * p;
}

/**
 * Path for a line in a viewBox of 100 × 100 (x evenly over the points, y from 0 at the bottom
 * to the scale at the top); null values break the line, nothing is drawn across a gap.
 */
export function linienPfad(werte: readonly (number | null)[], skala: number): string {
  const n = werte.length;
  let pfad = '';
  let offen = false;
  werte.forEach((v, i) => {
    if (v === null || !Number.isFinite(v)) {
      offen = false;
      return;
    }
    const x = n > 1 ? (i / (n - 1)) * 100 : 50;
    const y = 100 - (Math.min(v, skala) / skala) * 100;
    pfad += `${offen ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)} `;
    offen = true;
  });
  return pfad.trim();
}

/** „19 Uhr“ for the hour of a time in the zone. */
const stundeText = (ms: number, zone: string) => {
  const teil = new Intl.DateTimeFormat('de-DE', {
    hour: '2-digit',
    hourCycle: 'h23',
    timeZone: zone,
  })
    .formatToParts(ms)
    .find((p) => p.type === 'hour');
  return `${Number(teil?.value ?? 0)} Uhr`;
};

/** Five labels for a 24-hour axis ending now: start, every 6 hours, „jetzt“. */
export function achse24(endeMs: number, zone: string): string[] {
  const start = endeMs - 24 * 3600_000;
  return [0, 6, 12, 18].map((h) => stundeText(start + h * 3600_000, zone)).concat('jetzt');
}

const anteil = (wert: number | null, bandbreite: number | null) =>
  wert === null || !bandbreite
    ? null
    : Math.min(100, Math.max(0, Math.round((wert / bandbreite) * 100)));

function richtung(wert: number | null, bandbreite: number | null): [string, number | null] {
  if (wert === null) return ['–', null];
  const p = anteil(wert, bandbreite);
  return [p === null ? bitText(wert) : `${bitText(wert)} · ${deZahl(p)} %`, p];
}

export function wanDaten(
  folie: ZabbixFolie,
  live: Live | null,
  zone: string,
  jetzt: number,
): WanDaten {
  const q = live?.quellen[folie.quelle];
  const wan = q?.stand?.wan;
  const mehrere = (wan?.length ?? 0) > 1;
  let unten = 0;
  let leitungenGesamt = 0;
  let erhoeht = 0;
  const gruppen = (wan ?? []).map((f): WanGruppe => {
    const leitungen = f.leitungen.map((l): WanLeitungZeile => {
      leitungenGesamt++;
      const [ein, einProzent] = richtung(l.ein, l.bandbreite);
      const [aus, ausProzent] = richtung(l.aus, l.bandbreite);
      if (l.oben === false) unten++;
      const zustand: WanZustand = l.oben === null ? 'unbekannt' : l.oben ? 'gut' : 'aus';
      return {
        name: l.beschreibung ? `${l.beschreibung} (${l.name})` : l.name,
        zustand,
        wort: l.oben === null ? 'Keine Daten' : l.oben ? 'Oben' : 'Unten',
        ein: l.oben === false ? '–' : ein,
        aus: l.oben === false ? '–' : aus,
        einProzent: l.oben === false ? null : einProzent,
        ausProzent: l.oben === false ? null : ausProzent,
      };
    });
    const pruefungen = f.pruefungen.map((p): WanPruefungZeile => {
      const lebend = p.leitungen.filter((l) => l.lebt === true);
      const bekannt = p.leitungen.filter((l) => l.lebt !== null);
      if (bekannt.length === 0) {
        return { name: p.name, zustand: 'unbekannt', wort: 'Keine Daten', werte: '' };
      }
      if (lebend.length === 0) {
        return {
          name: p.name,
          zustand: 'aus',
          wort: 'Keine Antwort',
          werte: `auf ${p.leitungen.length === 1 ? 'der Leitung' : `allen ${p.leitungen.length} Leitungen`}`,
        };
      }
      // the best answering link carries the traffic
      const beste = [...lebend].sort((a, b) => (a.latenz ?? Infinity) - (b.latenz ?? Infinity))[0]!;
      const schlecht =
        (beste.latenz ?? 0) >= WAN_GRENZEN.latenz ||
        (beste.jitter ?? 0) >= WAN_GRENZEN.jitter ||
        (beste.verlust ?? 0) >= WAN_GRENZEN.verlust;
      if (schlecht) erhoeht++;
      const teile = [
        beste.latenz !== null ? `Latenz ${deZahl(beste.latenz)} ms` : null,
        beste.jitter !== null ? `Jitter ${deZahl(beste.jitter)} ms` : null,
        beste.verlust !== null ? `Verlust ${deZahl(beste.verlust)} %` : null,
      ].filter(Boolean);
      if (lebend.length < p.leitungen.length) {
        teile.push(`${lebend.length} von ${p.leitungen.length} Leitungen antworten`);
      }
      return {
        name: p.name,
        zustand: schlecht ? 'erhoeht' : 'gut',
        wort: schlecht ? 'Erhöht' : 'Gut',
        werte: teile.join(' · '),
      };
    });
    return {
      name: mehrere ? (f.standort ? `${f.name} · ${f.standort}` : f.name) : null,
      leitungen,
      pruefungen,
    };
  });
  const stand = q?.stand_am ? new Date(q.stand_am) : null;
  let hinweis: string | null = null;
  if (!wan || !stand) hinweis = 'Noch keine Zahlen von Zabbix.';
  else if (wan.length === 0) hinweis = 'Zabbix meldet keine Firewall mit SD-WAN-Prüfungen.';
  else if (jetzt - stand.getTime() > LIVE_ALT_MS) {
    hinweis = altHinweis(stand, live, zone, jetzt);
  }
  const teile =
    wan && wan.length > 0
      ? [
          unten === 0
            ? `Alle ${leitungenGesamt} Leitungen oben`
            : `${unten} von ${leitungenGesamt} Leitungen unten`,
          erhoeht === 0
            ? 'Qualität gut'
            : `${erhoeht} ${erhoeht === 1 ? 'Prüfung' : 'Prüfungen'} mit erhöhten Werten`,
        ]
      : [];
  return {
    titel: folie.titel ?? 'Internet und WAN',
    gruppen,
    zusammenfassung: teile.join(' · '),
    stand: stand && wan ? uhrzeit(stand, zone) : null,
    hinweis,
  };
}

// ---------- „Firewalls“ (0.117.0) ----------

/** From here a value counts as „hoch“ or „kritisch“ (percent). */
export const FIREWALL_GRENZEN = { hoch: 80, kritisch: 90 } as const;
/** Firewalls on the slide; problems first, the rest as „+N weitere“. */
export const FIREWALLS_SICHTBAR = 4;

export type Auslastung = 'normal' | 'hoch' | 'kritisch' | 'unbekannt';

export interface FirewallKarte {
  name: string;
  standort: string | null;
  zustand: 'ok' | 'problem' | 'unbekannt';
  grad: number | null;
  wort: string;
  werte: { name: string; text: string; prozent: number | null; stufe: Auslastung }[];
  angaben: string[];
  hinweis: string | null;
}

export interface FirewallsDaten {
  titel: string;
  karten: FirewallKarte[];
  weitere: number;
  zusammenfassung: string;
  stand: string | null;
  hinweis: string | null;
}

/** For „Läuft seit …“: „41 Tagen“, „1 Tag“, „2 Std. 10 Min.“, „5 Min.“. */
export function laufzeitText(s: number): string {
  const min = Math.floor(s / 60);
  if (min < 60) return `${min} Min.`;
  const std = Math.floor(min / 60);
  if (std < 24) return min % 60 ? `${std} Std. ${min % 60} Min.` : `${std} Std.`;
  const tage = Math.floor(std / 24);
  return tage === 1 ? '1 Tag' : `${deZahl(tage)} Tagen`;
}

function auslastung(name: string, p: number | null): FirewallKarte['werte'][number] {
  if (p === null) return { name, text: 'keine Daten', prozent: null, stufe: 'unbekannt' };
  const r = Math.round(p);
  const stufe: Auslastung =
    r >= FIREWALL_GRENZEN.kritisch ? 'kritisch' : r >= FIREWALL_GRENZEN.hoch ? 'hoch' : 'normal';
  return {
    name,
    text: stufe === 'normal' ? `${r} %` : `${r} % · ${stufe}`,
    prozent: r,
    stufe,
  };
}

export function firewallsDaten(
  folie: ZabbixFolie,
  live: Live | null,
  zone: string,
  jetzt: number,
): FirewallsDaten {
  const q = live?.quellen[folie.quelle];
  const fws = q?.stand?.firewalls;
  const stand = q?.stand_am ? new Date(q.stand_am) : null;
  const karten = (fws ?? []).map((f): FirewallKarte => {
    const angaben: string[] = [];
    if (f.laufzeit !== null) angaben.push(`Läuft seit ${laufzeitText(f.laufzeit)}`);
    if (f.ha) {
      const modus =
        f.ha.modus === 'einzeln'
          ? 'Ohne HA'
          : f.ha.modus === 'aktiv-aktiv'
            ? 'HA aktiv-aktiv'
            : f.ha.modus === 'aktiv-passiv'
              ? 'HA aktiv-passiv'
              : 'HA';
      const offen = f.ha.mitglieder - f.ha.synchron;
      angaben.push(
        f.ha.modus === 'einzeln' || f.ha.mitglieder === 0
          ? modus
          : offen === 0
            ? `${modus} · synchron`
            : `${modus} · ${offen} von ${f.ha.mitglieder} nicht synchron`,
      );
    }
    if (f.sitzungen !== null) angaben.push(`${deZahl(f.sitzungen)} Sitzungen`);
    const neu =
      f.laufzeit !== null && f.laufzeit < 86_400 && stand
        ? `Neu gestartet um ${uhrzeit(new Date(stand.getTime() - f.laufzeit * 1000), zone)} Uhr`
        : null;
    return {
      name: f.name,
      standort: f.standort,
      zustand: f.grad === null ? 'unbekannt' : f.grad < 0 ? 'ok' : 'problem',
      grad: f.grad,
      wort:
        f.grad === null
          ? 'Keine Daten'
          : f.grad < 0
            ? 'Kein Problem'
            : ZABBIX_SCHWEREGRADE[f.grad]!,
      werte: [
        auslastung('CPU', f.cpu),
        auslastung('Speicher', f.speicher),
        auslastung('Platte', f.platte),
      ],
      angaben,
      hinweis: neu,
    };
  });
  // problems first, then firewalls without data (may be down), then the rest
  const rang = (g: number | null) => (g === null ? -0.5 : g);
  karten.sort((a, b) => rang(b.grad) - rang(a.grad) || a.name.localeCompare(b.name, 'de'));
  let hinweis: string | null = null;
  if (!fws || !stand) hinweis = 'Noch keine Zahlen von Zabbix.';
  else if (fws.length === 0) hinweis = 'Zabbix meldet keine Firewall mit SNMP-Werten.';
  else if (jetzt - stand.getTime() > LIVE_ALT_MS) {
    hinweis = altHinweis(stand, live, zone, jetzt);
  }
  const probleme = karten.filter((k) => k.zustand === 'problem').length;
  const asynchron = (fws ?? []).filter((f) => f.ha && f.ha.mitglieder > f.ha.synchron).length;
  const teile =
    fws && fws.length > 0
      ? [
          `${fws.length} ${fws.length === 1 ? 'Firewall' : 'Firewalls'}`,
          probleme === 0 ? 'keine Probleme' : `${probleme} mit Problemen`,
          ...(asynchron ? [`${asynchron} HA nicht synchron`] : []),
        ]
      : [];
  return {
    titel: folie.titel ?? 'Firewalls',
    karten: karten.slice(0, FIREWALLS_SICHTBAR),
    weitere: Math.max(0, karten.length - FIREWALLS_SICHTBAR),
    zusammenfassung: teile.join(' · '),
    stand: stand && fws ? uhrzeit(stand, zone) : null,
    hinweis,
  };
}

// ---------- „WLAN“ (0.118.0, erweitert 0.121.0) ----------

/** Rows of the site table; more as „+N weitere Standorte“. */
export const WLAN_ZEILEN = { quer: 7, hoch: 12 } as const;

export type WlanZustand = 'ok' | 'hinweis' | 'problem' | 'unbekannt';

export interface WlanKachel {
  titel: string;
  wert: string;
  unter: string;
  zustand: WlanZustand;
}

export interface WlanZeile {
  name: string;
  zustand: WlanZustand;
  aps: string;
  geraete: string;
  verkehr: string;
  /** Most important finding, with „+N weitere“; „–“ without. */
  auffaellig: string;
}

export interface WlanDaten {
  titel: string;
  /** Empty = no figures yet. */
  kacheln: WlanKachel[];
  zeilen: WlanZeile[];
  /** Whether a traffic column is shown (old servers send none). */
  mitVerkehr: boolean;
  weitere: number;
  stand: string | null;
  hinweis: string | null;
  /** Below the table when there are few sites (0.125.0): devices over 24 hours, top 5 APs. */
  extra: WlanExtra | null;
}

export interface WlanExtra {
  /** Line of the devices (viewBox 100 × 100), empty without at least two points. */
  pfad: string;
  flaeche: string;
  skala: string;
  /** „Höchstwert 612 um 11:20“ or empty. */
  hoechst: string;
  jetzt: string;
  achse: string[];
  /** „Verlauf ab 14:05“ while not yet 24 hours are recorded, else empty. */
  ab: string;
  /** Summary of the line in words for screen readers. */
  text: string;
  top: { name: string; standort: string; geraete: string; verkehr: string }[];
}

/** Room for the extra block: at most this many sites in the table. */
export const WLAN_EXTRA_BIS = { quer: 3, hoch: 4 } as const;

type Auffaellig = NonNullable<
  NonNullable<
    NonNullable<Live['quellen'][string]['stand']>['wlan']
  >['standorte'][number]['auffaellig']
>[number];

/** „AP 2.14 unten“, „AP 1.03 lädt Firmware“, „AP 3.07 CPU 92 % · kritisch“. */
export function auffaelligText(a: Auffaellig): string {
  if (a.grund === 'unten') return `${a.name} unten`;
  if (a.grund === 'firmware') return `${a.name} lädt Firmware`;
  return `${a.name} ${a.art === 'speicher' ? 'Speicher' : 'CPU'} ${deZahl(a.wert ?? 0)} % · ${a.grund}`;
}

const WLAN_RANG: Record<WlanZustand, number> = { problem: 0, hinweis: 1, unbekannt: 2, ok: 3 };

export function wlanDaten(
  folie: ZabbixFolie,
  live: Live | null,
  hoch: boolean,
  zone: string,
  jetzt: number,
): WlanDaten {
  const q = live?.quellen[folie.quelle];
  const w = q?.stand?.wlan;
  const stand = q?.stand_am ? new Date(q.stand_am) : null;
  const unbekannt = w ? w.standorte.reduce((n, s) => n + s.unbekannt, 0) : 0;
  // exact even beyond the 30 names the server keeps
  const unten = w ? w.gesamt - w.online - unbekannt : 0;
  const mitVerkehr = !!w && w.ein != null;
  const kacheln: WlanKachel[] =
    w && w.gesamt > 0
      ? [
          {
            titel: 'Access Points online',
            wert: `${deZahl(w.online)} von ${deZahl(w.gesamt)}`,
            unter: [
              unten === 0
                ? 'Keiner unten'
                : `${unten} ${unten === 1 ? 'Access Point' : 'Access Points'} unten`,
              ...(unbekannt > 0 ? [`${unbekannt} ohne Daten`] : []),
            ].join(' · '),
            zustand: unten > 0 ? 'problem' : unbekannt > 0 ? 'unbekannt' : 'ok',
          },
          ...(w.geraete !== null
            ? [
                {
                  titel: 'Verbundene Geräte',
                  wert: deZahl(w.geraete),
                  unter:
                    w.online > 0
                      ? `Ø ${deZahl(Math.round(w.geraete / w.online))} je Access Point`
                      : '',
                  zustand: 'ok' as const,
                },
              ]
            : []),
          ...(mitVerkehr
            ? [
                {
                  titel: 'Datenverkehr',
                  wert: `↓ ${bitText(w.ein!)}`,
                  unter: w.aus != null ? `↑ ${bitText(w.aus)}` : '',
                  zustand: 'ok' as const,
                },
              ]
            : []),
        ]
      : [];
  const zeilen = (w?.standorte ?? []).map((s): WlanZeile => {
    const fehlen = s.gesamt - s.online - s.unbekannt;
    const l = s.auffaellig ?? [];
    const anzahl = s.auffaelligAnzahl ?? l.length;
    const erste = l[0];
    const zustand: WlanZustand =
      fehlen > 0 || erste?.grund === 'kritisch'
        ? 'problem'
        : erste
          ? 'hinweis'
          : s.unbekannt > 0
            ? 'unbekannt'
            : 'ok';
    return {
      name: s.name ?? 'Ohne Standort',
      zustand,
      aps:
        `${deZahl(s.online)} von ${deZahl(s.gesamt)}` +
        (s.unbekannt > 0 ? ` · ${s.unbekannt} ohne Daten` : ''),
      geraete: s.geraete === null ? '–' : deZahl(s.geraete),
      verkehr: s.ein == null ? '–' : bitText(s.ein),
      auffaellig: erste
        ? auffaelligText(erste) + (anzahl > 1 ? ` · +${anzahl - 1} weitere` : '')
        : '–',
    };
  });
  // sites with findings first, so they are never cut off
  zeilen.sort((a, b) => WLAN_RANG[a.zustand] - WLAN_RANG[b.zustand]);
  const n = WLAN_ZEILEN[hoch ? 'hoch' : 'quer'];
  let hinweis: string | null = null;
  if (!w || !stand) hinweis = 'Noch keine Zahlen von Zabbix.';
  else if (w.gesamt === 0) hinweis = 'Zabbix meldet keine Access Points.';
  else if (jetzt - stand.getTime() > LIVE_ALT_MS) {
    hinweis = altHinweis(stand, live, zone, jetzt);
  }
  return {
    titel: folie.titel ?? 'WLAN',
    kacheln,
    zeilen: w && w.gesamt > 0 ? zeilen.slice(0, n) : [],
    mitVerkehr,
    weitere: w && w.gesamt > 0 ? Math.max(0, zeilen.length - n) : 0,
    stand: stand && w ? uhrzeit(stand, zone) : null,
    hinweis,
    extra:
      w && w.gesamt > 0 && zeilen.length <= WLAN_EXTRA_BIS[hoch ? 'hoch' : 'quer']
        ? wlanExtra(w, jetzt, zone)
        : null,
  };
}

type WlanStandLive = NonNullable<NonNullable<Live['quellen'][string]['stand']>['wlan']>;

function wlanExtra(w: WlanStandLive, jetzt: number, zone: string): WlanExtra | null {
  const top = (w.top ?? []).map((t) => ({
    name: t.name,
    standort: t.standort ?? 'Ohne Standort',
    geraete: deZahl(t.geraete),
    verkehr: t.ein == null ? '–' : bitText(t.ein),
  }));
  const ende = jetzt;
  const start = ende - 24 * 3600_000;
  const punkte = (w.verlauf ?? []).filter(([t]) => t * 1000 >= start && t * 1000 <= ende + 60_000);
  if (top.length === 0 && punkte.length < 2) return null;
  // one slot per 5 minutes over 24 hours; empty slots break the line
  const slots: (number | null)[] = Array.from({ length: 289 }, () => null);
  for (const [t, g] of punkte) {
    const i = Math.round((t * 1000 - start) / 300_000);
    if (i >= 0 && i < slots.length) slots[i] = g;
  }
  // close gaps of one slot (a fetch a few seconds late)
  for (let i = 1; i < slots.length - 1; i++) {
    if (slots[i] === null && slots[i - 1] !== null && slots[i + 1] !== null) {
      slots[i] = (slots[i - 1]! + slots[i + 1]!) / 2;
    }
  }
  const max = Math.max(0, ...punkte.map(([, g]) => g));
  const skala = skalaWert(max * 1.05);
  const pfad = punkte.length >= 2 ? linienPfad(slots, skala) : '';
  const hoechstPunkt = punkte.reduce<[number, number] | null>(
    (b, p) => (!b || p[1] > b[1] ? p : b),
    null,
  );
  const erster = punkte[0];
  const letzter = punkte.at(-1);
  const hoechst = hoechstPunkt
    ? `Höchstwert ${deZahl(hoechstPunkt[1])} um ${uhrzeit(new Date(hoechstPunkt[0] * 1000), zone)}`
    : '';
  const ab =
    erster && erster[0] * 1000 > start + 30 * 60_000
      ? `Verlauf ab ${uhrzeit(new Date(erster[0] * 1000), zone)}`
      : '';
  return {
    pfad,
    // the area under the line, only over one unbroken stretch
    flaeche:
      pfad && !pfad.slice(1).includes('M')
        ? `${pfad} L${pfadEnde(pfad)} 100 L${pfadStart(pfad)} 100 Z`
        : '',
    skala: deZahl(skala),
    hoechst,
    jetzt: letzter ? `jetzt ${deZahl(letzter[1])}` : 'jetzt',
    achse: achse24(ende, zone),
    ab,
    text:
      punkte.length >= 2
        ? `Verbundene Geräte der letzten 24 Stunden. ${hoechst}${hoechst ? '. ' : ''}Jetzt ${deZahl(letzter![1])}.`
        : 'Noch kein Verlauf der verbundenen Geräte.',
    top,
  };
}

const pfadStart = (pfad: string) => pfad.slice(1).split(' ')[0];
const pfadEnde = (pfad: string) => pfad.split('L').at(-1)!.trim().split(' ')[0];

// ---------- „Host-Gruppen“ (0.119.0) ----------

export const GRUPPEN_ZEILEN = { quer: 10, hoch: 14 } as const;

export interface GruppenZeile {
  name: string;
  zustand: 'ok' | 'problem';
  /** Worst severity of the group, null without problem. */
  grad: number | null;
  zahl: string;
  wort: string;
}

export interface GruppenDaten {
  titel: string;
  zeilen: GruppenZeile[];
  weitere: number;
  zusammenfassung: string;
  stand: string | null;
  hinweis: string | null;
}

export function gruppenDaten(
  folie: ZabbixFolie,
  live: Live | null,
  hoch: boolean,
  zone: string,
  jetzt: number,
): GruppenDaten {
  const q = live?.quellen[folie.quelle];
  const alle = q?.stand?.gruppen;
  const stand = q?.stand_am ? new Date(q.stand_am) : null;
  const wahl = folie.gruppen;
  const gruppen = (alle ?? []).filter((g) => !wahl || wahl.includes(g.id));
  const fehlen = wahl && alle ? wahl.filter((id) => !alle.some((g) => g.id === id)).length : 0;
  const zeilen = gruppen.map((g): GruppenZeile => {
    const grad = g.schwere.reduce<number | null>((m, n, i) => (n > 0 ? i : m), null);
    const teile = g.schwere
      .map((n, i) => ({ n, i }))
      .filter((x) => x.n > 0)
      .reverse()
      .map((x) => `${ZABBIX_SCHWEREGRADE[x.i]} · ${deZahl(x.n)}`);
    return {
      name: g.name,
      zustand: grad === null ? 'ok' : 'problem',
      grad,
      zahl: `${deZahl(g.ok)} von ${deZahl(g.hosts)} ohne Problem`,
      wort: grad === null ? 'Kein Problem' : teile.join(', '),
    };
  });
  zeilen.sort((a, b) => (b.grad ?? -1) - (a.grad ?? -1) || a.name.localeCompare(b.name, 'de'));
  const n = GRUPPEN_ZEILEN[hoch ? 'hoch' : 'quer'];
  let hinweis: string | null = null;
  if (!alle || !stand) hinweis = 'Noch keine Zahlen von Zabbix.';
  else if (gruppen.length === 0) {
    hinweis = wahl
      ? 'Die gewählten Host-Gruppen gibt es in Zabbix nicht mehr oder sie haben keine überwachten Hosts.'
      : 'Zabbix meldet keine Host-Gruppen mit überwachten Hosts.';
  } else if (jetzt - stand.getTime() > LIVE_ALT_MS) {
    hinweis = altHinweis(stand, live, zone, jetzt);
  }
  const probleme = zeilen.filter((z) => z.zustand === 'problem').length;
  const teile =
    gruppen.length > 0
      ? [
          `${gruppen.length} ${gruppen.length === 1 ? 'Gruppe' : 'Gruppen'}`,
          probleme === 0 ? 'keine Probleme' : `${probleme} mit Problemen`,
          ...(fehlen ? [`${fehlen} gewählte ${fehlen === 1 ? 'fehlt' : 'fehlen'} in Zabbix`] : []),
        ]
      : [];
  return {
    titel: folie.titel ?? 'Host-Gruppen',
    zeilen: zeilen.slice(0, n),
    weitere: Math.max(0, zeilen.length - n),
    zusammenfassung: teile.join(' · '),
    stand: stand && alle ? uhrzeit(stand, zone) : null,
    hinweis,
  };
}

// ---------- „Engpässe“ (0.119.0) ----------

export interface EngpassSpalte {
  titel: string;
  zeilen: { host: string; text: string; prozent: number | null; stufe: Auslastung }[];
}

export interface EngpaesseDaten {
  titel: string;
  spalten: EngpassSpalte[];
  stand: string | null;
  hinweis: string | null;
}

export function engpaesseDaten(
  folie: ZabbixFolie,
  live: Live | null,
  zone: string,
  jetzt: number,
): EngpaesseDaten {
  const q = live?.quellen[folie.quelle];
  const e = q?.stand?.engpaesse?.[engpassSchluessel(folie.gruppen)];
  const stand = q?.stand_am ? new Date(q.stand_am) : null;
  const zeile = (host: string, wert: number) => {
    const a = auslastung('', wert);
    return { host, text: a.text, prozent: a.prozent, stufe: a.stufe };
  };
  const spalten: EngpassSpalte[] = e
    ? [
        { titel: 'CPU-Last', zeilen: e.cpu.map((z) => zeile(z.host, z.wert)) },
        { titel: 'Arbeitsspeicher', zeilen: e.speicher.map((z) => zeile(z.host, z.wert)) },
        {
          titel: 'Plattenplatz',
          zeilen: e.platte.map((z) => zeile(z.fs ? `${z.host} · ${z.fs}` : z.host, z.wert)),
        },
      ]
    : [];
  let hinweis: string | null = null;
  if (!e || !stand) hinweis = 'Noch keine Zahlen von Zabbix.';
  else if (spalten.every((s) => s.zeilen.length === 0)) {
    hinweis = 'Zabbix meldet keine Werte aus den Vorlagen für Linux und Windows.';
  } else if (jetzt - stand.getTime() > LIVE_ALT_MS) {
    hinweis = altHinweis(stand, live, zone, jetzt);
  }
  return {
    titel: folie.titel ?? 'Engpässe',
    spalten,
    stand: stand && e ? uhrzeit(stand, zone) : null,
    hinweis,
  };
}

// ---------- „Standort-Verbindungen“ (0.120.0) ----------

export const STANDORTE_ZEILEN = { quer: 12, hoch: 16 } as const;

export type VerbindungZustand = 'unten' | 'eingeschraenkt' | 'unbekannt' | 'oben';

export interface VerbindungZeile {
  name: string;
  zustand: VerbindungZustand;
  wort: string;
  zahl: string;
}

export type StundeZustand = 'oben' | 'eingeschraenkt' | 'unten' | 'unbekannt';

/** One connection with its last 7 days (0.133.0; 24 hours from a server before 0.133.0). */
export interface VerbindungKarte extends VerbindungZeile {
  /** 168 (or 24) hours, oldest first. */
  stunden: StundeZustand[];
  /** „keine“, „1 · 12 Min.“, „2 · zusammen 1 Std. 5 Min.“; empty without history. */
  unterbrechungen: string;
  stabil: boolean;
  /** The hours in words for screen readers. */
  stundenText: string;
  verkehr: {
    ein: string;
    aus: string;
    skala: string;
    pfadEin: string;
    pfadAus: string;
    text: string;
  } | null;
}

/** Up to 2 connections as large cards, 3 to 4 as compact rows, more as the list. */
export const STANDORTE_KARTEN_BIS = 2;
export const STANDORTE_KOMPAKT_BIS = 4;

export interface StandorteDaten {
  titel: string;
  /** „liste“ (0.120.0) or, with the history of 0.125.0 and few connections, cards. */
  ansicht: 'liste' | 'karten' | 'kompakt';
  karten: VerbindungKarte[];
  /** 24 hours: labels spread evenly („13 Uhr“ … „jetzt“). */
  achse: string[];
  /** 7 days (0.133.0): the cards show the week, labels sit under their day. */
  woche: Woche | null;
  zeilen: VerbindungZeile[];
  weitere: number;
  zusammenfassung: string;
  stand: string | null;
  hinweis: string | null;
}

const VERBINDUNG_RANG: Record<VerbindungZustand, number> = {
  unten: 0,
  eingeschraenkt: 1,
  unbekannt: 2,
  oben: 3,
};

/**
 * Pairs of sites from the tunnels of all firewalls: the target of a tunnel from the slide's
 * manual assignment, otherwise from its name. Both ends of a connection fall into one pair.
 */
export function standorteDaten(
  folie: ZabbixFolie,
  live: Live | null,
  hoch: boolean,
  zone: string,
  jetzt: number,
): StandorteDaten {
  const q = live?.quellen[folie.quelle];
  const st = q?.stand?.standorte;
  const stand = q?.stand_am ? new Date(q.stand_am) : null;
  const vonHand = new Map(
    (folie.zuordnung ?? []).map((z) => [`${z.firewall}|${z.tunnel}`, z.ziel]),
  );
  const paare = new Map<string, (boolean | null)[]>();
  type Tunnel = NonNullable<typeof st>['tunnel'][number];
  const paarTunnel = new Map<string, Tunnel[]>();
  let ohne = 0;
  for (const t of st?.tunnel ?? []) {
    const k = `${t.firewall}|${t.tunnel}`;
    if (vonHand.has(k) && vonHand.get(k) === null) continue;
    const ziel = vonHand.get(k) ?? tunnelZiel(t.tunnel, st!.orte, t.standort);
    if (!t.standort || !ziel || ziel === t.standort) {
      ohne++;
      continue;
    }
    const name = [t.standort, ziel].sort((a, b) => a.localeCompare(b, 'de')).join(' ↔ ');
    paare.set(name, [...(paare.get(name) ?? []), t.oben]);
    paarTunnel.set(name, [...(paarTunnel.get(name) ?? []), t]);
  }
  const zeilen = [...paare].map(([name, l]): VerbindungZeile => {
    const oben = l.filter((x) => x === true).length;
    const unten = l.filter((x) => x === false).length;
    const unbekannt = l.length - oben - unten;
    const zustand: VerbindungZustand =
      unten > 0 && oben === 0 && unbekannt === 0
        ? 'unten'
        : unten > 0
          ? 'eingeschraenkt'
          : unbekannt > 0
            ? 'unbekannt'
            : 'oben';
    return {
      name,
      zustand,
      wort: {
        unten: 'Unten',
        eingeschraenkt: 'Eingeschränkt',
        unbekannt: 'Keine Daten',
        oben: 'Oben',
      }[zustand],
      zahl:
        unbekannt === l.length
          ? `${l.length} Tunnel ohne Daten`
          : `${oben} von ${l.length} ${l.length === 1 ? 'Tunnel' : 'Tunneln'} oben` +
            (unbekannt > 0 ? ` · ${unbekannt} ohne Daten` : ''),
    };
  });
  zeilen.sort(
    (a, b) =>
      VERBINDUNG_RANG[a.zustand] - VERBINDUNG_RANG[b.zustand] || a.name.localeCompare(b.name, 'de'),
  );
  const n = STANDORTE_ZEILEN[hoch ? 'hoch' : 'quer'];
  let hinweis: string | null = null;
  if (!st || !stand) hinweis = 'Noch keine Zahlen von Zabbix.';
  else if (st.tunnel.length === 0) hinweis = 'Zabbix meldet keine VPN-Tunnel.';
  else if (zeilen.length === 0) {
    hinweis =
      'Keinem Tunnel ist ein Standort zugeordnet. Prüfe die Zuordnung der Folie und das Host-Tag „standort“ der Firewalls.';
  } else if (jetzt - stand.getTime() > LIVE_ALT_MS) {
    hinweis = altHinweis(stand, live, zone, jetzt);
  }
  const zahl = (z: VerbindungZustand) => zeilen.filter((x) => x.zustand === z).length;
  const teile =
    zeilen.length > 0
      ? [
          `${zeilen.length} ${zeilen.length === 1 ? 'Verbindung' : 'Verbindungen'}`,
          ...(zahl('unten') ? [`${zahl('unten')} unten`] : []),
          ...(zahl('eingeschraenkt') ? [`${zahl('eingeschraenkt')} eingeschränkt`] : []),
          ...(zahl('unten') + zahl('eingeschraenkt') === 0 ? ['keine Ausfälle'] : []),
          ...(ohne ? [`${ohne} Tunnel ohne Zuordnung`] : []),
        ]
      : [];
  const mitVerlauf = zeilen.some((z) => paarTunnel.get(z.name)!.some((t) => t.stunden || t.woche));
  // the week from a server with 0.133.0, else the 24 hours as before
  const wocheAbMs = st?.wocheAb ? Date.parse(st.wocheAb) : NaN;
  const mitWoche =
    Number.isFinite(wocheAbMs) &&
    zeilen.every((z) => paarTunnel.get(z.name)!.every((t) => !t.stunden || t.woche));
  const ansicht: StandorteDaten['ansicht'] =
    !mitVerlauf || zeilen.length === 0 || zeilen.length > STANDORTE_KOMPAKT_BIS
      ? 'liste'
      : zeilen.length <= STANDORTE_KARTEN_BIS
        ? 'karten'
        : 'kompakt';
  const schnitt = new Map((st?.schnittstellen ?? []).map((s) => [`${s.firewall}|${s.name}`, s]));
  const karten =
    ansicht === 'liste'
      ? []
      : zeilen.map((z) =>
          verbindungKarte(
            z,
            paarTunnel.get(z.name)!,
            schnitt,
            mitWoche ? { abMs: wocheAbMs, zone } : null,
          ),
        );
  return {
    titel: folie.titel ?? 'Standort-Verbindungen',
    ansicht,
    karten,
    achse: achse24(jetzt, zone),
    woche: mitWoche && karten.length > 0 ? wocheTage(wocheAbMs, 168, zone) : null,
    zeilen: zeilen.slice(0, n),
    weitere: Math.max(0, zeilen.length - n),
    zusammenfassung: teile.join(' · '),
    stand: stand && st ? uhrzeit(stand, zone) : null,
    hinweis,
  };
}

/** The week of the cards: where each day starts and its name under its middle. */
export interface Woche {
  /** Hours, 168. */
  stunden: number;
  /** Hour indexes at which a new day begins (local midnight), ascending. */
  grenzen: number[];
  /** Day names: text and middle of the day in % of the width (days under 8 hours unnamed). */
  tage: { text: string; mitte: number }[];
}

/**
 * Days of n hours from abMs in the zone: boundaries at local midnight, names in the middle,
 * the last day „Heute“ (0.133.0).
 */
export function wocheTage(abMs: number, stunden: number, zone: string): Woche {
  const stunde = new Intl.DateTimeFormat('de-DE', {
    hour: '2-digit',
    hourCycle: 'h23',
    timeZone: zone,
  });
  const tagName = new Intl.DateTimeFormat('de-DE', { weekday: 'short', timeZone: zone });
  const grenzen: number[] = [];
  for (let i = 1; i < stunden; i++) {
    const h = stunde.formatToParts(abMs + i * 3600_000).find((p) => p.type === 'hour');
    if (Number(h?.value) === 0) grenzen.push(i);
  }
  const kanten = [0, ...grenzen, stunden];
  const tage: Woche['tage'] = [];
  for (let k = 0; k < kanten.length - 1; k++) {
    const von = kanten[k]!;
    const bis = kanten[k + 1]!;
    if (bis - von < 8) continue;
    tage.push({
      // the day that ends now is „Heute“, so the same weekday a week ago is not confused with it
      text: bis === stunden ? 'Heute' : tagName.format(abMs + von * 3600_000).replace('.', ''),
      mitte: Math.round(((von + bis) / 2 / stunden) * 1000) / 10,
    });
  }
  return { stunden, grenzen, tage };
}

type StandorteLive = NonNullable<NonNullable<Live['quellen'][string]['stand']>['standorte']>;
type Schnittstelle = NonNullable<StandorteLive['schnittstellen']>[number];

/** „14 Min.“, „1 Std. 5 Min.“. */
function minutenText(min: number): string {
  if (min < 60) return `${min} Min.`;
  const h = Math.floor(min / 60);
  return `${h} Std.${min % 60 ? ` ${min % 60} Min.` : ''}`;
}

/** Disturbed runs of hours in words: „Mo 14 Uhr, 2 Std. unten“ (screen readers, 0.133.0). */
function ausfallLaeufe(stunden: StundeZustand[], abMs: number, zone: string): string[] {
  const wann = new Intl.DateTimeFormat('de-DE', {
    weekday: 'short',
    hour: '2-digit',
    hourCycle: 'h23',
    timeZone: zone,
  });
  const text = (ms: number) => {
    const t = wann.formatToParts(ms);
    const tag = t.find((p) => p.type === 'weekday')?.value.replace('.', '') ?? '';
    return `${tag} ${Number(t.find((p) => p.type === 'hour')?.value ?? 0)} Uhr`;
  };
  const raus: string[] = [];
  let i = 0;
  while (i < stunden.length) {
    if (stunden[i] !== 'unten' && stunden[i] !== 'eingeschraenkt') {
      i++;
      continue;
    }
    const von = i;
    let unten = false;
    while (i < stunden.length && (stunden[i] === 'unten' || stunden[i] === 'eingeschraenkt')) {
      if (stunden[i] === 'unten') unten = true;
      i++;
    }
    const dauer = i - von;
    raus.push(`${text(abMs + von * 3600_000)}, ${dauer} Std. ${unten ? 'unten' : 'eingeschränkt'}`);
  }
  return raus;
}

/**
 * The last 7 days (0.133.0) or 24 hours of a connection from its tunnels: an hour is „unten“ when every tunnel
 * with a value was down in it, „eingeschränkt“ when some were. Traffic from the tunnel
 * interfaces of one side only (the first site by name that has any), so nothing counts twice.
 */
export function verbindungKarte(
  z: VerbindungZeile,
  tunnel: StandorteLive['tunnel'],
  schnitt: Map<string, Schnittstelle>,
  woche: { abMs: number; zone: string } | null = null,
): VerbindungKarte {
  const n = woche ? 168 : 24;
  const reihe = (t: StandorteLive['tunnel'][number]) => (woche ? t.woche : t.stunden);
  const stunden: StundeZustand[] = [];
  const minuten: number[] = [];
  for (let h = 0; h < n; h++) {
    const m = tunnel.map((t) => reihe(t)?.[h]).filter((x): x is number => typeof x === 'number');
    if (m.length === 0) {
      stunden.push('unbekannt');
      minuten.push(0);
    } else if (m.every((x) => x > 0)) {
      stunden.push('unten');
      minuten.push(Math.max(...m));
    } else if (m.some((x) => x > 0)) {
      stunden.push('eingeschraenkt');
      minuten.push(Math.max(...m));
    } else {
      stunden.push('oben');
      minuten.push(0);
    }
  }
  let laeufe = 0;
  stunden.forEach((s, i) => {
    const gestoert = s === 'unten' || s === 'eingeschraenkt';
    const vorher = i > 0 && (stunden[i - 1] === 'unten' || stunden[i - 1] === 'eingeschraenkt');
    if (gestoert && !vorher) laeufe++;
  });
  const summe = minuten.reduce((a, b) => a + b, 0);
  const bekannt = stunden.some((s) => s !== 'unbekannt');
  const unterbrechungen = !bekannt
    ? ''
    : laeufe === 0
      ? 'keine'
      : `${laeufe} · ${laeufe > 1 ? 'zusammen ' : ''}${minutenText(Math.max(1, summe))}`;
  const wort: Record<StundeZustand, string> = {
    oben: 'oben',
    eingeschraenkt: 'eingeschränkt',
    unten: 'unten',
    unbekannt: 'ohne Daten',
  };
  const zeitraum = woche ? 'Letzte 7 Tage' : 'Letzte 24 Stunden';
  const stundenText = !bekannt
    ? 'Kein Verlauf'
    : laeufe === 0
      ? `${zeitraum}: durchgehend oben`
      : woche
        ? `${zeitraum}: ${ausfallLaeufe(stunden, woche.abMs, woche.zone).join(', ')}`
        : `${zeitraum}: ${stunden
            .map((s, i) =>
              s === 'unten' || s === 'eingeschraenkt' ? `Stunde ${i + 1} ${wort[s]}` : '',
            )
            .filter(Boolean)
            .join(', ')}`;
  // traffic: one side
  const seiten = [...new Set(tunnel.map((t) => t.standort ?? ''))].sort((a, b) =>
    a.localeCompare(b, 'de'),
  );
  let verkehr: VerbindungKarte['verkehr'] = null;
  for (const seite of seiten) {
    const ifs = [
      ...new Set(
        tunnel
          .filter((t) => (t.standort ?? '') === seite && t.schnittstelle)
          .map((t) => `${t.firewall}|${t.schnittstelle}`),
      ),
    ]
      .map((k) => schnitt.get(k))
      .filter((s): s is Schnittstelle => !!s);
    if (ifs.length === 0) continue;
    const summeVon = (l: (number | null)[]) =>
      l.every((x) => x === null) ? null : l.reduce<number>((a, b) => a + (b ?? 0), 0);
    const ein = summeVon(ifs.map((s) => s.ein));
    const aus = summeVon(ifs.map((s) => s.aus));
    const vEin = Array.from({ length: n }, (_, h) =>
      summeVon(ifs.map((s) => (woche ? s.wocheEin : s.verlaufEin)?.[h] ?? null)),
    );
    const vAus = Array.from({ length: n }, (_, h) =>
      summeVon(ifs.map((s) => (woche ? s.wocheAus : s.verlaufAus)?.[h] ?? null)),
    );
    const max = Math.max(0, ...[...vEin, ...vAus, ein, aus].filter((x): x is number => x !== null));
    const skala = skalaWert(max * 1.05);
    const hoechst = Math.max(0, ...vEin.filter((x): x is number => x !== null));
    verkehr = {
      ein: ein === null ? '–' : bitText(ein),
      aus: aus === null ? '–' : bitText(aus),
      skala: bitText(skala),
      pfadEin: linienPfad(vEin, skala),
      pfadAus: linienPfad(vAus, skala),
      text: `Datenverkehr der ${woche ? 'letzten 7 Tage' : 'letzten 24 Stunden'} bis ${bitText(skala)}: empfangen höchstens ${bitText(hoechst)}, jetzt ${ein === null ? 'ohne Wert' : bitText(ein)}`,
    };
    break;
  }
  return {
    ...z,
    stunden,
    unterbrechungen,
    stabil: laeufe === 0,
    stundenText,
    verkehr,
  };
}

// ---------- „Netzwerk“ (0.127.0) ----------

/** Sites in the table: as many as fit; the rest as „+N weitere Standorte“. */
export const NETZ_STANDORTE = { quer: 6, hoch: 8 } as const;

export interface NetzKachel {
  titel: string;
  wert: string;
  unter: string;
  zustand: WlanZustand;
}

export interface NetzStandortZeile {
  name: string;
  zustand: WlanZustand;
  geraete: string;
  /** „Switch 2.OG nicht erreichbar“; empty when all are reachable. */
  hinweis: string;
  /** „62 % · 10 Gbit/s“ or „–“. */
  uplink: string;
  prozent: number | null;
  stufe: Auslastung;
}

export interface NetzPortZeile {
  geraet: string;
  port: string;
  text: string;
  prozent: number;
  stufe: Auslastung;
}

export interface NetzDaten {
  titel: string;
  kacheln: NetzKachel[];
  standorte: NetzStandortZeile[];
  weitere: number;
  ports: NetzPortZeile[];
  /** „Fehler: Switch B Port 12 · Switch A Port 3, 7“ or „Keine Port-Fehler“. */
  fehler: string;
  stand: string | null;
  hinweis: string | null;
}

const stufeVon = (p: number): Auslastung =>
  Math.round(p) >= FIREWALL_GRENZEN.kritisch
    ? 'kritisch'
    : Math.round(p) >= FIREWALL_GRENZEN.hoch
      ? 'hoch'
      : 'normal';
const zustandVon = (s: Auslastung): WlanZustand =>
  s === 'kritisch' ? 'problem' : s === 'hoch' ? 'hinweis' : 'ok';
const prozentText = (p: number) => {
  const s = stufeVon(p);
  return s === 'normal' ? `${Math.round(p)} %` : `${Math.round(p)} % · ${s}`;
};

export function netzDaten(
  folie: ZabbixFolie,
  live: Live | null,
  hoch: boolean,
  zone: string,
  jetzt: number,
): NetzDaten {
  const q = live?.quellen[folie.quelle];
  const n = q?.stand?.netz?.[engpassSchluessel(folie.gruppen)];
  const stand = q?.stand_am ? new Date(q.stand_am) : null;
  const titel = folie.titel ?? 'Netzwerk';
  if (!n || !stand) {
    return {
      titel,
      kacheln: [],
      standorte: [],
      weitere: 0,
      ports: [],
      fehler: '',
      stand: null,
      hinweis: 'Noch keine Zahlen von Zabbix.',
    };
  }
  const unten = n.geraete - n.erreichbar;
  const uplinks = n.standorte.flatMap((s) => (s.uplink ? [s.uplink] : []));
  const hoechster = uplinks.sort((a, b) => b.prozent - a.prozent)[0];
  const kacheln: NetzKachel[] = [
    {
      titel: 'Geräte erreichbar',
      wert: `${deZahl(n.erreichbar)} von ${deZahl(n.geraete)}`,
      unter:
        unten > 0
          ? `${deZahl(unten)} ${unten === 1 ? 'Gerät' : 'Geräte'} nicht erreichbar`
          : n.ohneDaten > 0
            ? `${deZahl(n.ohneDaten)} ohne Daten`
            : 'alle erreichbar',
      zustand: unten > 0 ? 'problem' : n.ohneDaten > 0 ? 'unbekannt' : 'ok',
    },
    hoechster
      ? {
          titel: 'Höchster Uplink',
          wert: `${Math.round(hoechster.prozent)} %`,
          unter: `${hoechster.geraet} · ${hoechster.port}`,
          zustand: zustandVon(stufeVon(hoechster.prozent)),
        }
      : { titel: 'Höchster Uplink', wert: '–', unter: 'kein Uplink-Port', zustand: 'unbekannt' },
    {
      titel: 'Ports mit Fehlern',
      wert: deZahl(n.fehler.anzahl),
      unter: 'beim letzten Abruf',
      zustand: n.fehler.anzahl > 0 ? 'hinweis' : 'ok',
    },
    {
      titel: 'Ports in Betrieb',
      wert: deZahl(n.betrieb.oben),
      unter: n.betrieb.gesamt
        ? `von ${deZahl(n.betrieb.gesamt)} · ${Math.round((n.betrieb.oben / n.betrieb.gesamt) * 100)} %`
        : 'keine Daten',
      zustand: 'ok',
    },
  ];
  const max = hoch ? NETZ_STANDORTE.hoch : NETZ_STANDORTE.quer;
  const zeilen: NetzStandortZeile[] = n.standorte.map((s) => {
    const fehlen = s.geraete - s.erreichbar;
    const namen = s.unten.join(', ');
    const mehr = fehlen - s.unten.length;
    const stufe = s.uplink ? stufeVon(s.uplink.prozent) : 'unbekannt';
    return {
      name: s.name ?? 'Ohne Standort',
      zustand: fehlen > 0 ? 'problem' : s.uplink ? zustandVon(stufe) : 'ok',
      geraete: `${deZahl(s.erreichbar)} von ${deZahl(s.geraete)}`,
      hinweis: fehlen > 0 ? `${namen}${mehr > 0 ? ` +${mehr}` : ''} nicht erreichbar` : '',
      uplink: s.uplink ? `${prozentText(s.uplink.prozent)} · ${bitText(s.uplink.speed)}` : '–',
      prozent: s.uplink ? Math.round(s.uplink.prozent) : null,
      stufe,
    };
  });
  // errors grouped by device: „Switch A Port 3, 7“
  const jeGeraet = new Map<string, string[]>();
  for (const f of n.fehler.liste)
    jeGeraet.set(f.geraet, [...(jeGeraet.get(f.geraet) ?? []), f.port]);
  const rest = n.fehler.anzahl - n.fehler.liste.length;
  const fehler = n.fehler.anzahl
    ? `Fehler: ${[...jeGeraet].map(([g, p]) => `${g} ${p.join(', ')}`).join(' · ')}${rest > 0 ? ` · +${rest} weitere` : ''}`
    : 'Keine Port-Fehler';
  let hinweis: string | null = null;
  if (n.geraete === 0) hinweis = 'Zabbix meldet keine Hosts in den gewählten Gruppen.';
  else if (jetzt - stand.getTime() > LIVE_ALT_MS) {
    hinweis = altHinweis(stand, live, zone, jetzt);
  }
  return {
    titel,
    kacheln,
    standorte: zeilen.slice(0, max),
    weitere: Math.max(0, zeilen.length - max),
    ports: n.ports.map((p) => ({
      geraet: p.geraet,
      port: p.port,
      text: prozentText(p.prozent),
      prozent: Math.round(p.prozent),
      stufe: stufeVon(p.prozent),
    })),
    fehler,
    stand: uhrzeit(stand, zone),
    hinweis,
  };
}
