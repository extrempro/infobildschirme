// How many rows of a list fit into its box (lists never scroll and never cut a row).
import { tick } from 'svelte';

/**
 * Count of the first children of `liste` that end inside its box; null = all fit. With
 * `reserve` (share of a row) left free for a line „+ N weitere“.
 */
export function passendeZahl(liste: HTMLElement, reserve = 0.8): number | null {
  const unten = liste.getBoundingClientRect().bottom;
  const kinder = [...liste.children] as HTMLElement[];
  let n = kinder.findIndex((x) => x.getBoundingClientRect().bottom > unten + 0.5);
  if (n < 0) return null;
  const platz = (kinder[0]?.getBoundingClientRect().height ?? 0) * reserve;
  while (n > 0 && kinder[n - 1]!.getBoundingClientRect().bottom > unten - platz) n--;
  return n;
}

/** Measures after the next render and reports the count (null = all). */
export async function messen(
  liste: () => HTMLElement | undefined,
  melden: (n: number | null) => void,
): Promise<void> {
  await tick();
  const l = liste();
  if (l) melden(passendeZahl(l));
}
