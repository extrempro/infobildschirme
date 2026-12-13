import { playlistVersionHinweise } from '#lib/server/flotte.ts';
import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { handelnd, mitInhaltsKontext, requireRight, type Angemeldet } from '#lib/server/guard.ts';
import {
  addFolie,
  AUSRICHTUNGEN,
  DAUER_MAX_S,
  DAUER_MIN_S,
  deletePlaylist,
  folienOrdnen,
  FolienFehler,
  folienVerschieben,
  getPlaylist,
  InhaltFehler,
  type FolieZeile,
  listMedien,
  medienKuerzel,
  playlistKuerzel,
  removeFolie,
  updatePlaylist,
} from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import { inhaltText, listFussleisten, setPlaylistFussleiste } from '#lib/server/fussleisten.ts';
import { VORLAGEN } from '#lib/server/vorlagen.ts';
import { addSeite, listSeiten, RASTER_TEXT, seitenKuerzel } from '#lib/server/seiten.ts';
import { vorlagenHinweise, vorlagenZeilen } from '#lib/server/vorlagen-pruefung.ts';
import type { RequestEvent } from '@sveltejs/kit';
import { FOKUS_FRIST_TAGE } from '#lib/server/jobs/auftraege.ts';
import { mitnutzungDerPlaylist, tageText } from '#lib/server/mitnutzung.ts';
import { umzugAktion, umzugDaten } from '#lib/server/umzug-seite.ts';
import type { Actions, PageServerLoad } from './$types';

function vorlageName(f: FolieZeile): string {
  if (f.vorlage === 'auswahl') {
    const e = f.einstellungen;
    const teile = [
      ...(Array.isArray(e.spielstaetten) ? e.spielstaetten : []),
      ...(Array.isArray(e.sparten) ? e.sparten : []),
    ].filter((x): x is string => typeof x === 'string');
    const n = typeof e.anzahl === 'number' ? e.anzahl : 10;
    return `${VORLAGEN.auswahl}: bis zu ${n} · ${teile.length ? teile.join(', ') : 'alle'} · ${typeof e.tage === 'number' ? e.tage : 30} Tage`;
  }
  if (f.vorlage === 'monat') return `${VORLAGEN.monat} (Dauer je Seite)`;
  if (f.vorlage === 'hinweis') {
    const t = f.einstellungen.titel;
    return `Hinweis: ${typeof t === 'string' ? t : ''}`;
  }
  return `${VORLAGEN.fokus}: ${f.produktion ?? 'Produktion fehlt'}`;
}

const tagFmt = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'numeric',
  year: 'numeric',
  timeZone: 'Europe/Berlin',
});

/** Warnings at a "Fokus" slide; the player skips or shows less. */
function vorlageHinweise(f: FolieZeile): string[] {
  if (f.vorlage !== 'fokus') return [];
  const weg = f.ohne_termine_seit
    ? `Wird am ${tagFmt.format(new Date(f.ohne_termine_seit.getTime() + (FOKUS_FRIST_TAGE + 1) * 864e5))} automatisch entfernt, wenn bis dahin keine Termine kommen.`
    : null;
  return [...vorlageHinweiseOhne(f), ...(weg ? [weg] : [])];
}

function vorlageHinweiseOhne(f: FolieZeile): string[] {
  if (f.produktion === null) {
    return ['Die Produktion ist nicht mehr im Spielplan. Die Folie wird übersprungen.'];
  }
  const h: string[] = [];
  if (f.produktion_termine === 0) {
    h.push(
      f.einstellungen.leer === 'zeigen'
        ? 'Keine kommenden Termine. Die Folie erscheint ohne Termine.'
        : 'Keine kommenden Termine. Die Folie wird übersprungen.',
    );
  }
  if (f.einstellungen.bild !== false && !f.produktion_bild) {
    h.push('Kein Bild aus der API. Die Folie erscheint ohne Bild.');
  }
  return h;
}

function id(params: { id: string }): string {
  if (!z.uuid().safeParse(params.id).success) error(404, 'Diese Playlist gibt es nicht.');
  return params.id;
}

export const load: PageServerLoad = async ({ locals, params }) => {
  const a = requireRight(locals, 'inhalte');
  const { p, medien, seiten, gruppenHinweise, versionHinweise, mitnutzung, fussleisten } =
    await mitInhaltsKontext(a, async (c) => ({
      p: await getPlaylist(c, id(params)),
      fussleisten: await listFussleisten(c),
      medien: await listMedien(c),
      seiten: await listSeiten(c),
      gruppenHinweise: vorlagenHinweise(await vorlagenZeilen(c, [params.id])),
      versionHinweise: await playlistVersionHinweise(c, id(params)),
      mitnutzung: await mitnutzungDerPlaylist(c, id(params)),
    }));
  if (!p) error(404, 'Diese Playlist gibt es nicht.');
  return {
    umzug: await umzugDaten(a, 'playlist', p.id, p.bereich_id),
    // foot strips of the playlist's area (from 0.88.0)
    fussleisten: fussleisten
      .filter((f) => f.bereich_id === p.bereich_id)
      .map((f) => ({ id: f.id, name: f.name, plaetze: inhaltText(f) })),
    playlist: {
      id: p.id,
      kuerzel: playlistKuerzel(p.nummer),
      name: p.name,
      ausrichtung: p.ausrichtung,
      bereich: p.bereich,
      hinweise: p.hinweise,
      fussleiste: p.fussleiste_id,
      fussleistePruefen: p.fussleiste_pruefen,
      dauer_ms: p.dauer_ms,
      folien: p.folienliste.map((f) => ({
        id: f.id,
        art: f.art,
        dauer_ms: f.dauer_ms ?? f.video_dauer_ms,
        // pages keep their duration on the page itself
        einstellbar: f.art !== 'video' && f.art !== 'seite',
        medium_id: f.medium_id,
        seite_id: f.seite_id,
        medium:
          f.art === 'vorlage'
            ? vorlageName(f)
            : f.art === 'seite'
              ? (f.seite ?? '')
              : (f.medium ?? ''),
        medium_kuerzel:
          f.art === 'seite' && f.seite_nummer !== null
            ? `${seitenKuerzel(f.seite_nummer)} · ${RASTER_TEXT[f.seite_raster as keyof typeof RASTER_TEXT] ?? ''}`
            : f.medium_nummer === null
              ? null
              : medienKuerzel(f.medium_nummer),
        // Templates are always ready; media until processed.
        status: f.status ?? 'fertig',
        vorschau: f.vorschau,
        querformat: f.querformat,
        hochformat: f.hochformat,
        vorlage: f.vorlage,
        hinweise: [
          ...vorlageHinweise(f),
          // Per group, unless the slide has no upcoming dates at all (said above).
          ...(f.produktion_termine === 0
            ? []
            : gruppenHinweise.filter((h) => h.folie_id === f.id).map((h) => h.text)),
        ],
      })),
      eintraege: p.eintraege,
    },
    // functions of the playlist's area (from 0.61.0): only these can be added
    funktionen: a.zugriff.bereiche.find((b) => b.id === p.bereich_id)?.funktionen ?? [],
    // screens of other areas on which this playlist also runs (from 0.61.0)
    mitnutzung: mitnutzung.map((m) => ({
      ...m,
      text: `${tageText(m.tage)} ${m.von}–${m.bis}, jede ${m.haeufigkeit}. Folie`,
    })),
    gruppenHinweise: gruppenHinweise.filter((h) => h.folie_id === null).map((h) => h.text),
    versionHinweise,
    medien: medien
      .filter((m) => m.bereich_id === p.bereich_id && m.status !== 'fehler')
      .map((m) => ({
        id: m.id,
        name: m.name,
        kuerzel: medienKuerzel(m.nummer),
        art: m.art,
        status: m.status,
        vorschau: m.vorschau,
        quer: m.querformat,
        hoch: m.hochformat,
        dauer_ms: m.dauer_ms,
      })),
    dauerGrenzen: { min: DAUER_MIN_S, max: DAUER_MAX_S },
    seiten: seiten
      .filter((s) => s.bereich_id === p.bereich_id)
      .map((s) => ({
        id: s.id,
        name: s.name,
        kuerzel: seitenKuerzel(s.nummer),
        raster: RASTER_TEXT[s.raster],
      })),
  };
};

const folie = z.uuid('Diese Folie gibt es nicht.');

async function aktion(
  event: RequestEvent<{ id: string }>,
  fn: (a: Angemeldet, form: FormData) => Promise<string | void>,
) {
  const a = requireRight(event.locals, 'inhalte');
  const form = await event.request.formData();
  try {
    const toast = await fn(a, form);
    return toast ? { toast } : { ok: true };
  } catch (err) {
    if (err instanceof InhaltFehler) {
      return fail(400, {
        feld: String(form.get('_feld') ?? ''),
        folie: err instanceof FolienFehler ? err.folie : String(form.get('folie') ?? ''),
        fehler: err.message,
      });
    }
    if (err instanceof z.ZodError) {
      return fail(400, {
        feld: '',
        folie: '',
        fehler: err.issues[0]?.message ?? 'Eingabe prüfen.',
      });
    }
    throw err;
  }
}

export const actions: Actions = {
  speichern: (event) =>
    aktion(event, async (a, form) => {
      const d = z
        .object({
          name: z.string().trim().min(1, 'Gib einen Namen ein.').max(80, 'Der Name ist zu lang.'),
          ausrichtung: z.enum(AUSRICHTUNGEN, 'Wähle eine Ausrichtung.'),
        })
        .parse(Object.fromEntries(form));
      // the box exists only with the function „Hinweise“ (from 0.76.0)
      const hinweise = form.has('hinweise_feld') ? form.get('hinweise') === 'on' : undefined;
      // the foot strip (from 0.88.0): empty = none
      const fuss = form.has('fussleiste_feld') ? String(form.get('fussleiste') ?? '') : undefined;
      if (fuss) z.uuid('Wähle eine Fußleiste.').parse(fuss);
      await mitInhaltsKontext(a, async (c) => {
        await updatePlaylist(c, id(event.params), { ...d, hinweise }, handelnd(a), clientIp(event));
        if (fuss !== undefined) {
          await setPlaylistFussleiste(
            c,
            id(event.params),
            fuss || null,
            handelnd(a),
            clientIp(event),
          );
        }
      });
      return 'Gespeichert.';
    }),

  fussleiste_passt: (event) =>
    aktion(event, async (a) => {
      await mitInhaltsKontext(a, async (c) => {
        const p = await getPlaylist(c, id(event.params));
        if (p) {
          await setPlaylistFussleiste(c, p.id, p.fussleiste_id, handelnd(a), clientIp(event));
        }
      });
      return 'Fußleiste bestätigt.';
    }),

  // Media and pages, several at once, at the end or after a slide (from 0.91.0).
  hinzufuegen: (event) =>
    aktion(event, async (a, form) => {
      // in the order they were picked: „medium:<id>“ or „seite:<id>“
      const auswahl = form.getAll('neu').map((x) => {
        const [art, wert] = String(x).split(':');
        return {
          art: z.enum(['medium', 'seite'], 'Wähle ein Medium oder eine Seite.').parse(art),
          id: z.uuid('Wähle ein Medium oder eine Seite.').parse(wert),
        };
      });
      if (auswahl.length === 0) {
        throw new InhaltFehler('Wähle mindestens ein Medium oder eine Seite.');
      }
      if (auswahl.length > 50) throw new InhaltFehler('Höchstens 50 auf einmal.');
      const nach = z.coerce.number().int().min(-1).catch(-1).parse(form.get('nach'));
      const n = await mitInhaltsKontext(a, async (c) => {
        const neue: string[] = [];
        for (const x of auswahl) {
          const neu =
            x.art === 'medium'
              ? await addFolie(c, id(event.params), x.id, handelnd(a), clientIp(event))
              : await addSeite(c, id(event.params), x.id, handelnd(a), clientIp(event));
          neue.push(neu.id);
        }
        if (nach >= 0) await folienVerschieben(c, id(event.params), neue, nach);
        return neue.length;
      });
      return n === 1 ? 'Folie hinzugefügt.' : `${n} Folien hinzugefügt.`;
    }),

  // Order and display times together (from 0.91.0: one „Speichern“).
  ordnen: (event) =>
    aktion(event, async (a, form) => {
      const reihenfolge = String(form.get('reihenfolge') ?? '')
        .split(',')
        .filter(Boolean)
        .map((x) => folie.parse(x));
      const dauern = new Map<string, number>();
      for (const [k, v] of form) {
        if (k.startsWith('dauer_')) dauern.set(folie.parse(k.slice(6)), Number(v));
      }
      const r = await mitInhaltsKontext(a, (c) =>
        folienOrdnen(c, id(event.params), reihenfolge, dauern, handelnd(a), clientIp(event)),
      );
      return r.geaendert ? 'Reihenfolge und Dauer gespeichert.' : 'Nichts geändert.';
    }),

  // One or several slides (selection); the page asks first.
  entfernen: (event) =>
    aktion(event, async (a, form) => {
      const folien = form.getAll('folie').map((x) => folie.parse(x));
      if (folien.length === 0) throw new InhaltFehler('Wähle mindestens eine Folie.');
      await mitInhaltsKontext(a, async (c) => {
        for (const f of folien) {
          await removeFolie(c, id(event.params), f, handelnd(a), clientIp(event));
        }
      });
      return folien.length === 1 ? 'Folie entfernt.' : `${folien.length} Folien entfernt.`;
    }),

  loeschen: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    try {
      await mitInhaltsKontext(a, (c) =>
        deletePlaylist(c, id(event.params), handelnd(a), clientIp(event)),
      );
    } catch (err) {
      if (err instanceof InhaltFehler)
        return fail(400, { feld: '', folie: '', fehler: err.message });
      throw err;
    }
    redirect(303, '/inhalte/playlists?geloescht=1');
  },
  // In anderen Bereich (from 0.75.0, IT only)
  bereichKopieren: (event) => umzugAktion(event, 'playlist', id(event.params), 'kopieren'),
  bereichVerschieben: (event) => umzugAktion(event, 'playlist', id(event.params), 'verschieben'),
};
