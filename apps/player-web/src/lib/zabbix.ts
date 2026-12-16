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
    hinweis = `Zahlen von ${uhrzeit(stand, zone)} Uhr – Zabbix ist gerade nicht erreichbar.`;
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
    hinweis = `Zahlen von ${uhrzeit(stand, zone)} Uhr – Zabbix ist gerade nicht erreichbar.`;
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
    hinweis = `Zahlen von ${uhrzeit(stand, zone)} Uhr – Zabbix ist gerade nicht erreichbar.`;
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
  else if (fws.length === 0)
    hinweis = 'Zabbix meldet keine Firewall mit der Vorlage „FortiGate by SNMP“.';
  else if (jetzt - stand.getTime() > LIVE_ALT_MS) {
    hinweis = `Zahlen von ${uhrzeit(stand, zone)} Uhr – Zabbix ist gerade nicht erreichbar.`;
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
}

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
    hinweis = `Zahlen von ${uhrzeit(stand, zone)} Uhr – Zabbix ist gerade nicht erreichbar.`;
  }
  return {
    titel: folie.titel ?? 'WLAN',
    kacheln,
    zeilen: w && w.gesamt > 0 ? zeilen.slice(0, n) : [],
    mitVerkehr,
    weitere: w && w.gesamt > 0 ? Math.max(0, zeilen.length - n) : 0,
    stand: stand && w ? uhrzeit(stand, zone) : null,
    hinweis,
  };
}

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
    hinweis = `Zahlen von ${uhrzeit(stand, zone)} Uhr – Zabbix ist gerade nicht erreichbar.`;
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
    hinweis = `Zahlen von ${uhrzeit(stand, zone)} Uhr – Zabbix ist gerade nicht erreichbar.`;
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

export interface StandorteDaten {
  titel: string;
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
    hinweis = `Zahlen von ${uhrzeit(stand, zone)} Uhr – Zabbix ist gerade nicht erreichbar.`;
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
  return {
    titel: folie.titel ?? 'Standort-Verbindungen',
    zeilen: zeilen.slice(0, n),
    weitere: Math.max(0, zeilen.length - n),
    zusammenfassung: teile.join(' · '),
    stand: stand && st ? uhrzeit(stand, zone) : null,
    hinweis,
  };
}
