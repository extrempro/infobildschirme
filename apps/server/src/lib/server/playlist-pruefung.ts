// Check of a playlist in the assistant (spec 7.2 „Prüfen“): slides, formats of the screens of
// the assigned groups, draft.
export interface PlaylistPruefDaten {
  name: string;
  ausrichtung: 'quer' | 'hoch' | 'beides';
  folien: {
    art: 'bild' | 'video' | 'vorlage' | 'seite';
    status: string;
    querformat: boolean;
    hochformat: boolean;
  }[];
  zuweisungen: number;
  /** Screens of the assigned groups. */
  bildschirme: { name: string; kuerzel: string; ausrichtung: 'quer' | 'hoch' }[];
}

export interface PlaylistHinweis {
  schwere: 'warnung' | 'info';
  text: string;
}

export function playlistPruefen(d: PlaylistPruefDaten): PlaylistHinweis[] {
  const h: PlaylistHinweis[] = [];
  if (d.folien.length === 0) {
    h.push({
      schwere: 'warnung',
      text: 'Die Playlist hat keine Folien. Solange sie läuft, zeigen die Bildschirme nur den Rückfall.',
    });
  }
  const inArbeit = d.folien.filter((f) => f.status === 'neu' || f.status === 'in_arbeit').length;
  if (inArbeit > 0) {
    h.push({
      schwere: 'info',
      text: `${inArbeit === 1 ? '1 Folie wird' : `${inArbeit} Folien werden`} noch umgerechnet und ${inArbeit === 1 ? 'erscheint' : 'erscheinen'} danach.`,
    });
  }
  if (d.folien.some((f) => f.status === 'fehler')) {
    h.push({
      schwere: 'warnung',
      text: 'Mindestens eine Folie konnte nicht umgerechnet werden und wird übersprungen.',
    });
  }
  for (const format of ['quer', 'hoch'] as const) {
    const betroffen = d.bildschirme.filter((b) => b.ausrichtung === format);
    if (betroffen.length === 0) continue;
    const namen = betroffen.map((b) => `${b.name} (${b.kuerzel})`).join(', ');
    const wort = format === 'hoch' ? 'Hochformat' : 'Querformat';
    if (d.ausrichtung !== 'beides' && d.ausrichtung !== format) {
      h.push({
        schwere: 'warnung',
        text: `Die Playlist ist nicht für das ${wort} gedacht. Auf ${namen} bleibt sie leer.`,
      });
      continue;
    }
    const fehlen = d.folien.filter(
      (f) => f.art !== 'vorlage' && !(format === 'hoch' ? f.hochformat : f.querformat),
    ).length;
    if (fehlen > 0) {
      h.push({
        schwere: 'info',
        text: `${fehlen === 1 ? '1 Folie hat' : `${fehlen} Folien haben`} keine Fassung im ${wort}. Auf ${namen} ${fehlen === 1 ? 'wird sie' : 'werden sie'} übersprungen.`,
      });
    }
  }
  if (d.zuweisungen === 0) {
    h.push({
      schwere: 'info',
      text: 'Noch keiner Gruppe zugewiesen (Entwurf): Die Playlist läuft nirgends.',
    });
  }
  return h;
}
