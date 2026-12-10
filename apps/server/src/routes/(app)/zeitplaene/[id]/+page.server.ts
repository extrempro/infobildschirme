import { error } from '@sveltejs/kit';
import { istDatum, istUhrzeit, nachDatum, ortszeit, tagesVerlauf } from '@infobildschirme/schedule';
import { z } from 'zod';
import { mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import {
  EBENE_TEXT,
  fenster,
  gruppenPlan,
  pruefen,
  woche,
  wochenStart,
  WOCHEN_VORAUS,
  ZEITZONE,
  zeitreise,
  zeitpunkt,
} from '#lib/server/zeitplan-ansicht.ts';
import { playerWebPfad } from '#lib/server/vorschau.ts';
import type { PageServerLoad } from './$types';

// Week view, check and time travel of a group (spec 9.1).
export const load: PageServerLoad = async ({ locals, params, url }) => {
  const a = requireRight(locals, 'inhalte');
  if (!z.uuid().safeParse(params.id).success) error(404, 'Diese Gruppe gibt es nicht.');
  const { heute, ende } = fenster();
  const erste = wochenStart(heute);
  const letzte = nachDatum(erste, (WOCHEN_VORAUS - 1) * 7);
  const gewuenscht = url.searchParams.get('woche');
  const montag =
    gewuenscht && istDatum(gewuenscht)
      ? [erste, wochenStart(gewuenscht), letzte].sort()[1]!
      : erste;

  const jetzt = ortszeit(new Date(), ZEITZONE);
  const jetztZeit = `${String(Math.floor(jetzt.minute / 60)).padStart(2, '0')}:${String(jetzt.minute % 60).padStart(2, '0')}`;
  const rDatum = url.searchParams.get('datum');
  const rZeit = url.searchParams.get('uhrzeit');
  const reiseDatum =
    rDatum && istDatum(rDatum) && rDatum >= heute && rDatum <= ende ? rDatum : null;
  const reiseZeit = rZeit && istUhrzeit(rZeit) ? rZeit : null;
  const reiseFehler =
    (rDatum !== null && reiseDatum === null) || (rZeit !== null && reiseZeit === null)
      ? `Wähle ein Datum von heute bis in ${WOCHEN_VORAUS} Wochen und eine Uhrzeit.`
      : null;

  const gp = await mitInhaltsKontext(a, (c) => gruppenPlan(c, params.id, heute, ende));
  if (!gp) error(404, 'Diese Gruppe gibt es nicht.');
  const fGewuenscht = url.searchParams.get('format');
  const format =
    fGewuenscht === 'quer' || fGewuenscht === 'hoch'
      ? fGewuenscht
      : (gp.bildschirme[0]?.ausrichtung ?? 'quer');
  const tage = [];
  for (let d = heute; d <= ende; d = nachDatum(d)) tage.push(tagesVerlauf(gp.plan, d));

  return {
    gruppe: gp.gruppe,
    bildschirme: gp.bildschirme,
    montag,
    vorher: montag > erste ? nachDatum(montag, -7) : null,
    nachher: montag < letzte ? nachDatum(montag, 7) : null,
    heute,
    ende,
    woche: woche(gp, montag),
    hinweise: pruefen(gp, tage),
    ebenen: EBENE_TEXT,
    vorschau: playerWebPfad() !== null,
    reise: {
      datum: reiseDatum ?? heute,
      uhrzeit: reiseZeit ?? jetztZeit,
      format,
      zeitpunkt: zeitpunkt(reiseDatum ?? heute, reiseZeit ?? jetztZeit).toISOString(),
      ergebnis:
        reiseDatum && reiseZeit
          ? zeitreise(gp, reiseDatum, reiseZeit)
          : zeitreise(gp, heute, jetztZeit),
      gewaehlt: !!(reiseDatum && reiseZeit),
      fehler: reiseFehler,
    },
  };
};
