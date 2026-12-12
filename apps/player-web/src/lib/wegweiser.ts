// Wayfinding view (from 0.57.0): which symbols are on at a given moment. The server has
// already applied switching by hand and the differences of this screen; rules by time of
// day and time windows are evaluated here, in the screen's time zone – also offline.
import { ortsZeit, regelGilt, symbolAn, type Wegweiser } from '@infobildschirme/manifest';

export { ortsZeit, regelGilt, symbolAn };

/** Changes whenever a symbol switches; the view only redraws then. */
export function wegweiserSchluessel(w: Wegweiser, jetzt: Date, zeitzone: string): string {
  return w.ebenen
    .flatMap((e) => e.symbole.map((s) => (symbolAn(s, jetzt, zeitzone) ? '1' : '0')))
    .join('');
}
