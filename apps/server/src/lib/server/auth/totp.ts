import { generateSecret, generateURI, verify } from 'otplib';
import { renderSVG } from 'uqr';

export const TOTP_ISSUER = 'Infobildschirme';

export function newTotpSecret(): string {
  return generateSecret();
}

export function totpUri(secret: string, label: string): string {
  return generateURI({ issuer: TOTP_ISSUER, label, secret });
}

/** QR code as data URL (SVG), shown as image with the secret as text alternative. */
export function totpQrDataUrl(uri: string): string {
  const svg = renderSVG(uri, { border: 2 });
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

export const CODE_PATTERN = /^\d{6}$/;

/** Normalises user input: spaces removed, e.g. „123 456“. */
export function normaliseCode(input: unknown): string {
  return typeof input === 'string' ? input.replace(/\s+/g, '') : '';
}

/**
 * Checks a code with ±1 time step tolerance. Codes of the last used step or older are
 * rejected (no replay). Returns the time step on success.
 */
export async function checkTotp(
  secret: string,
  code: string,
  afterTimeStep: number,
  epoch?: number,
): Promise<number | null> {
  if (!CODE_PATTERN.test(code)) return null;
  const result = await verify({
    secret,
    token: code,
    epochTolerance: 30,
    ...(afterTimeStep > 0 ? { afterTimeStep } : {}),
    ...(epoch !== undefined ? { epoch } : {}),
  });
  return result.valid && 'timeStep' in result ? result.timeStep : null;
}
