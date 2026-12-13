import * as client from 'openid-client';
import { z } from 'zod';
import { isLocal, type OidcSettings } from '../settings.ts';

export interface SsoStart {
  url: URL;
  state: string;
  nonce: string;
  codeVerifier: string;
}

export interface SsoClaims {
  sub: string;
  anzeigename: string;
  email: string | null;
  gruppen: string[];
}

let configuration: Promise<client.Configuration> | undefined;
let configuredFor: string | undefined;

function getConfiguration(s: OidcSettings): Promise<client.Configuration> {
  const key = `${s.issuer.href}|${s.clientId}`;
  if (!configuration || configuredFor !== key) {
    configuredFor = key;
    const local = isLocal(s.issuer);
    configuration = client
      .discovery(
        s.issuer,
        s.clientId,
        undefined,
        client.ClientSecretPost(s.clientSecret),
        // Plain http is only accepted for a local identity provider (tests, development).
        local ? { execute: [client.allowInsecureRequests] } : undefined,
      )
      .catch((err: unknown) => {
        configuration = undefined;
        throw err;
      });
  }
  return configuration;
}

/** Authorization Code flow with PKCE (S256), state and nonce. */
export async function startSso(s: OidcSettings): Promise<SsoStart> {
  const config = await getConfiguration(s);
  const codeVerifier = client.randomPKCECodeVerifier();
  const state = client.randomState();
  const nonce = client.randomNonce();
  const url = client.buildAuthorizationUrl(config, {
    redirect_uri: s.redirectUri,
    scope: 'openid profile email',
    code_challenge: await client.calculatePKCECodeChallenge(codeVerifier),
    code_challenge_method: 'S256',
    state,
    nonce,
  });
  return { url, state, nonce, codeVerifier };
}

const claimsSchema = z.object({
  sub: z.string().min(1).max(255),
  name: z.string().max(200).optional(),
  preferred_username: z.string().max(200).optional(),
  email: z.string().max(254).optional(),
});

/** Reads the groups claim; accepts an array of strings only. */
export function readGroups(claims: Record<string, unknown>, claim: string): string[] {
  const value = claims[claim];
  if (!Array.isArray(value)) return [];
  return value.filter((g): g is string => typeof g === 'string' && g.length > 0 && g.length <= 200);
}

export function toSsoClaims(raw: Record<string, unknown>, groupsClaim: string): SsoClaims {
  const c = claimsSchema.parse(raw);
  const email = c.email && z.email().safeParse(c.email).success ? c.email.toLowerCase() : null;
  const anzeigename = (c.name ?? c.preferred_username ?? email ?? c.sub).trim().slice(0, 120);
  return {
    sub: c.sub,
    anzeigename: anzeigename || c.sub,
    email,
    gruppen: readGroups(raw, groupsClaim),
  };
}

/** Exchanges the code and validates the ID token (signature, issuer, audience, nonce). */
export async function finishSso(
  s: OidcSettings,
  currentUrl: URL,
  checks: { state: string; nonce: string; codeVerifier: string },
): Promise<SsoClaims> {
  const config = await getConfiguration(s);
  const tokens = await client.authorizationCodeGrant(config, currentUrl, {
    pkceCodeVerifier: checks.codeVerifier,
    expectedState: checks.state,
    expectedNonce: checks.nonce,
    idTokenExpected: true,
  });
  const claims = tokens.claims();
  if (!claims) throw new Error('ID-Token fehlt');
  return toSsoClaims(claims as Record<string, unknown>, s.groupsClaim);
}

/** Permission for the group search (delegated: the IT person's own rights in the directory). */
export function graphScope(s: OidcSettings): string {
  if (!s.gruppensuche) throw new Error('Gruppensuche ist nicht eingerichtet');
  return `${s.gruppensuche.origin}${s.gruppensuche.pathname.replace(/\/$/, '')}/GroupMember.Read.All`;
}

/** Asks the identity provider for a short-lived token to search groups (from 0.78.0). */
export async function startGraph(s: OidcSettings): Promise<SsoStart> {
  const config = await getConfiguration(s);
  const codeVerifier = client.randomPKCECodeVerifier();
  const state = client.randomState();
  const nonce = client.randomNonce();
  const url = client.buildAuthorizationUrl(config, {
    redirect_uri: s.redirectUri,
    scope: `openid ${graphScope(s)}`,
    code_challenge: await client.calculatePKCECodeChallenge(codeVerifier),
    code_challenge_method: 'S256',
    state,
    nonce,
  });
  return { url, state, nonce, codeVerifier };
}

export interface GraphZugang {
  sub: string;
  token: string;
  /** Milliseconds the token stays valid. */
  gueltigMs: number;
}

/** Exchanges the code; the ID token proves whose token it is. */
export async function finishGraph(
  s: OidcSettings,
  currentUrl: URL,
  checks: { state: string; nonce: string; codeVerifier: string },
): Promise<GraphZugang> {
  const config = await getConfiguration(s);
  const tokens = await client.authorizationCodeGrant(config, currentUrl, {
    pkceCodeVerifier: checks.codeVerifier,
    expectedState: checks.state,
    expectedNonce: checks.nonce,
    idTokenExpected: true,
  });
  const sub = tokens.claims()?.sub;
  if (!sub) throw new Error('ID-Token fehlt');
  const sekunden = Math.min(Math.max(tokens.expiresIn() ?? 0, 0), 3600);
  return { sub, token: tokens.access_token, gueltigMs: sekunden * 1000 };
}
