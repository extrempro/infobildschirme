// Form parsing of the schedule pages (spec 9.1): entries, shutdown time, exceptions.
// Shared by the group page and the exceptions page (from 0.64.0).
import { istUhrzeit, type Abschaltzeit, type Wochentag } from '@infobildschirme/schedule';
import { z } from 'zod';
import { tageAusFormular } from '../tage.ts';
import type { EintragOhneGruppe, EintragZeile } from './inhalte.ts';

const uhrzeit = (meldung: string) => z.string().refine(istUhrzeit, meldung);

export function issue(err: z.ZodError) {
  const i = err.issues[0];
  return { feld: String(i?.path[0] ?? ''), fehler: i?.message ?? 'Eingabe prüfen.' };
}

// ---------------------------------------------------------------- Entries

const playlist = { playlist: z.uuid('Wähle eine Playlist.') };
const zeiten = {
  von: uhrzeit('Gib den Beginn als Uhrzeit ein, z. B. 07:00.'),
  bis: uhrzeit('Gib das Ende als Uhrzeit ein, z. B. 22:00.'),
};
export const eintragSchema = z.discriminatedUnion(
  'art',
  [
    z.object({ art: z.literal('fest'), ...playlist, ...zeiten }),
    z.object({ art: z.literal('spielplan'), ...playlist }),
    z.object({
      art: z.literal('sonder'),
      ...playlist,
      datum: z.iso.date('Gib das Datum ein, z. B. 24.12.'),
      ...zeiten,
    }),
  ],
  { error: 'Wähle, wann der Eintrag läuft.' },
);

/** The fields of the entry form as sent, to fill it in again. */
export interface EintragWerte {
  art: 'fest' | 'spielplan' | 'sonder';
  playlist: string;
  tage_wahl: string;
  tage: number[];
  von: string;
  bis: string;
  datum: string;
  /** „Bei Vorstellung“: venues whose performances count (from 0.73.0). */
  spielstaetten: string[];
}

/** Venues ticked in a form (field `spielstaette`), trimmed, without doubles. */
export function orteAusFormular(f: FormData | URLSearchParams, name = 'spielstaette'): string[] {
  return [
    ...new Set(
      f
        .getAll(name)
        .map((x) => String(x).trim())
        .filter((x) => x !== '' && x.length <= 200),
    ),
  ].slice(0, 50);
}

const ARTEN = ['fest', 'spielplan', 'sonder'] as const;

export function eintragWerte(f: FormData | URLSearchParams): EintragWerte {
  const art = String(f.get('art') ?? 'fest');
  return {
    art: (ARTEN as readonly string[]).includes(art) ? (art as EintragWerte['art']) : 'fest',
    playlist: String(f.get('playlist') ?? ''),
    tage_wahl: String(f.get('tage_wahl') ?? 'taeglich'),
    tage: f
      .getAll('tag')
      .map(Number)
      .filter((t) => Number.isInteger(t) && t >= 1 && t <= 7),
    von: String(f.get('von') ?? ''),
    bis: String(f.get('bis') ?? ''),
    datum: String(f.get('datum') ?? ''),
    spielstaetten: orteAusFormular(f),
  };
}

/** Values of an existing entry for the edit form. */
export function werteAusEintrag(e: EintragZeile): EintragWerte {
  const tage = [...(e.tage ?? [])].sort();
  const k = tage.join(',');
  return {
    art: e.art,
    playlist: e.playlist_id,
    tage_wahl:
      k === '1,2,3,4,5,6,7'
        ? 'taeglich'
        : k === '1,2,3,4,5'
          ? 'mofr'
          : k === '6,7'
            ? 'saso'
            : tage.length > 0
              ? 'einzeln'
              : 'taeglich',
    tage,
    von: e.von === '24:00' ? '00:00' : (e.von ?? ''),
    bis: e.bis === '24:00' ? '00:00' : (e.bis ?? ''),
    datum: e.datum ?? '',
    spielstaetten: e.spielstaetten ?? [],
  };
}

export type EintragGeprueft =
  { ok: true; eintrag: EintragOhneGruppe } | { ok: false; feld: string; fehler: string };

/** Checks the entry form (without the group). */
export function eintragPruefen(f: FormData | URLSearchParams): EintragGeprueft {
  const raw = Object.fromEntries(f);
  // Without a choice (form without script) the entry has fixed times.
  const parsed = eintragSchema.safeParse({ art: 'fest', ...raw });
  if (!parsed.success) return { ok: false, ...issue(parsed.error) };
  const fd = f instanceof FormData ? f : alsFormData(f);
  const tage = tageAusFormular(fd);
  if ('fehler' in tage) return { ok: false, feld: 'tage', fehler: tage.fehler };
  const orte = orteAusFormular(f);
  if (parsed.data.art === 'spielplan' && orte.length === 0) {
    return { ok: false, feld: 'spielstaette', fehler: 'Wähle mindestens eine Spielstätte.' };
  }
  return { ok: true, eintrag: ohneGruppe(parsed.data, tage, orte) };
}

function alsFormData(p: URLSearchParams): FormData {
  const fd = new FormData();
  for (const [k, v] of p) fd.append(k, v);
  return fd;
}

function ohneGruppe(
  d: z.infer<typeof eintragSchema>,
  tage: Wochentag[],
  spielstaetten: string[],
): EintragOhneGruppe {
  const ids = { playlistId: d.playlist };
  if (d.art === 'spielplan') return { ...ids, art: 'spielplan', tage, spielstaetten };
  if (d.art === 'sonder') return { ...ids, art: 'sonder', datum: d.datum, von: d.von, bis: d.bis };
  return { ...ids, art: 'fest', tage, von: d.von, bis: d.bis };
}

/** An entry as a row (for the preview), without saving it. */
export function alsZeile(
  id: string,
  gruppeId: string,
  playlistName: string,
  e: EintragOhneGruppe,
): EintragZeile {
  const art = e.art ?? 'fest';
  const z = e as {
    von?: string;
    bis?: string;
    datum?: string;
    tage?: Wochentag[];
    spielstaetten?: string[];
  };
  const bis = z.bis === '00:00' && art === 'sonder' ? '24:00' : (z.bis ?? null);
  return {
    id,
    gruppe_id: gruppeId,
    playlist_id: e.playlistId,
    playlist: playlistName,
    art,
    tage: art === 'sonder' ? null : (z.tage ?? [1, 2, 3, 4, 5, 6, 7]),
    von: art === 'spielplan' ? null : (z.von ?? null),
    bis: art === 'spielplan' ? null : bis,
    datum: art === 'sonder' ? (z.datum ?? null) : null,
    gueltig_ab: null,
    gueltig_bis: null,
    spielstaetten: art === 'spielplan' ? (z.spielstaetten ?? []) : [],
  };
}

// ---------------------------------------------------------------- Shutdown time

export type AbschaltErgebnis =
  { ok: true; abschaltzeit: Abschaltzeit | null } | { ok: false; feld: string; fehler: string };

/** „Keine Abschaltzeit“ ignores the hidden fields (explicit choice since 0.58.0). */
export function abschaltPruefen(f: FormData): AbschaltErgebnis {
  const modus = String(f.get('modus') ?? '');
  const aus_ab = String(f.get('aus_ab') ?? '');
  const an_um = String(f.get('an_um') ?? '');
  const wochenende = modus === 'keine' ? null : f.get('wochenende');
  const verlaengern = modus === 'keine' ? null : f.get('verlaengern');
  const leer = modus === 'keine' || (aus_ab === '' && an_um === '');
  if (modus === 'zeit' && aus_ab === '' && an_um === '') {
    return {
      ok: false,
      feld: 'aus_ab',
      fehler: 'Gib die Uhrzeiten ein oder wähle „Keine Abschaltzeit“.',
    };
  }
  if (!leer && (!istUhrzeit(aus_ab) || !istUhrzeit(an_um))) {
    return {
      ok: false,
      feld: istUhrzeit(aus_ab) ? 'an_um' : 'aus_ab',
      fehler: 'Gib beide Uhrzeiten ein oder lass beide leer (keine Abschaltzeit).',
    };
  }
  if (leer && (wochenende || verlaengern)) {
    return {
      ok: false,
      feld: 'aus_ab',
      fehler: wochenende
        ? 'Für „Am Wochenende aus“ gib auch die Uhrzeiten für die Nacht ein.'
        : 'Für „Bei Vorstellungen an“ gib auch die Uhrzeiten der Abschaltzeit ein.',
    };
  }
  // „Bei Vorstellungen an“ names its venues (from 0.73.0).
  const orte = verlaengern ? orteAusFormular(f, 'abschalt_spielstaette') : [];
  if (!leer && verlaengern && orte.length === 0) {
    return {
      ok: false,
      feld: 'abschalt_spielstaette',
      fehler: 'Wähle für „Bei Vorstellungen an“ mindestens eine Spielstätte.',
    };
  }
  return {
    ok: true,
    abschaltzeit: leer
      ? null
      : {
          aus_ab,
          an_um,
          wochenende: wochenende === 'on',
          verlaengern: verlaengern === 'on',
          ...(verlaengern === 'on' ? { spielstaetten: orte } : {}),
        },
  };
}

// ---------------------------------------------------------------- Exceptions

export const ausnahmeSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Gib einen Namen ein, z. B. „Heiligabend“.')
      .max(80, 'Der Name hat höchstens 80 Zeichen.'),
    ziel: z.string().min(1, 'Wähle, für wen die Ausnahme gilt.'),
    von: z.iso.date('Gib den ersten Tag ein.'),
    bis: z.iso.date('Gib den letzten Tag ein.'),
    wirkung: z.enum(['wochenplan', 'rueckfall', 'aus'], 'Wähle, was an diesen Tagen gilt.'),
  })
  .refine((d) => d.von <= d.bis, { path: ['bis'], message: 'Das Ende liegt vor dem Beginn.' });

/** Target „bereich:<id>“ (all groups) or „gruppe:<id>“. */
export function ziel(roh: string): { bereichId: string; gruppeId: string | null } | null {
  const [art, id] = roh.split(':');
  if (!z.uuid().safeParse(id).success) return null;
  return art === 'bereich'
    ? { bereichId: id!, gruppeId: null }
    : art === 'gruppe'
      ? { bereichId: '', gruppeId: id! }
      : null;
}
