import { bereicheMit, darf, nurSchmal, ROLLEN_NAMEN } from '#lib/server/auth/rights.ts';
import { buildNav } from '#lib/nav.ts';
import { mitKontext, requireLogin } from '#lib/server/guard.ts';
import { aktiveKurz } from '#lib/server/notfall.ts';
import { APP_VERSION } from '#lib/server/version.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
  const a = requireLogin(locals);
  const { sitzung, zugriff } = a;
  const rollen = [...new Set(zugriff.rollen.map((r) => ROLLEN_NAMEN[r.rolle]))];
  const ansicht = locals.ansicht;
  return {
    ansicht: ansicht
      ? {
          name: ansicht.name,
          rollen: [...new Set(ansicht.rollen.map((r) => ROLLEN_NAMEN[r.rolle]))].join(', '),
          bereiche: zugriff.bereiche.map((b) => b.name).join(', '),
          bis: ansicht.bis.toISOString(),
          letzteAnmeldung: ansicht.letzteAnmeldung?.toISOString() ?? null,
        }
      : null,
    benutzer: {
      anzeigename: sitzung.benutzer.anzeigename,
      art: sitzung.benutzer.art,
      rollen,
    },
    bereiche: zugriff.bereiche.map((b) => ({ id: b.id, name: b.name })),
    bereichAuswahl: zugriff.auswahl,
    version: APP_VERSION,
    darfNotfall: darf(zugriff, 'notfall'),
    // Active emergencies are shown on every page of everyone who sees the area (spec 10).
    notfaelle: await mitKontext(a, (c) => aktiveKurz(c)),
    nav: buildNav({
      verwaltung: darf(zugriff, 'verwaltung'),
      bildschirme: darf(zugriff, 'bildschirme'),
      inhalte: darf(zugriff, 'inhalte'),
      kampagnen: bereicheMit(zugriff, 'kampagnen').length > 0,
      seiten: bereicheMit(zugriff, 'seiten').length > 0,
      wegweiser: bereicheMit(zugriff, 'wegweiser').length > 0,
      hinweise: bereicheMit(zugriff, 'hinweise').length > 0,
      schmal: nurSchmal(zugriff),
    }),
  };
};
