// Venues grouped by house (from 0.77.0): names like „Haus A, Großer Saal“ belong to „Haus A“.
// A house needs at least two rooms; everything else goes to „Einzelne Spielorte“. Without any
// house the list stays flat (one group without name).

export const EINZELNE = 'Einzelne Spielorte';

export interface OrtEintrag {
  /** Full name as in the programme (value of the form field). */
  wert: string;
  /** Name inside the group („Großer Saal“; the full name for single venues). */
  name: string;
}

export interface OrtGruppe {
  /** Name of the house, „Einzelne Spielorte“, or null when the list is flat. */
  name: string | null;
  orte: OrtEintrag[];
}

const vergleich = (a: string, b: string) => a.localeCompare(b, 'de');

function haus(wert: string): { haus: string; raum: string } | null {
  const i = wert.indexOf(', ');
  if (i <= 0 || i >= wert.length - 2) return null;
  return { haus: wert.slice(0, i), raum: wert.slice(i + 2) };
}

/** Groups the venues; houses alphabetically, single venues last. */
export function orteGruppieren(orte: readonly string[]): OrtGruppe[] {
  const einmalig = [...new Set(orte)];
  const zaehler = new Map<string, number>();
  for (const o of einmalig) {
    const h = haus(o);
    if (h) zaehler.set(h.haus, (zaehler.get(h.haus) ?? 0) + 1);
  }
  const haeuser = new Map<string, OrtEintrag[]>();
  const einzeln: OrtEintrag[] = [];
  for (const o of einmalig) {
    const h = haus(o);
    if (h && (zaehler.get(h.haus) ?? 0) >= 2) {
      const liste = haeuser.get(h.haus) ?? [];
      liste.push({ wert: o, name: h.raum });
      haeuser.set(h.haus, liste);
    } else {
      einzeln.push({ wert: o, name: o });
    }
  }
  einzeln.sort((a, b) => vergleich(a.name, b.name));
  if (haeuser.size === 0) return einzeln.length ? [{ name: null, orte: einzeln }] : [];
  const gruppen: OrtGruppe[] = [...haeuser.entries()]
    .sort(([a], [b]) => vergleich(a, b))
    .map(([name, liste]) => ({ name, orte: liste.sort((a, b) => vergleich(a.name, b.name)) }));
  if (einzeln.length) gruppen.push({ name: EINZELNE, orte: einzeln });
  return gruppen;
}

/** Search in house and room name (case-insensitive). */
export function orteFiltern(gruppen: OrtGruppe[], suche: string): OrtGruppe[] {
  const q = suche.trim().toLocaleLowerCase('de');
  if (!q) return gruppen;
  return gruppen
    .map((g) => ({
      ...g,
      orte: g.orte.filter((o) => `${g.name ?? ''} ${o.wert}`.toLocaleLowerCase('de').includes(q)),
    }))
    .filter((g) => g.orte.length > 0);
}

/** Short labels of a selection: a whole house as one entry („Haus A – alle 9“). */
export function auswahlKurz(gruppen: OrtGruppe[], gewaehlt: readonly string[]): string[] {
  const rest = new Set(gewaehlt);
  const kurz: string[] = [];
  for (const g of gruppen) {
    const drin = g.orte.filter((o) => rest.has(o.wert));
    if (drin.length === 0) continue;
    if (g.name && g.name !== EINZELNE && drin.length === g.orte.length) {
      kurz.push(`${g.name} – alle ${g.orte.length.toLocaleString('de-DE')}`);
    } else {
      kurz.push(...drin.map((o) => o.wert));
    }
    for (const o of drin) rest.delete(o.wert);
  }
  // chosen earlier, no longer in the programme
  kurz.push(...[...rest].sort(vergleich));
  return kurz;
}
