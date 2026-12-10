import { fail } from '@sveltejs/kit';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { restoreTestFaellig } from '#lib/server/sicherung/plan.ts';
import {
  anfordern,
  einstellung,
  einstellungSpeichern,
  laeufe,
  SicherungsFehler,
  workerStand,
} from '#lib/server/sicherung/seite.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

// Verwaltung › Datensicherung (spec 12.2): only the IT.
export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'verwaltung');
  return mitKontext(a, async (c) => {
    const liste = await laeufe(c);
    const e = await einstellung(c);
    const worker = await workerStand(c);
    const letzterOk = liste.find((l) => l.status === 'ok') ?? null;
    return {
      laeufe: liste.map((l) => ({
        ...l,
        groesse: Number(l.groesse_db ?? 0) + Number(l.groesse_dateien ?? 0),
      })),
      einstellung: e,
      worker,
      letzterOk: letzterOk
        ? {
            zeit: letzterOk.beendet_am,
            ausserHaus: letzterOk.ausser_haus,
            ordner: letzterOk.ordner,
          }
        : null,
      letzterFehler: liste[0]?.status === 'fehler' ? liste[0] : null,
      offen: liste.some((l) => l.status === 'angefordert' || l.status === 'laeuft'),
      restoreTestFaellig: restoreTestFaellig(e.restoreTestAm),
    };
  });
};

async function speichern(
  event: Parameters<Actions[string]>[0],
  teil: (f: FormData) => Parameters<typeof einstellungSpeichern>[1],
  toast: string,
) {
  const a = requireRight(event.locals, 'verwaltung');
  const f = await event.request.formData();
  try {
    await mitKontext(a, (c) => einstellungSpeichern(c, teil(f), handelnd(a), clientIp(event)));
  } catch (err) {
    if (err instanceof SicherungsFehler) return fail(400, { fehler: err.message });
    throw err;
  }
  return { toast };
}

const datum = (v: FormDataEntryValue | null) => {
  const s = String(v ?? '').trim();
  return s === '' ? null : s;
};

export const actions: Actions = {
  jetzt: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    try {
      await mitKontext(a, (c) => anfordern(c, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof SicherungsFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    return { toast: 'Sicherung angefordert. Der Worker startet sie innerhalb einer Minute.' };
  },
  einstellungen: (event) =>
    speichern(
      event,
      (f) => ({
        uhrzeit: String(f.get('uhrzeit') ?? ''),
        aufbewahrung: Number(f.get('aufbewahrung')),
      }),
      'Einstellungen gespeichert.',
    ),
  restore_test: (event) =>
    speichern(
      event,
      (f) => ({ restoreTestAm: datum(f.get('datum')) }),
      'Restore-Test eingetragen.',
    ),
  ca_ablage: (event) =>
    speichern(
      event,
      (f) => ({ caAblageAm: datum(f.get('datum')) }),
      'Prüfung der Ablage eingetragen.',
    ),
};
