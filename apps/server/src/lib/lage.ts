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

export interface Flaeche {
  links: number;
  oben: number;
  breite: number;
  hoehe: number;
}

/** Svelte action: `use:flaeche={{ links, oben, breite, hoehe }}` in percent of the parent. */
export function flaeche(node: HTMLElement, f: Flaeche) {
  const setzen = (x: Flaeche) => {
    node.style.setProperty('left', `${x.links}%`);
    node.style.setProperty('top', `${x.oben}%`);
    node.style.setProperty('width', `${x.breite}%`);
    node.style.setProperty('height', `${x.hoehe}%`);
  };
  setzen(f);
  return { update: setzen };
}

/**
 * Svelte action for any CSS properties set at run time: `use:stil={{ height: '32px' }}`.
 * Never `style={…}` in markup – the CSP drops it from server-rendered HTML (fixed in 0.73.0
 * for timelines and bars that vanished after a hard reload).
 */
export function stil(node: HTMLElement, werte: Record<string, string>) {
  let vorher: string[] = [];
  const setzen = (w: Record<string, string>) => {
    for (const k of vorher) if (!(k in w)) node.style.removeProperty(k);
    for (const [k, v] of Object.entries(w)) node.style.setProperty(k, v);
    vorher = Object.keys(w);
  };
  setzen(werte);
  return { update: setzen };
}
