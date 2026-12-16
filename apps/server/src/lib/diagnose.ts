// Helpers of the diagnosis page (spec 6.4): absolute values, signal quality, versions, the
// selftest result as a list.

import { geraetName, type GeraetStand } from '#lib/geraet.ts';

function teile(v: string): [number, number, number] | null {
  const m = /(\d+)\.(\d+)\.(\d+)$/.exec(v);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** a < b for versions „1.2.3“ (also at the end of „debian-13-1.2.3“); false if unknown. */
export function versionAelter(a: string | null, b: string | null): boolean {
  const x = a ? teile(a) : null;
  const y = b ? teile(b) : null;
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i]! < y[i]!;
  return false;
}

/** Release version at the end of the image name („debian-13-0.72.0“ → „0.72.0“). */
export function imageVersion(image: string | null): string | null {
  const t = image ? teile(image) : null;
  return t ? t.join('.') : null;
}

/** WLAN signal in words: good from −67 dBm, weak below the warning limit (−80 dBm). */
export function signalGuete(dbm: number | null, schwachUnter = -80): string | null {
  if (dbm === null) return null;
  if (dbm >= -67) return 'gut';
  return dbm < schwachUnter ? 'schwach' : 'mittel';
}

const gb = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 1 });

/**
 * „18,2 von 29,5 GB belegt (62 %)“ from the share in use and the free space (the agent
 * reports both, the size follows).
 */
export function speicherText(prozent: number | null, freiGb: number | null): string | null {
  if (prozent === null) return null;
  const p = Math.round(prozent);
  if (freiGb === null || prozent >= 100) return `${p} % belegt`;
  const gesamt = freiGb / (1 - prozent / 100);
  return `${gb(gesamt - freiGb)} von ${gb(gesamt)} GB belegt (${p} %)`;
}

/** „2,1 von 7,6 GB belegt (28 %)“ from the share in use and the size in MB (agent 0.79.0). */
export function ramText(prozent: number | null, gesamtMb: number | null): string | null {
  if (prozent === null) return null;
  const p = Math.round(prozent);
  if (gesamtMb === null) return `${p} % belegt`;
  const gesamt = gesamtMb / 1024;
  return `${gb((gesamt * prozent) / 100)} von ${gb(gesamt)} GB belegt (${p} %)`;
}

/** The selftest answer „✓ DNS ok · ✗ Keine Inhalte“ as a list; null for other text. */
export function selbsttestPunkte(meldung: string | null): { ok: boolean; text: string }[] | null {
  if (!meldung || !/^[✓✗] /.test(meldung)) return null;
  return meldung
    .split(' · ')
    .map((t) => t.trim())
    .filter((t) => /^[✓✗] /.test(t))
    .map((t) => ({ ok: t.startsWith('✓'), text: t.slice(2) }));
}

/** The agent answers commands it does not know with this text. */
export const UNBEKANNT = 'Unbekannter Befehl';

/** Mean and maximum of the non-empty values (null without values). */
export function mittelMax(
  werte: readonly (number | null)[],
): { mittel: number; max: number } | null {
  const w = werte.filter((x): x is number => x !== null && Number.isFinite(x));
  if (!w.length) return null;
  return { mittel: w.reduce((a, b) => a + b, 0) / w.length, max: Math.max(...w) };
}

/** One program of the process list. */
export interface ProzessZeile {
  name: string;
  anzahl: number;
  ramMb: number;
  cpu: number;
}

/** The answer „Chromium ×12: 1234 MB, 45 % · agent: 30 MB, 1 %“ as rows; null for other text. */
export function prozessZeilen(meldung: string | null): ProzessZeile[] | null {
  if (!meldung) return null;
  const zeilen: ProzessZeile[] = [];
  for (const teil of meldung.split(' · ')) {
    const m = /^(.+?)(?: ×(\d+))?: (\d+) MB, (\d+) %$/.exec(teil.trim());
    if (!m) return null;
    zeilen.push({ name: m[1]!, anzahl: Number(m[2] ?? 1), ramMb: Number(m[3]), cpu: Number(m[4]) });
  }
  return zeilen.length ? zeilen : null;
}

/** How the display can be controlled (heartbeat display.steuerung, agent 0.105.0). */
export interface Steuerung {
  art: 'mdc' | 'cec' | 'keine';
  modell: string | null;
  an: boolean | null;
  eingang: string | null;
  temperaturC: number | null;
  geprueft: string;
}

/** Row „Display-Steuerung“ of the diagnosis (System). */
export function steuerungZeile(s: Steuerung | null): {
  k: string;
  v: string;
  m: string;
  ton: string;
} {
  const k = 'Display-Steuerung';
  if (!s)
    return { k, v: 'noch nicht geprüft', m: 'mit „Display prüfen“ feststellen', ton: 'fehlt' };
  const zeit = new Intl.DateTimeFormat('de-DE', {
    day: 'numeric',
    month: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  }).format(new Date(s.geprueft));
  if (s.art === 'keine') {
    return { k, v: 'Keine', m: `weder RS232 (MDC) noch CEC · geprüft ${zeit}`, ton: '' };
  }
  const teile = [
    s.modell,
    s.an === null ? null : s.an ? 'an' : s.art === 'cec' ? 'im Standby' : 'aus',
    s.eingang ? `Eingang ${s.eingang}` : null,
    s.temperaturC === null ? null : `${s.temperaturC} °C`,
  ].filter(Boolean);
  return {
    k,
    v: s.art === 'mdc' ? 'RS232 (Samsung MDC)' : 'HDMI-CEC',
    m: [...teile, `geprüft ${zeit}`].join(' · '),
    ton: 'ok',
  };
}

/** Row „Secure Boot“ of the diagnosis (System, agent 0.106.0). */
export function secureBootZeile(s: 'an' | 'aus' | 'setup' | null | undefined): {
  k: string;
  v: string;
  m: string;
  ton: string;
} {
  const k = 'Secure Boot';
  if (s === 'an') return { k, v: 'An', m: 'startet nur signierte Software', ton: 'ok' };
  if (s === 'setup') {
    return {
      k,
      v: 'Setup-Modus',
      m: 'Schlüssel gelöscht, noch nicht eingetragen – mit einem signierten Image neu starten',
      ton: 'warn',
    };
  }
  if (s === 'aus') return { k, v: 'Aus', m: 'im BIOS einschalten (Handbuch: Einstieg 3)', ton: '' };
  return { k, v: 'noch nicht gemeldet', m: 'meldet der Agent ab 0.116.1', ton: 'fehlt' };
}

/** Row „Datenpartition“ of the diagnosis (stage 3b, agent 0.123.0). */
export function datenZeile(d: { verschluesselt: boolean; grund: string } | null | undefined): {
  k: string;
  v: string;
  m: string;
  ton: string;
} {
  const k = 'Datenpartition';
  if (!d) return { k, v: 'noch nicht gemeldet', m: 'meldet der Agent ab 0.123.0', ton: 'fehlt' };
  const fehler = d.grund.startsWith('fehler: ') ? d.grund.slice(8) : null;
  if (d.verschluesselt) {
    if (d.grund === 'neu-angelegt') {
      return {
        k,
        v: 'Verschlüsselt, neu angelegt',
        m: 'Der Schlüssel passte nicht mehr (z. B. Hauptplatine getauscht); das Gerät wurde neu eingerichtet',
        ton: 'warn',
      };
    }
    if (fehler) return { k, v: 'Verschlüsselt', m: `Fehler: ${fehler}`, ton: 'warn' };
    return { k, v: 'Verschlüsselt', m: 'Schlüssel im TPM, nur mit Secure Boot', ton: 'ok' };
  }
  const m: Record<string, string> = {
    'vor-0.123':
      'vor 0.123.0 eingerichtet – mit dem Installations-Stick neu installieren („Gerät behalten“)',
    'kein-tpm': 'kein TPM 2.0 gefunden – im BIOS einschalten (oft „PTT“ oder „fTPM“)',
    'secure-boot-aus':
      'Secure Boot ist aus – nach dem Einschalten verschlüsselt der Player beim nächsten Start',
  };
  return {
    k,
    v: 'Nicht verschlüsselt',
    m: fehler ? `Fehler: ${fehler}` : (m[d.grund] ?? 'Grund unbekannt'),
    ton: 'warn',
  };
}

/** Rows „Modell“ and „Ausstattung“ of the diagnosis (System › Gerät, agent 0.107.0). */
export function geraetZeilen(
  g: GeraetStand | null,
  ramGesamtMb: number | null = null,
): { k: string; v: string; m: string; ton: string }[] {
  if (!g) {
    return [
      { k: 'Modell', v: 'noch nicht gemeldet', m: 'meldet der Agent ab 0.107.0', ton: 'fehlt' },
    ];
  }
  const datum = g.biosDatum ? g.biosDatum.split('-').reverse().join('.') : null;
  const bios = g.bios ? `BIOS ${g.bios}${datum ? ` vom ${datum}` : ''}` : '';
  const ram = g.ramMb ?? ramGesamtMb;
  const gb = (mb: number) => `${Math.round(mb / 1024).toLocaleString('de-DE')} GB`;
  const ausstattung = [
    g.cpu ?? '',
    ram ? `${gb(ram)} RAM` : '',
    g.ssdGb ? `${g.ssdGb.toLocaleString('de-DE')} GB SSD` : '',
  ].filter(Boolean);
  return [
    {
      k: 'Modell',
      v: geraetName(g) ?? 'unbekannt',
      m: [g.version ? `Version ${g.version}` : '', g.board ? `Board ${g.board}` : '', bios]
        .filter(Boolean)
        .join(' · '),
      ton: '',
    },
    ...(ausstattung.length
      ? [{ k: 'Ausstattung', v: ausstattung[0]!, m: ausstattung.slice(1).join(' · '), ton: '' }]
      : []),
  ];
}

/** Row „Eingang am Display“ (System, 0.110.0): the input to keep and the last correction. */
export function eingangZeile(
  soll: string | null,
  korrektur: {
    zeit: string;
    art: 'an' | 'standby' | 'eingang';
    eingang: string | null;
    vorher: string | null;
  } | null,
  rs232: boolean,
): { k: string; v: string; m: string; ton: string } {
  const k = 'Eingang am Display';
  const v = soll === null ? 'wird übernommen' : soll === 'nicht' ? 'nicht korrigiert' : soll;
  const teile: string[] = [];
  if (!rs232) teile.push('nur mit RS232 (Samsung MDC)');
  else if (soll === null) teile.push('beim nächsten „Display prüfen“');
  else if (soll !== 'nicht') teile.push('alle 5 Minuten geprüft');
  if (korrektur) {
    const zeit = new Intl.DateTimeFormat('de-DE', {
      day: 'numeric',
      month: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Europe/Berlin',
    }).format(new Date(korrektur.zeit));
    teile.push(
      korrektur.art === 'eingang'
        ? `zuletzt ${korrektur.vorher ?? '?'} auf ${korrektur.eingang ?? '?'} gestellt (${zeit})`
        : korrektur.art === 'an'
          ? `zuletzt eingeschaltet (${zeit})`
          : `zuletzt in den Standby geschaltet (${zeit})`,
    );
  }
  return { k, v, m: teile.join(' · '), ton: '' };
}
