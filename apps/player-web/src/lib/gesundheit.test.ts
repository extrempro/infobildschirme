import { describe, expect, it } from 'vitest';
import { bilderPruefen, fehlerZaehlen, quittieren, stand } from './gesundheit.ts';

describe('Gesundheit der Oberfläche', () => {
  it('zählt Fehler und verworfene Bilder und quittiert sie', () => {
    const hoerer: Record<string, () => void> = {};
    fehlerZaehlen({ addEventListener: (n: string, f: () => void) => (hoerer[n] = f) } as never);
    hoerer.error!();
    hoerer.unhandledrejection!();
    let dropped = 5;
    const video = { getVideoPlaybackQuality: () => ({ droppedVideoFrames: dropped }) };
    bilderPruefen([video as never]);
    dropped = 8;
    bilderPruefen([video as never]);
    const s = stand();
    expect(s).toEqual({ fehler: 2, verworfen: 8 });
    quittieren(s);
    expect(stand()).toEqual({ fehler: 0, verworfen: 0 });
    // new source: count starts again
    dropped = 2;
    bilderPruefen([video as never]);
    expect(stand().verworfen).toBe(2);
  });
});
