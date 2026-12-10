import { describe, expect, it } from 'vitest';
import { playlistPruefen, type PlaylistPruefDaten } from './playlist-pruefung.ts';

const daten = (teil: Partial<PlaylistPruefDaten> = {}): PlaylistPruefDaten => ({
  name: 'Foyer',
  ausrichtung: 'beides',
  folien: [{ art: 'bild', status: 'fertig', querformat: true, hochformat: true }],
  zuweisungen: 1,
  bildschirme: [{ name: 'Stele', kuerzel: 'S-02', ausrichtung: 'hoch' }],
  ...teil,
});

describe('playlistPruefen', () => {
  it('nichts zu sagen, wenn alles passt', () => {
    expect(playlistPruefen(daten())).toEqual([]);
  });

  it('meldet leere Playlist, Entwurf, Format und fehlende Fassungen', () => {
    const texte = (d: PlaylistPruefDaten) => playlistPruefen(d).map((h) => h.text);
    expect(texte(daten({ folien: [], zuweisungen: 0, bildschirme: [] }))).toEqual([
      'Die Playlist hat keine Folien. Solange sie läuft, zeigen die Bildschirme nur den Rückfall.',
      'Noch keiner Gruppe zugewiesen (Entwurf): Die Playlist läuft nirgends.',
    ]);
    expect(texte(daten({ ausrichtung: 'quer' }))).toEqual([
      'Die Playlist ist nicht für das Hochformat gedacht. Auf Stele (S-02) bleibt sie leer.',
    ]);
    expect(
      texte(
        daten({
          folien: [
            { art: 'bild', status: 'fertig', querformat: true, hochformat: false },
            { art: 'vorlage', status: 'fertig', querformat: true, hochformat: true },
            { art: 'video', status: 'in_arbeit', querformat: false, hochformat: false },
          ],
        }),
      ),
    ).toEqual([
      '1 Folie wird noch umgerechnet und erscheint danach.',
      '2 Folien haben keine Fassung im Hochformat. Auf Stele (S-02) werden sie übersprungen.',
    ]);
  });
});
