// Foot strip of a playlist (from 0.88.0): stands under all slides and stays during the
// change. Pure functions; the player works them out itself, also offline.
import {
  fussTextPruefen,
  type Folie,
  type FussFormat,
  type Fussleiste,
  type FussText,
  type Manifest,
} from '@infobildschirme/manifest';
import { seitenProduktionen } from './seite.ts';
import { kommende, teile } from './vorlagen.ts';

export interface FussVorstellung {
  /** „Heute 19:00“, „Morgen 18:00“, „Fr 18.12. 18:00“ */
  wann: string;
  titel: string;
  ort: string | null;
}

/** What the current slide already shows: its productions and whether it lists today. */
export interface FolienBezug {
  produktionen: readonly string[];
  /** The slide lists today's performances (block „Heute“/„Woche“, „Heute“, „Monat“). */
  heute: boolean;
}

export function folienBezug(folie: Folie | undefined): FolienBezug {
  if (!folie) return { produktionen: [], heute: false };
  if (folie.art === 'seite') {
    return {
      produktionen: seitenProduktionen(folie.zonen),
      heute: folie.zonen.some(
        (z) => z.art === 'baustein' && (z.baustein === 'heute' || z.baustein === 'woche'),
      ),
    };
  }
  if (folie.art === 'vorlage') {
    if (folie.vorlage === 'fokus') {
      return { produktionen: folie.produktion ? [folie.produktion] : [], heute: false };
    }
    return { produktionen: [], heute: folie.vorlage === 'heute' || folie.vorlage === 'monat' };
  }
  return { produktionen: [], heute: false };
}

const tagIso = (d: Date, zone: string) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(d);

/**
 * Next performance for the foot strip – never empty while something is coming: today's next,
 * otherwise the next one after today. Left out: productions the slide shows already, and
 * today's performances when the slide lists today. Null only without any coming performance.
 */
export function fussVorstellung(
  m: Manifest,
  jetzt: Date,
  bezug: FolienBezug = { produktionen: [], heute: false },
): FussVorstellung | null {
  const zone = m.bildschirm.zeitzone;
  const heute = tagIso(jetzt, zone);
  const morgen = tagIso(new Date(jetzt.getTime() + 86_400_000), zone);
  const produktionen = new Map((m.spielplan?.produktionen ?? []).map((p) => [p.id, p]));
  for (const t of kommende(m, jetzt)) {
    const p = produktionen.get(t.produktion);
    if (!p || bezug.produktionen.includes(t.produktion)) continue;
    const tag = tagIso(new Date(t.beginn), zone);
    if (bezug.heute && tag === heute) continue;
    const w = teile(new Date(t.beginn), zone);
    const vor = tag === heute ? 'Heute' : tag === morgen ? 'Morgen' : `${w.wochentag} ${w.datum}`;
    return { wann: `${vor} ${w.uhrzeit}`, titel: p.titel, ort: t.spielstaette };
  }
  return null;
}

// ---- Texts of the foot strip (from 0.89.0) ----

/** Texts still valid on `heute` (local date, inclusive „bis“). */
export function aktiveTexte(texte: readonly FussText[] | undefined, heute: string): FussText[] {
  return (texte ?? []).filter((t) => t.bis === null || t.bis >= heute);
}

/** Local date of a moment, YYYY-MM-DD. */
export function lokalesDatum(d: Date, zone: string): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(d);
}

export interface TextJetzt {
  text: FussText;
  /** Position among the changing texts (from 0) and their number; 1 for an important one. */
  nr: number;
  von: number;
  /** Seconds since this text came (for a running text: where it stands). */
  seit_s: number;
  wichtig: boolean;
}

/**
 * Which text shows now – the same on every screen: an important one stands still; the others
 * change by the clock in fixed slots of `takt_s` (a running text keeps as many slots as it
 * needs to run once). Null without texts.
 */
export function textJetzt(
  fuss: Fussleiste,
  jetzt: Date,
  zone: string,
  format: FussFormat,
): TextJetzt | null {
  const texte = aktiveTexte(fuss.texte, lokalesDatum(jetzt, zone));
  const wichtig = texte.find((t) => t.wichtig);
  if (wichtig) return { text: wichtig, nr: 0, von: 1, seit_s: 0, wichtig: true };
  if (texte.length === 0) return null;
  const takt = fuss.takt_s ?? 10;
  const ganz = fuss.aufteilung === 'ganz';
  const slots = texte.map((t) => {
    const p = fussTextPruefen(t, { format, ganz, lauftext: fuss.lauftext === true });
    return p.art === 'lauf' ? Math.ceil(p.laufzeit_s / takt) * takt : takt;
  });
  const summe = slots.reduce((a, b) => a + b, 0);
  let pos = (jetzt.getTime() % (summe * 1000)) / 1000;
  for (const [nr, s] of slots.entries()) {
    if (pos < s) return { text: texte[nr]!, nr, von: texte.length, seit_s: pos, wichtig: false };
    pos -= s;
  }
  return null;
}
