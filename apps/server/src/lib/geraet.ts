// Device details (manufacturer, model …) shared by server and pages (0.107.0).

export interface GeraetStand {
  hersteller: string | null;
  modell: string | null;
  version: string | null;
  board: string | null;
  bios: string | null;
  biosDatum: string | null;
  cpu: string | null;
  ramMb: number | null;
  ssdGb: number | null;
}

/** „Hersteller Modell“ for lists and the filter; the manufacturer once if the model repeats it. */
export function geraetName(g: GeraetStand | null): string | null {
  if (!g || (!g.hersteller && !g.modell)) return null;
  if (!g.hersteller) return g.modell;
  if (!g.modell) return g.hersteller;
  return g.modell.toLowerCase().startsWith(g.hersteller.toLowerCase())
    ? g.modell
    : `${g.hersteller} ${g.modell}`;
}
