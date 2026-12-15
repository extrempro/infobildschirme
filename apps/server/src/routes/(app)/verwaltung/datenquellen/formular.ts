import { datenquelleSchema } from '#lib/server/datenquellen.ts';

/** Reads the form; on error the field and message for the page. */
export function formularLesen(f: FormData) {
  const werte = {
    name: String(f.get('name') ?? ''),
    adresse: String(f.get('adresse') ?? ''),
    geheimnis: String(f.get('geheimnis') ?? ''),
    aktiv: f.get('aktiv') === '1',
  };
  const p = datenquelleSchema.safeParse(werte);
  if (!p.success) {
    const i = p.error.issues[0]!;
    return { werte, fehler: { feld: String(i.path[0] ?? ''), fehler: i.message } } as const;
  }
  return { werte, daten: p.data } as const;
}
