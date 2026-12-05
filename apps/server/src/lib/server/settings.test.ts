import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadSettings } from './settings.ts';

const key = randomBytes(32).toString('base64');

describe('loadSettings', () => {
  it('liest Adresse, Schlüssel und OIDC', () => {
    const s = loadSettings({
      PUBLIC_URL: 'https://signage.example.com',
      SETTINGS_KEY: key,
      OIDC_ISSUER: 'https://idp.example.com',
      OIDC_CLIENT_ID: 'client',
      OIDC_CLIENT_SECRET: 'geheim',
    });
    expect(s.oidc?.redirectUri).toBe('https://signage.example.com/anmelden/sso/rueckruf');
    expect(s.oidc?.groupsClaim).toBe('groups');
    expect(s.oidc?.verwaltungGruppe).toBeNull();
  });

  it('ohne OIDC_ISSUER ist SSO aus', () => {
    expect(
      loadSettings({ PUBLIC_URL: 'http://localhost:5173', SETTINGS_KEY: key }).oidc,
    ).toBeNull();
  });

  it('verlangt https außer für localhost', () => {
    expect(() =>
      loadSettings({ PUBLIC_URL: 'http://signage.example.com', SETTINGS_KEY: key }),
    ).toThrow(/https/);
    expect(() =>
      loadSettings({
        PUBLIC_URL: 'https://signage.example.com',
        SETTINGS_KEY: key,
        OIDC_ISSUER: 'http://idp.example.com',
        OIDC_CLIENT_ID: 'c',
        OIDC_CLIENT_SECRET: 's',
      }),
    ).toThrow(/OIDC_ISSUER/);
  });

  it('verlangt einen gültigen App-Schlüssel', () => {
    expect(() =>
      loadSettings({ PUBLIC_URL: 'https://signage.example.com', SETTINGS_KEY: 'kurz' }),
    ).toThrow();
  });
});
