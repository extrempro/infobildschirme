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
    expect(s.oidc?.gruppensuche).toBeNull();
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

describe('CA-Einstellungen', () => {
  const basis = { PUBLIC_URL: 'https://signage.example.com', SETTINGS_KEY: key };
  it('ohne Schlüssel der Zwischen-CA ist das Koppeln aus', () => {
    expect(loadSettings(basis).ca).toBeNull();
  });

  it('liest Zertifikate, Schlüssel und Gateway-Adresse', () => {
    const s = loadSettings({
      ...basis,
      CA_INTERMEDIATE_KEY: 'k',
      CA_INTERMEDIATE_CERT: 'z',
      CA_ROOT_CERT: 'w',
      GATEWAY_URL: 'wss://gateway.signage.example.com:8443/v1/verbinden',
    });
    expect(s.ca?.gatewayUrl).toBe('wss://gateway.signage.example.com:8443/v1/verbinden');
  });

  it('verlangt wss:// für das Gateway', () => {
    expect(() =>
      loadSettings({
        ...basis,
        CA_INTERMEDIATE_KEY: 'k',
        CA_INTERMEDIATE_CERT: 'z',
        CA_ROOT_CERT: 'w',
        GATEWAY_URL: 'https://x.example.com',
      }),
    ).toThrow(/wss/);
  });
  it('Gruppensuche nur mit https (außer localhost)', () => {
    const basis = {
      PUBLIC_URL: 'https://signage.example.com',
      SETTINGS_KEY: key,
      OIDC_ISSUER: 'https://idp.example.com',
      OIDC_CLIENT_ID: 'client',
      OIDC_CLIENT_SECRET: 'geheim',
    };
    expect(
      loadSettings({ ...basis, OIDC_GRUPPENSUCHE: 'https://graph.example.com' }).oidc?.gruppensuche
        ?.href,
    ).toBe('https://graph.example.com/');
    expect(() => loadSettings({ ...basis, OIDC_GRUPPENSUCHE: 'http://graph.example.com' })).toThrow(
      /https/,
    );
  });
});
