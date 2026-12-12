import { describe, expect, it } from 'vitest';
import type { EintragZeile } from './inhalte.ts';
import {
  abschaltPruefen,
  alsZeile,
  eintragPruefen,
  eintragWerte,
  werteAusEintrag,
  ziel,
} from './zeitplan-formular.ts';

const P = '11111111-1111-4111-8111-111111111111';
const q = (s: string) => new URLSearchParams(s);
const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.append(k, v);
  return f;
};

describe('eintragPruefen', () => {
  it('feste Zeit mit Tagen, Sonder mit Datum, Spielplan ohne Zeiten', () => {
    expect(eintragPruefen(q(`art=fest&playlist=${P}&tage_wahl=mofr&von=07:00&bis=22:00`))).toEqual({
      ok: true,
      eintrag: { playlistId: P, art: 'fest', tage: [1, 2, 3, 4, 5], von: '07:00', bis: '22:00' },
    });
    const s = eintragPruefen(q(`art=sonder&playlist=${P}&datum=2099-12-24&von=14:00&bis=00:00`));
    expect(s).toMatchObject({ ok: true, eintrag: { art: 'sonder', datum: '2099-12-24' } });
    expect(
      eintragPruefen(
        q(
          `art=spielplan&playlist=${P}&tage_wahl=saso&spielstaette=A&spielstaette=B&spielstaette=A`,
        ),
      ),
    ).toMatchObject({
      ok: true,
      eintrag: { art: 'spielplan', tage: [6, 7], spielstaetten: ['A', 'B'] },
    });
    expect(eintragPruefen(q(`art=spielplan&playlist=${P}&tage_wahl=saso`))).toMatchObject({
      ok: false,
      feld: 'spielstaette',
    });
  });
  it('meldet das Feld', () => {
    expect(eintragPruefen(q(`art=fest&playlist=${P}&von=7&bis=22:00`))).toMatchObject({
      ok: false,
      feld: 'von',
    });
    expect(
      eintragPruefen(q(`art=fest&playlist=${P}&tage_wahl=einzeln&von=07:00&bis=08:00`)),
    ).toMatchObject({ ok: false, feld: 'tage' });
    expect(eintragPruefen(q('art=fest&von=07:00&bis=08:00'))).toMatchObject({
      ok: false,
      feld: 'playlist',
    });
  });
});

describe('Werte des Formulars', () => {
  it('aus Adresse oder Formular, unbekannte Art wird „fest“', () => {
    expect(eintragWerte(fd({ art: 'x', tag: '3' }))).toMatchObject({ art: 'fest', tage: [3] });
    expect(eintragWerte(q('art=sonder&tag=9&tag=2'))).toMatchObject({ art: 'sonder', tage: [2] });
  });
  it('aus einem Eintrag: Tagesvorgaben erkannt, 24:00 als 00:00', () => {
    const e = (teil: Partial<EintragZeile>): EintragZeile => ({
      id: 'e',
      gruppe_id: 'g',
      playlist_id: P,
      playlist: 'Foyer',
      art: 'fest',
      tage: [1, 2, 3, 4, 5, 6, 7],
      von: '07:00',
      bis: '24:00',
      datum: null,
      gueltig_ab: null,
      gueltig_bis: null,
      spielstaetten: [],
      ...teil,
    });
    expect(werteAusEintrag(e({}))).toMatchObject({ tage_wahl: 'taeglich', bis: '00:00' });
    expect(werteAusEintrag(e({ tage: [5, 1, 2, 3, 4] })).tage_wahl).toBe('mofr');
    expect(werteAusEintrag(e({ tage: [6, 7] })).tage_wahl).toBe('saso');
    expect(werteAusEintrag(e({ tage: [2, 4] }))).toMatchObject({
      tage_wahl: 'einzeln',
      tage: [2, 4],
    });
  });
  it('als Zeile für die Vorschau', () => {
    expect(
      alsZeile('entwurf', 'g', 'Abend', {
        playlistId: P,
        art: 'sonder',
        datum: '2099-01-01',
        von: '18:00',
        bis: '00:00',
      }),
    ).toMatchObject({ id: 'entwurf', art: 'sonder', tage: null, bis: '24:00' });
    expect(
      alsZeile('x', 'g', 'Abend', {
        playlistId: P,
        art: 'spielplan',
        spielstaetten: ['Spielstätte A'],
      }),
    ).toMatchObject({ tage: [1, 2, 3, 4, 5, 6, 7], von: null, spielstaetten: ['Spielstätte A'] });
  });
});

describe('abschaltPruefen', () => {
  it('keine, feste Zeiten und Fehler', () => {
    expect(abschaltPruefen(fd({ modus: 'keine', aus_ab: '23:00', wochenende: 'on' }))).toEqual({
      ok: true,
      abschaltzeit: null,
    });
    const mitOrt = fd({ modus: 'zeit', aus_ab: '23:00', an_um: '06:00', verlaengern: 'on' });
    expect(abschaltPruefen(mitOrt)).toMatchObject({ ok: false, feld: 'abschalt_spielstaette' });
    mitOrt.append('abschalt_spielstaette', 'Spielstätte A');
    expect(abschaltPruefen(mitOrt)).toEqual({
      ok: true,
      abschaltzeit: {
        aus_ab: '23:00',
        an_um: '06:00',
        wochenende: false,
        verlaengern: true,
        spielstaetten: ['Spielstätte A'],
      },
    });
    expect(abschaltPruefen(fd({ modus: 'zeit' }))).toMatchObject({ ok: false, feld: 'aus_ab' });
    expect(abschaltPruefen(fd({ modus: 'zeit', aus_ab: '23:00', an_um: 'x' }))).toMatchObject({
      ok: false,
      feld: 'an_um',
    });
    expect(abschaltPruefen(fd({ wochenende: 'on' }))).toMatchObject({ ok: false });
  });
});

describe('ziel', () => {
  it('Bereich oder Gruppe', () => {
    expect(ziel(`bereich:${P}`)).toEqual({ bereichId: P, gruppeId: null });
    expect(ziel(`gruppe:${P}`)).toEqual({ bereichId: '', gruppeId: P });
    expect(ziel('gruppe:x')).toBeNull();
  });
});
