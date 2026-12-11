// Position of parts on a timeline. The CSP allows no inline style attributes („style-src
// 'self'“), so the browser ignores `style="left: …"` from the server; set through the CSSOM
// in the browser, positions are allowed.

export interface Lage {
  links: number;
  breite?: number;
}

/** CSS values in percent for a part at `links` with `breite` (both 0–100). */
export function lageWerte(l: Lage): Record<string, string> {
  const w: Record<string, string> = { left: `${l.links}%` };
  if (l.breite !== undefined) w.width = `${l.breite}%`;
  return w;
}

/** Svelte action: `use:lage={{ links, breite }}`. */
export function lage(node: HTMLElement, l: Lage) {
  const setzen = (x: Lage) => {
    for (const [k, v] of Object.entries(lageWerte(x))) node.style.setProperty(k, v);
  };
  setzen(l);
  return { update: setzen };
}
