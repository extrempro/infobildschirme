import { darf, inhaltsBereiche } from '#lib/server/auth/rights.ts';
import { zertifikatsWarnungen } from '#lib/server/ca/stand.ts';
import { kuerzel } from '#lib/server/bildschirme.ts';
import { geraeteMitHinweis } from '#lib/server/geraet.ts';
import { mitInhaltsKontext, mitKontext, requireLogin } from '#lib/server/guard.ts';
import { KAMPAGNEN_BEREICH } from '#lib/server/kampagnen.ts';
import { laeufe } from '#lib/server/sicherung/seite.ts';
import { spielplanStand, standWarnung } from '#lib/server/spielplan/lesen.ts';
import { uebersichtLaden } from '#lib/server/uebersicht.ts';
import type { PageServerLoad } from './$types';

// Overview (spec 11). The IT sees everything incl. devices and system; editors only their
// areas and no technical figures; roles without contents only their hints.
export const load: PageServerLoad = async ({ locals }) => {
  const a = requireLogin(locals);
  const it = darf(a.zugriff, 'verwaltung');
  const inhalte = darf(a.zugriff, 'inhalte');
  // „Neu in der API“ for those who work in the area with the performance schedule
  const spielplan =
    it ||
    a.zugriff.bereiche.some(
      (b) => b.kuerzel === KAMPAGNEN_BEREICH && inhaltsBereiche(a.zugriff).includes(b.id),
    );

  const uebersicht = inhalte
    ? await mitInhaltsKontext(a, (c) => uebersichtLaden(c, { it, spielplan }))
    : null;

  // Only the IT sees certificates, API and backup (spec 3.2, 8.1, 12.2).
  const system = it
    ? await mitKontext(a, async (c) => {
        const stand = await spielplanStand(c);
        const [sicherung] = await laeufe(c, 1);
        const z = await c.query<{ bis: Date | null }>(
          "SELECT min(gueltig_bis) AS bis FROM server_zertifikate WHERE art IN ('gateway', 'manifest')",
        );
        return {
          zertifikate: await zertifikatsWarnungen(c),
          spielplanWarnung: standWarnung(stand),
          spielplanAbruf: stand.letzterGuter?.toISOString() ?? null,
          sicherung: sicherung
            ? {
                status: sicherung.status,
                zeit: (sicherung.beendet_am ?? sicherung.erstellt_am).toISOString(),
              }
            : null,
          zertifikatBis: z.rows[0]?.bis?.toISOString() ?? null,
          geraete: (await geraeteMitHinweis(c)).map((g) => ({
            id: g.id,
            name: `${g.name} (${kuerzel(g.nummer)})`,
            grund: g.grund,
            gueltigBis: g.gueltig_bis,
          })),
        };
      })
    : null;
  return { it, uebersicht, system, jetzt: new Date().toISOString() };
};
