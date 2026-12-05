import { generate } from 'otplib';
import { describe, expect, it } from 'vitest';
import { checkTotp, newTotpSecret, normaliseCode, totpQrDataUrl, totpUri } from './totp.ts';

describe('TOTP', () => {
  it('nimmt den aktuellen Code an und gibt den Zeitschritt zurück', async () => {
    const secret = newTotpSecret();
    const epoch = 1_800_000_000;
    const code = await generate({ secret, epoch });
    expect(await checkTotp(secret, code, 0, epoch)).toBe(Math.floor(epoch / 30));
  });

  it('erlaubt einen Schritt Abweichung, nicht mehr', async () => {
    const secret = newTotpSecret();
    const epoch = 1_800_000_000;
    const alt = await generate({ secret, epoch: epoch - 30 });
    const zuAlt = await generate({ secret, epoch: epoch - 90 });
    expect(await checkTotp(secret, alt, 0, epoch)).not.toBeNull();
    expect(await checkTotp(secret, zuAlt, 0, epoch)).toBeNull();
  });

  it('lehnt einen schon benutzten Zeitschritt ab (kein zweites Mal)', async () => {
    const secret = newTotpSecret();
    const epoch = 1_800_000_000;
    const code = await generate({ secret, epoch });
    const schritt = await checkTotp(secret, code, 0, epoch);
    expect(await checkTotp(secret, code, schritt!, epoch)).toBeNull();
  });

  it('lehnt Eingaben ab, die keine sechs Ziffern sind', async () => {
    expect(await checkTotp(newTotpSecret(), '12345', 0)).toBeNull();
    expect(normaliseCode(' 123 456 ')).toBe('123456');
    expect(normaliseCode(undefined)).toBe('');
  });

  it('baut URI und QR-Code', () => {
    const uri = totpUri('JBSWY3DPEHPK3PXP', 'person@example.com');
    expect(uri).toContain('otpauth://totp/Infobildschirme:person%40example.com');
    expect(totpQrDataUrl(uri)).toMatch(/^data:image\/svg\+xml;base64,/);
  });
});
