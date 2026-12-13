import { parseKey } from './auth/crypto.ts';
import { readSetting, requireSetting } from './config.ts';

export interface OidcSettings {
  issuer: URL;
  clientId: string;
  clientSecret: string;
  /** Claim with the group IDs of the person (default: groups). */
  groupsClaim: string;
  /** Group that always gives the role Verwaltung (bootstrap, spec 4.2). */
  verwaltungGruppe: string | null;
  redirectUri: string;
  /**
   * Group search in the administration (from 0.78.0): base address of Microsoft Graph, e.g.
   * https://graph.microsoft.com. Null = off; the group is then typed in by hand.
   */
  gruppensuche: URL | null;
}

export interface CaSettings {
  /** Public certificates (PEM). */
  rootCertPem: string;
  intermediateCertPem: string;
  /** Key of the intermediate CA (Docker secret). Never in the repository or the database. */
  intermediateKeyPem: string;
  /** Address the players connect to after pairing, e.g. wss://gateway.signage.example.com:8443/v1/verbinden */
  gatewayUrl: string;
}

export interface AppSettings {
  publicUrl: URL;
  /** Key for secrets stored in the database (TOTP), Docker secret settings_key. */
  settingsKey: Buffer;
  oidc: OidcSettings | null;
  /** Without CA settings pairing is switched off. */
  ca: CaSettings | null;
}

export function loadSettings(env: NodeJS.ProcessEnv = process.env): AppSettings {
  const publicUrl = new URL(requireSetting('PUBLIC_URL', env));
  if (publicUrl.protocol !== 'https:' && !isLocal(publicUrl)) {
    throw new Error('PUBLIC_URL muss https verwenden (außer localhost)');
  }
  const settingsKey = parseKey(requireSetting('SETTINGS_KEY', env));

  const issuer = readSetting('OIDC_ISSUER', env);
  let oidc: OidcSettings | null = null;
  if (issuer) {
    const issuerUrl = new URL(issuer);
    if (issuerUrl.protocol !== 'https:' && !isLocal(issuerUrl)) {
      throw new Error('OIDC_ISSUER muss https verwenden (außer localhost)');
    }
    oidc = {
      issuer: issuerUrl,
      clientId: requireSetting('OIDC_CLIENT_ID', env),
      clientSecret: requireSetting('OIDC_CLIENT_SECRET', env),
      groupsClaim: readSetting('OIDC_GROUPS_CLAIM', env) ?? 'groups',
      verwaltungGruppe: readSetting('OIDC_VERWALTUNG_GRUPPE', env) ?? null,
      redirectUri: new URL('/anmelden/sso/rueckruf', publicUrl).toString(),
      gruppensuche: null,
    };
    const graph = readSetting('OIDC_GRUPPENSUCHE', env);
    if (graph) {
      const graphUrl = new URL(graph);
      if (graphUrl.protocol !== 'https:' && !isLocal(graphUrl)) {
        throw new Error('OIDC_GRUPPENSUCHE muss https verwenden (außer localhost)');
      }
      oidc.gruppensuche = graphUrl;
    }
  }
  let ca: CaSettings | null = null;
  const intermediateKeyPem = readSetting('CA_INTERMEDIATE_KEY', env);
  if (intermediateKeyPem) {
    const gatewayUrl = new URL(requireSetting('GATEWAY_URL', env));
    if (gatewayUrl.protocol !== 'wss:') throw new Error('GATEWAY_URL muss mit wss:// beginnen');
    ca = {
      rootCertPem: requireSetting('CA_ROOT_CERT', env),
      intermediateCertPem: requireSetting('CA_INTERMEDIATE_CERT', env),
      intermediateKeyPem,
      gatewayUrl: gatewayUrl.toString(),
    };
  }
  return { publicUrl, settingsKey, oidc, ca };
}

export function isLocal(url: URL): boolean {
  return url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]';
}

let cached: AppSettings | undefined;

export function settings(): AppSettings {
  cached ??= loadSettings();
  return cached;
}
