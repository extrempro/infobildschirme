// How a display is mounted (client and server): orientation of the contents and the
// rotation the player applies to the picture. Portrait comes in two variants because a
// display can be hung either way round; if the picture is upside down, take the other one.

export const MONTAGEN = {
  quer: { ausrichtung: 'quer', drehung: 0, text: 'Querformat' },
  hoch90: { ausrichtung: 'hoch', drehung: 90, text: 'Hochformat, um 90° gedreht' },
  hoch270: { ausrichtung: 'hoch', drehung: 270, text: 'Hochformat, um 270° gedreht' },
  quer180: { ausrichtung: 'quer', drehung: 180, text: 'Querformat, kopfüber (180°)' },
} as const;

export type Montage = keyof typeof MONTAGEN;
export const MONTAGE_WERTE = Object.keys(MONTAGEN) as Montage[];

/** The mounting of a stored screen. */
export function montageVon(ausrichtung: 'quer' | 'hoch', drehung: number): Montage {
  const m = MONTAGE_WERTE.find(
    (k) => MONTAGEN[k].ausrichtung === ausrichtung && MONTAGEN[k].drehung === drehung,
  );
  return m ?? (ausrichtung === 'hoch' ? 'hoch90' : 'quer');
}
