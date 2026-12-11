// QR code for the web address at the foot of the templates (spec 7.4): computed on the player,
// so it works offline. The path is built from the module matrix, never from markup.
import { encode } from 'uqr';

/** Quiet zone around the code in modules (standard: 4). */
export const RUHEZONE = 4;

/** Address the code opens: „www.example.com“ → „https://www.example.com“. */
export function qrZiel(adresse: string): string {
  const a = adresse.trim();
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(a) ? a : `https://${a}`;
}

/** Size (modules incl. quiet zone) and an SVG path of the dark modules. */
export function qrPfad(adresse: string): { groesse: number; d: string } {
  const { size, data } = encode(qrZiel(adresse), { border: 0, ecc: 'M' });
  let d = '';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (data[y]![x]) d += `M${x + RUHEZONE},${y + RUHEZONE}h1v1h-1z`;
    }
  }
  return { groesse: size + 2 * RUHEZONE, d };
}

/** Address as shown small: without „https://“ and „www.“ (the code keeps the full one). */
export function kurzeAdresse(adresse: string): string {
  return adresse
    .trim()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
    .replace(/^www\./i, '');
}
