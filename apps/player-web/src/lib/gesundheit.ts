// Health of the UI for the diagnosis (from 0.70.0): script errors and dropped video frames
// since the last life sign. The agent adds them up; nothing here leaves the player except
// these two numbers.

let fehler = 0;
let verworfen = 0;
const gesehen = new WeakMap<HTMLVideoElement, number>();

/** Counts uncaught errors and rejected promises (call once at start). */
export function fehlerZaehlen(ziel: Pick<Window, 'addEventListener'> = window): void {
  ziel.addEventListener('error', () => {
    fehler += 1;
  });
  ziel.addEventListener('unhandledrejection', () => {
    fehler += 1;
  });
}

/** Adds the frames dropped since the last look by every video on the page. */
export function bilderPruefen(videos: Iterable<HTMLVideoElement>): void {
  for (const v of videos) {
    const q = typeof v.getVideoPlaybackQuality === 'function' ? v.getVideoPlaybackQuality() : null;
    if (!q) continue;
    const vorher = gesehen.get(v) ?? 0;
    // a new source starts the count again
    const neu =
      q.droppedVideoFrames >= vorher ? q.droppedVideoFrames - vorher : q.droppedVideoFrames;
    verworfen += neu;
    gesehen.set(v, q.droppedVideoFrames);
  }
}

export interface GesundheitStand {
  fehler: number;
  verworfen: number;
}

/** Numbers to send now (capped like the agent checks them). */
export function stand(): GesundheitStand {
  return { fehler: Math.min(fehler, 1000), verworfen: Math.min(verworfen, 100000) };
}

/** After the agent took a report, subtract what it got. */
export function quittieren(s: GesundheitStand): void {
  fehler = Math.max(0, fehler - s.fehler);
  verworfen = Math.max(0, verworfen - s.verworfen);
}
