// Draft of the page editor (from 0.55.0): checks the form like saving does and keeps it for
// the live preview; zones not filled yet show as empty. Saves nothing; answers what is
// missing so the editor can say it.
import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { inhaltsBereiche } from '#lib/server/auth/rights.ts';
import { mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import { InhaltFehler } from '#lib/server/inhalte.ts';
import { entwurfLimit, entwuerfe } from '#lib/server/seiten-entwurf.ts';
import { seiteFuerVorschau, zonenPruefen, zonenSpeicherform } from '#lib/server/seiten.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ locals, request }) => {
  const a = requireRight(locals, 'inhalte');
  const benutzer = a.sitzung.benutzer.id;
  if (!entwurfLimit.hit(benutzer)) error(429, 'Zu viele Änderungen auf einmal. Warte kurz.');
  const form = await request.formData();
  const id = z.uuid().safeParse(form.get('entwurf'));
  const bereich = z.uuid().safeParse(form.get('bereich'));
  if (!id.success || !bereich.success) error(400, 'Eingabe prüfen.');
  if (!inhaltsBereiche(a.zugriff).includes(bereich.data)) error(403, 'Keine Berechtigung.');

  const g = seiteFuerVorschau(form);
  if (!g.ok) return json({ ok: false, feld: g.feld, fehler: g.fehler });
  try {
    await mitInhaltsKontext(a, (c) => zonenPruefen(c, bereich.data, g.daten.zonen));
  } catch (err) {
    if (err instanceof InhaltFehler) return json({ ok: false, feld: '', fehler: err.message });
    throw err;
  }
  const gesetzt = entwuerfe.setzen(id.data, {
    benutzer,
    bereichId: bereich.data,
    raster: g.daten.raster,
    zonen: zonenSpeicherform(g.daten.zonen),
    dauer_ms: g.daten.dauer_s * 1000,
  });
  if (!gesetzt) error(403, 'Keine Berechtigung.');
  return json({
    ok: true,
    offen: g.offen ? { feld: `zone${g.offen.index}`, fehler: g.offen.fehler } : null,
  });
};
