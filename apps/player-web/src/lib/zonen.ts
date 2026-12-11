// Contents of the side and foot zone (spec 7.3), from the Spielplan snapshot of the manifest.
// Pure functions: the player works them out each minute, also offline.
import type { Manifest } from '@infobildschirme/manifest';
import { kommende, teile } from './vorlagen.ts';

/** Context key: the foot zone shows the web address, templates leave theirs out. */
export const WEB_IM_FUSS = Symbol('web-im-fuss');

export interface ZonenTermin {
  id: string;
  uhrzeit: string;
  titel: string;
  ort: string | null;
}

export interface ZonenTag {
  /** „Heute“, „Morgen“, „Sa 13.12.“ */
  tag: string;
  termine: ZonenTermin[];
}

/** Days shown in „Nächste Vorstellungen der Woche“ (today and the six after). */
export const WOCHE_TAGE = 7;

const iso = (d: Date, zone: string) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(d);

function termine(m: Manifest, jetzt: Date): (ZonenTermin & { tag: string; b: Date })[] {
  const zone = m.bildschirm.zeitzone;
  const titel = new Map((m.spielplan?.produktionen ?? []).map((p) => [p.id, p.titel]));
  return kommende(m, jetzt).flatMap((t) => {
    const name = titel.get(t.produktion);
    if (!name) return [];
    const b = new Date(t.beginn);
    return [
      {
        id: t.id,
        uhrzeit: teile(b, zone).uhrzeit,
        titel: name,
        ort: t.spielstaette,
        tag: iso(b, zone),
        b,
      },
    ];
  });
}

/** Performances of today that have not started yet. */
export function heuteListe(m: Manifest, jetzt: Date): ZonenTermin[] {
  const heute = iso(jetzt, m.bildschirm.zeitzone);
  return termine(m, jetzt)
    .filter((t) => t.tag === heute)
    .map(({ id, uhrzeit, titel, ort }) => ({ id, uhrzeit, titel, ort }));
}

/** The next performance today, or null. */
export function naechsteVorstellung(m: Manifest, jetzt: Date): ZonenTermin | null {
  return heuteListe(m, jetzt)[0] ?? null;
}

/** Performances of the next seven days, by day (days without any are left out). */
export function wocheListe(m: Manifest, jetzt: Date): ZonenTag[] {
  const zone = m.bildschirm.zeitzone;
  // Calendar days from today's date (no clock arithmetic across summer time).
  const [j, mo, d] = iso(jetzt, zone).split('-').map(Number) as [number, number, number];
  const tage = Array.from({ length: WOCHE_TAGE }, (_, i) =>
    new Date(Date.UTC(j, mo - 1, d + i)).toISOString().slice(0, 10),
  );
  const ergebnis: ZonenTag[] = [];
  for (const t of termine(m, jetzt)) {
    const i = tage.indexOf(t.tag);
    if (i < 0) continue;
    const name =
      i === 0
        ? 'Heute'
        : i === 1
          ? 'Morgen'
          : `${teile(t.b, zone).wochentag} ${teile(t.b, zone).datum}`;
    const letzter = ergebnis[ergebnis.length - 1];
    const eintrag = { id: t.id, uhrzeit: t.uhrzeit, titel: t.titel, ort: t.ort };
    if (letzter?.tag === name) letzter.termine.push(eintrag);
    else ergebnis.push({ tag: name, termine: [eintrag] });
  }
  return ergebnis;
}
