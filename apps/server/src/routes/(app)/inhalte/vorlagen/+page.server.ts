// Page „Inhalte › Vorlagen“ (spec 7.4, decision 12/2026): every template with the real player
// UI, paged through all productions, with hints, and „In Playlist übernehmen“.
import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { inhaltsBereiche } from '#lib/server/auth/rights.ts';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import { addVorlage, InhaltFehler, listPlaylists } from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import { sparten, spielstaetten } from '#lib/server/spielplan/lesen.ts';
import {
  auswahlBlaetter,
  fokusBlaetter,
  konfigText,
  vorschauZiele,
  type Blatt,
  type Konfig,
} from '#lib/server/vorlagen-vorschau.ts';
import {
  AUSWAHL_MAX,
  AUSWAHL_TAGE,
  ausFormular,
  TERMINE_ALLE,
  VORLAGEN,
  type VorlageArt,
} from '#lib/server/vorlagen.ts';
import type { Actions, PageServerLoad } from './$types';

const BESCHREIBUNG: Record<VorlageArt, string> = {
  fokus: 'Eine Produktion mit Bild, Team, Besetzung und den nächsten Terminen.',
  auswahl:
    'Die nächsten Produktionen je Bildschirm, automatisch nach Spielstätte, Sparte und Zeitraum.',
  heute: 'Die Vorstellungen von heute als Liste, für eine Spielstätte oder alle.',
  monat: 'Alle Vorstellungen bis zum Monatsende in Spalten, mit Preisen; blättert seitenweise.',
};

const ja = (url: URL, n: string) =>
  url.searchParams.has('e') ? url.searchParams.get(n) === '1' : url.searchParams.get(n) !== '0';

function zahl(text: string | null, erlaubt: (n: number) => boolean, vorgabe: number): number {
  const n = Number(text);
  return text !== null && Number.isInteger(n) && erlaubt(n) ? n : vorgabe;
}

export const load: PageServerLoad = async ({ locals, url }) => {
  const a = requireRight(locals, 'inhalte');
  const q = url.searchParams;
  const v = q.get('v');
  const art: VorlageArt = v === 'auswahl' || v === 'heute' || v === 'monat' ? v : 'fokus';
  const format = q.get('f') === 'hoch' ? 'hoch' : 'quer';
  const termine = zahl(q.get('t'), (n) => (n >= 0 && n <= 5) || n === TERMINE_ALLE, TERMINE_ALLE);
  const bild = ja(url, 'b');
  const besetzung = ja(url, 's');
  const nurHinweise = q.get('nur') === '1';
  const auswahl = {
    spielstaetten: q
      .getAll('so')
      .filter((x) => x.length <= 200)
      .slice(0, 50),
    sparten: q
      .getAll('sp')
      .filter((x) => x.length <= 200)
      .slice(0, 50),
    anzahl: zahl(q.get('n'), (n) => n >= 1 && n <= AUSWAHL_MAX, 10),
    tage: zahl(q.get('d'), (n) => (AUSWAHL_TAGE as readonly number[]).includes(n), 30),
  };
  const ort = (q.get('o') ?? '').slice(0, 200);

  const d = await mitInhaltsKontext(a, async (c) => {
    const ziele = await vorschauZiele(c, inhaltsBereiche(a.zugriff));
    const gewaehlt = q.get('z');
    const ziel =
      ziele.find((x) => x.id === gewaehlt) ??
      ziele.find((x) => x.art === 'bereich' && x.anzeigegruppen.length > 0) ??
      ziele[0] ??
      null;
    let liste: Blatt[] = [];
    if (ziel && art === 'fokus') liste = await fokusBlaetter(c, ziel);
    if (ziel && art === 'auswahl') {
      liste = await auswahlBlaetter(c, ziel, { ...auswahl, termine, bild, besetzung });
    }
    return {
      ziele,
      ziel,
      liste,
      orte: await spielstaetten(c),
      sparten: await sparten(c),
      playlists: ziel
        ? (await listPlaylists(c)).filter((p) => p.bereich_id === ziel.bereich_id)
        : [],
    };
  });

  const liste = nurHinweise ? d.liste.filter((b) => b.hinweise.length > 0) : d.liste;
  const gesucht = q.get('p');
  const index = Math.max(
    0,
    liste.findIndex((b) => b.id === gesucht),
  );
  const blatt = liste[index] ?? null;
  let konfig: Konfig | null = null;
  if (art === 'heute') konfig = { v: 'heute', o: ort === '' ? null : ort };
  else if (art === 'monat') konfig = { v: 'monat' };
  else if (blatt) konfig = { v: 'fokus', p: blatt.id, t: termine, b: bild, s: besetzung };

  /** Address of this page with other values (paging, auto-advance). */
  const mit = (werte: Record<string, string | null>) => {
    const u = new URLSearchParams(q);
    for (const [k, v] of Object.entries(werte)) {
      if (v === null) u.delete(k);
      else u.set(k, v);
    }
    return `/inhalte/vorlagen?${u.toString()}`;
  };
  const nach = (i: number) => (liste.length > 0 ? liste[(i + liste.length) % liste.length]! : null);
  return {
    vorlagen: (Object.keys(VORLAGEN) as VorlageArt[]).map((v) => ({
      art: v,
      name: VORLAGEN[v],
      beschreibung: BESCHREIBUNG[v],
      href: mit({ v, p: null }),
    })),
    art,
    name: VORLAGEN[art],
    format,
    werte: { termine, bild, besetzung, nurHinweise, auswahl, ort },
    ziele: d.ziele.map((x) => ({
      id: x.id,
      name: x.art === 'bereich' ? `${x.bereich}: alle Gruppen` : `${x.bereich}: ${x.name}`,
      ohneAnzeigegruppen: x.anzeigegruppen.length === 0,
    })),
    ziel: d.ziel ? { id: d.ziel.id, ohneAnzeigegruppen: d.ziel.anzeigegruppen.length === 0 } : null,
    liste: liste.map((b) => ({ id: b.id, titel: b.titel, untertitel: b.untertitel })),
    anzahlGesamt: d.liste.length,
    index,
    blatt,
    zurueck: liste.length > 1 ? mit({ p: nach(index - 1)!.id }) : null,
    weiter: liste.length > 1 ? mit({ p: nach(index + 1)!.id }) : null,
    rahmen:
      d.ziel && konfig
        ? `/vorschau/vorlage/${d.ziel.id}/${format}/${konfigText(konfig)}/index.html`
        : null,
    orte: d.orte,
    sparten: d.sparten,
    auswahlTage: AUSWAHL_TAGE,
    auswahlMax: AUSWAHL_MAX,
    termineAlle: TERMINE_ALLE,
    playlists: d.playlists.map((p) => ({ id: p.id, name: p.name })),
  };
};

export const actions: Actions = {
  uebernehmen: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const form = await event.request.formData();
    const art = z.enum(['fokus', 'auswahl', 'heute', 'monat']).safeParse(form.get('art'));
    if (!art.success) error(400, 'Unbekannte Vorlage.');
    const playlist = z.uuid().safeParse(form.get('playlist'));
    if (!playlist.success) return fail(400, { fehler: 'Wähle eine Playlist.' });
    try {
      const e = ausFormular(art.data, form);
      await mitInhaltsKontext(a, (c) =>
        addVorlage(c, playlist.data, e, handelnd(a), clientIp(event)),
      );
    } catch (err) {
      if (err instanceof z.ZodError) {
        return fail(400, { fehler: err.issues[0]?.message ?? 'Die Einstellungen sind ungültig.' });
      }
      if (err instanceof InhaltFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    redirect(303, `/inhalte/playlists/${playlist.data}?vorlage=neu`);
  },
};
