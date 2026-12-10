import { darf, ROLLEN_NAMEN } from '#lib/server/auth/rights.ts';
import { buildNav } from '#lib/nav.ts';
import { requireLogin } from '#lib/server/guard.ts';
import { APP_VERSION } from '#lib/server/version.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => {
  const { sitzung, zugriff } = requireLogin(locals);
  const rollen = [...new Set(zugriff.rollen.map((r) => ROLLEN_NAMEN[r.rolle]))];
  return {
    benutzer: {
      anzeigename: sitzung.benutzer.anzeigename,
      art: sitzung.benutzer.art,
      rollen,
    },
    bereiche: zugriff.bereiche.map((b) => ({ id: b.id, name: b.name })),
    bereichAuswahl: zugriff.auswahl,
    version: APP_VERSION,
    nav: buildNav({
      verwaltung: darf(zugriff, 'verwaltung'),
      bildschirme: darf(zugriff, 'bildschirme'),
      inhalte: darf(zugriff, 'inhalte'),
    }),
  };
};
