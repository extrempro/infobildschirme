// Live sorting of a list (from 0.91.0, slides of a playlist): while a row is dragged the
// others slide aside, so the gap shows where it lands. Pure functions; the page moves the
// rows with transforms (no inline styles: `use:stil`).

/** Place the dragged row would take: start position plus whole rows dragged, within the list. */
export function zielIndex(von: number, dy: number, hoehe: number, anzahl: number): number {
  if (anzahl <= 0 || hoehe <= 0) return von;
  return Math.max(0, Math.min(anzahl - 1, von + Math.round(dy / hoehe)));
}

/** The list with the entry at `von` moved to `nach`. */
export function verschoben<T>(liste: readonly T[], von: number, nach: number): T[] {
  const l = [...liste];
  if (von < 0 || von >= l.length) return l;
  const [x] = l.splice(von, 1);
  l.splice(Math.max(0, Math.min(nach, l.length)), 0, x!);
  return l;
}

/** How far another row slides while one is dragged from `von` to `ziel` (in rows: −1, 0, 1). */
export function versatz(i: number, von: number, ziel: number): -1 | 0 | 1 {
  if (i === von) return 0;
  if (von < ziel && i > von && i <= ziel) return -1;
  if (von > ziel && i < von && i >= ziel) return 1;
  return 0;
}
