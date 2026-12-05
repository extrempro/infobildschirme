import { describe, expect, it, vi } from 'vitest';
import { shortenIp, writeAudit } from './audit.ts';

describe('shortenIp', () => {
  it('kürzt IPv4 auf /24', () => {
    expect(shortenIp('10.0.0.123')).toBe('10.0.0.0');
    expect(shortenIp('::ffff:10.0.0.7')).toBe('10.0.0.0');
  });

  it('kürzt IPv6 auf /48', () => {
    expect(shortenIp('2001:db8:1234:5678::1')).toBe('2001:db8:1234::');
    expect(shortenIp('2001:db8::1')).toBe('2001:db8:0::');
    expect(shortenIp('::1')).toBe('0:0:0::');
  });

  it('gibt bei leeren oder ungültigen Werten null zurück', () => {
    expect(shortenIp(null)).toBeNull();
    expect(shortenIp('kein-ip')).toBeNull();
  });
});

describe('writeAudit', () => {
  it('schreibt parametrisiert mit gekürzter IP', async () => {
    const query = vi.fn(async () => undefined);
    await writeAudit(
      { query },
      {
        benutzer: { id: 'u1', anzeigename: '[Name]' },
        modul: 'anmeldung',
        aktion: 'angemeldet',
        ergebnis: 'ok',
        details: { methode: 'sso' },
        ip: '10.0.0.99',
      },
    );
    const [sql, values] = query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toContain('INSERT INTO audit_log');
    expect(values).toEqual([
      'u1',
      '[Name]',
      null,
      'anmeldung',
      'angemeldet',
      null,
      'ok',
      '{"methode":"sso"}',
      '10.0.0.0',
    ]);
  });
});
