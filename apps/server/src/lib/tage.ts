// Days from the form of TageWahl.svelte (spec 9.1).
import type { Wochentag } from '@infobildschirme/schedule';

const VORGABEN: Record<string, Wochentag[]> = {
  taeglich: [1, 2, 3, 4, 5, 6, 7],
  mofr: [1, 2, 3, 4, 5],
  saso: [6, 7],
};

/** Days, or a message what is missing. Without a choice: daily. */
export function tageAusFormular(form: FormData): Wochentag[] | { fehler: string } {
  const wahl = String(form.get('tage_wahl') ?? 'taeglich');
  if (wahl !== 'einzeln') return VORGABEN[wahl] ?? VORGABEN.taeglich!;
  const tage = [
    ...new Set(
      form
        .getAll('tag')
        .map(Number)
        .filter((t) => Number.isInteger(t) && t >= 1 && t <= 7),
    ),
  ].sort() as Wochentag[];
  return tage.length > 0 ? tage : { fehler: 'Wähle mindestens einen Tag.' };
}
