// Plausibility check before a fetch replaces the stored data (spec 8.1): no performances or
// less than half as many as at the last good fetch → keep the last good state.

export type Pruefung = { ok: true } | { ok: false; grund: string };

export function plausibel(termine: number, letzterGuter: number | null): Pruefung {
  if (termine === 0) return { ok: false, grund: 'API liefert keine Termine' };
  if (letzterGuter !== null && letzterGuter > 0 && termine * 2 < letzterGuter) {
    return {
      ok: false,
      grund: `Nur ${termine} statt zuletzt ${letzterGuter} Termine – weniger als die Hälfte`,
    };
  }
  return { ok: true };
}
