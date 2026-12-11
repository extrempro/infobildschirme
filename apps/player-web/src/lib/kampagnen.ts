// Campaign slides on the player (spec 7.5): whether a campaign plays now and what it shows –
// computed from the manifest at every moment, also offline.
import {
  einblendungAusTerminen,
  kampagneLaeuft,
  type KampagneFolie,
  type Manifest,
  type ManifestKampagne,
} from '@infobildschirme/manifest';
import { fokusDaten, type FokusDaten } from './vorlagen.ts';
import { medienUrl } from './wiedergabe.ts';

export type KampagnenDaten =
  | { art: 'bild' | 'video'; url: string; leiste: string | null }
  | { art: 'fokus'; daten: FokusDaten };

export function kampagneVon(m: Manifest, f: KampagneFolie): ManifestKampagne | null {
  return m.kampagnen?.find((k) => k.id === f.kampagne) ?? null;
}

/** The strip below the picture: own text, or from the upcoming dates; null = none. */
export function leisteFuer(k: ManifestKampagne, jetzt: Date): string | null {
  if (!k.einblendung) return null;
  if (k.einblendung.art === 'text') return k.einblendung.text;
  const kommende = k.termine.filter((t) => new Date(t.beginn).getTime() > jetzt.getTime());
  return einblendungAusTerminen(kommende, jetzt, k.einblendung.kartenstatus);
}

/** What a campaign slide shows now; null = the campaign does not play now (slide skipped). */
export function kampagnenDaten(m: Manifest, f: KampagneFolie, jetzt: Date): KampagnenDaten | null {
  const k = kampagneVon(m, f);
  if (!k || !kampagneLaeuft(k, k.termine, jetzt)) return null;
  if (k.inhalt.art === 'fokus') {
    const daten = fokusDaten(m, k.inhalt.folie, jetzt);
    return daten ? { art: 'fokus', daten } : null;
  }
  return { art: k.inhalt.art, url: medienUrl(k.inhalt.datei), leiste: leisteFuer(k, jetzt) };
}
