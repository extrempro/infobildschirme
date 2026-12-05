import { rolleText } from '#lib/server/auth/rights.ts';
import { mitKontext, requireRight } from '#lib/server/guard.ts';
import { listBenutzer, listStandorte, listZuweisungen } from '#lib/server/verwaltung.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'verwaltung');
  return mitKontext(a, async (c) => {
    // One connection runs one query at a time (transaction with context).
    const benutzer = await listBenutzer(c);
    const zuweisungen = await listZuweisungen(c);
    const standorte = await listStandorte(c);
    const jetzt = Date.now();
    return {
      benutzer: benutzer.map((b) => ({
        id: b.id,
        anzeigename: b.anzeigename,
        email: b.email,
        art: b.art,
        letzteAnmeldung: b.letzte_anmeldung,
        status: !b.aktiv
          ? 'Deaktiviert'
          : b.gesperrt_bis && b.gesperrt_bis.getTime() > jetzt
            ? 'Gesperrt'
            : b.eingerichtet
              ? 'Aktiv'
              : 'Eingeladen',
        rollen: zuweisungen
          .filter((z) => z.benutzer_id === b.id)
          .map((z) => rolleText(z, a.zugriff.bereiche, standorte)),
      })),
    };
  });
};
