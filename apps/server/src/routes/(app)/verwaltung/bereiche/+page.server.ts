import { mitKontext, requireRight } from '#lib/server/guard.ts';
import { FUNKTION_TEXT, listBereiche } from '#lib/server/bereiche.ts';
import { ROLLEN_NAMEN, type Rolle } from '#lib/server/auth/rights.ts';
import type { PageServerLoad } from './$types';

// Verwaltung › Bereiche (from 0.61.0): areas with their functions, screens and sign-in groups.
export const load: PageServerLoad = async ({ locals, url }) => {
  const a = requireRight(locals, 'verwaltung');
  const liste = await mitKontext(a, (c) => listBereiche(c));
  const archiv = url.searchParams.get('stand') === 'archiviert';
  return {
    archiv,
    aktiv: liste.filter((b) => !b.archiviert_am).length,
    archiviert: liste.filter((b) => b.archiviert_am).length,
    bereiche: liste
      .filter((b) => (archiv ? b.archiviert_am : !b.archiviert_am))
      .map((b) => ({
        id: b.id,
        kuerzel: b.kuerzel,
        name: b.name,
        funktionen: b.funktionen.map((f) => FUNKTION_TEXT[f].name),
        bildschirme: b.bildschirme,
        gruppen: b.gruppen,
        anmeldung: [...new Set(b.anmeldung.map((x) => ROLLEN_NAMEN[x.rolle as Rolle] ?? x.rolle))],
        anmeldungZahl: b.anmeldung.length,
        archiviert_am: b.archiviert_am,
      })),
  };
};
