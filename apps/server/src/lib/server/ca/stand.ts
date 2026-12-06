// State of the server certificates for the admin overview (spec 3.2).
import type { PoolClient } from 'pg';
import { warnungenAus } from './erneuerung.ts';

export const ZERTIFIKAT_NAMEN = {
  gateway: 'Gateway-Zertifikat',
  manifest: 'Zertifikat der Manifest-Signatur',
  zwischen: 'Zwischen-CA',
} as const;

export interface ZertifikatsWarnung {
  art: keyof typeof ZERTIFIKAT_NAMEN;
  name: string;
  gueltigBis: string | null;
  abgelaufen: boolean;
  /** The intermediate CA is renewed by hand; the others renew themselves. */
  vonHand: boolean;
  fehler: boolean;
}

export async function zertifikatsWarnungen(
  client: PoolClient,
  jetzt = new Date(),
): Promise<ZertifikatsWarnung[]> {
  const { rows } = await client.query<{
    art: string;
    gueltig_bis: Date | null;
    fehler: string | null;
  }>('SELECT art, gueltig_bis, fehler FROM server_zertifikate ORDER BY art');
  return warnungenAus(rows, jetzt).map((w) => ({
    art: w.art,
    name: ZERTIFIKAT_NAMEN[w.art],
    gueltigBis: w.gueltigBis?.toISOString() ?? null,
    abgelaufen: !!w.gueltigBis && w.gueltigBis.getTime() <= jetzt.getTime(),
    vonHand: w.art === 'zwischen',
    fehler: w.fehler !== null,
  }));
}
