// What a screen runs and how far an update got, separately for the image and the agent
// package (spec 6.6). Pure functions.
import { imageVersion } from '../../diagnose.ts';
import { updateErneut, updateJetzt } from '../flotte.ts';
import { versionVergleich } from './verteilen.ts';

/** Agent version from „infobildschirme-agent/0.12.0“. */
export function agentVersion(v: string | null): string | null {
  return v ? v.replace(/^infobildschirme-agent\//, '') : null;
}

/**
 * Version of the image a device runs, from „debian-13-0.135.0“. Since agent packages the agent
 * may be newer than the image; without a readable image name both count as the same.
 */
export function systemVersion(image: string | null, agent: string | null): string | null {
  return imageVersion(image) ?? agentVersion(agent);
}

/** Last report of the device about one kind of update. */
export interface Meldung {
  update_version: string | null;
  zustand: string | null;
  meldung: string | null;
  /** Progress while loading; null = not reported. */
  bytes: number | null;
  gesamt: number | null;
  /** When the state was last reported (ISO). */
  seit: string | null;
}

export interface UpdateStand extends Meldung {
  /** Version that runs: of the image, or of the agent. */
  player_version: string | null;
  ziel: string | null;
  /** Version the IT can install at once (waiting or ready, agent knows the command). */
  jetzt: string | null;
  /** Version the IT can let the device try again (error or rollback reported, 0.122.0). */
  erneut: string | null;
}

/**
 * State for display. A device that runs the version but still reports „einspielen“ has not passed
 * the health check yet and may go back: „pruefung“ (agent 0.140.0 or newer). Not a state of the
 * protocol, so older servers and agents keep working.
 */
export function anzeigeAus(
  zustand: string | null,
  updateVersion: string | null,
  laeuft: string | null,
): string | null {
  return zustand === 'einspielen' && laeuft !== null && updateVersion === laeuft
    ? 'pruefung'
    : zustand;
}

function ergaenzt(m: Meldung, aktiv: boolean, laeuft: string | null, ziel: string | null) {
  return {
    ...m,
    zustand: anzeigeAus(m.zustand, m.update_version, laeuft),
    player_version: laeuft,
    ziel,
    jetzt: updateJetzt(aktiv, laeuft, m.update_version, m.zustand),
    erneut: updateErneut(aktiv, laeuft, m.update_version, m.zustand),
  };
}

export function imageStand(
  m: Meldung,
  aktiv: boolean,
  laeuft: string | null,
  ziel: string | null,
): UpdateStand {
  return ergaenzt(m, aktiv, laeuft, ziel);
}

const OHNE: Meldung = {
  update_version: null,
  zustand: null,
  meldung: null,
  bytes: null,
  gesamt: null,
  seit: null,
};

/**
 * State of the agent package. The agent of 0.135.x installs packages but does not report them
 * yet; after a rollback the older agent may run again. So the running version corrects what was
 * reported last, and a target nobody reported on counts as waiting.
 */
export function agentStand(
  m: Meldung,
  aktiv: boolean,
  laeuft: string | null,
  image: string | null,
  ziel: string | null,
): UpdateStand {
  let stand = m;
  const v = m.update_version;
  if (v && !ziel && image && versionVergleich(image, v) >= 0) {
    // the image has caught up: the old report says nothing any more
    stand = OHNE;
  } else if (v && m.zustand === 'aktuell' && laeuft && versionVergleich(laeuft, v) < 0) {
    stand = {
      ...m,
      zustand: 'zurueckgesetzt',
      meldung: `Läuft wieder mit Agent ${laeuft}`,
    };
  }
  if (aktiv && ziel && stand.update_version !== ziel) {
    stand =
      laeuft === ziel
        ? { ...OHNE, update_version: ziel, zustand: 'aktuell' }
        : laeuft && versionVergleich(laeuft, ziel) > 0
          ? OHNE
          : {
              ...OHNE,
              update_version: ziel,
              zustand: 'wartet',
              meldung: 'Noch keine Meldung vom Gerät',
            };
  }
  return ergaenzt(stand, aktiv, laeuft, ziel);
}
