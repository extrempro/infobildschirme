// Minimal OpenID Connect provider for tests only: discovery, JWKS, authorize (choice of test
// persons), token (code + PKCE S256 + client secret). Never used outside the E2E tests.
import { createHash, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

export interface MockPerson {
  sub: string;
  name: string;
  email: string;
  groups: string[];
}

export const PERSONEN: Record<string, MockPerson> = {
  it: { sub: 'mock-it', name: '[Name IT]', email: 'it@example.com', groups: ['grp-it'] },
  redaktion: {
    sub: 'mock-redaktion',
    name: '[Name Redaktion]',
    email: 'redaktion@example.com',
    groups: ['grp-redaktion-oeffentlich'],
  },
  ohne: { sub: 'mock-ohne', name: '[Name ohne Rolle]', email: 'ohne@example.com', groups: [] },
};

interface Pending {
  person: MockPerson;
  clientId: string;
  redirectUri: string;
  nonce: string;
  challenge: string;
}

const escapeHtml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

export async function startOidcMock(opts: {
  port: number;
  clientId: string;
  clientSecret: string;
}): Promise<Server> {
  const issuer = `http://localhost:${opts.port}`;
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'test', alg: 'RS256', use: 'sig' };
  const codes = new Map<string, Pending>();
  // access tokens handed out, for the group search (from 0.78.0)
  const zugaenge = new Set<string>();

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', issuer);
    const send = (status: number, body: unknown, type = 'application/json') => {
      res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
      res.end(typeof body === 'string' ? body : JSON.stringify(body));
    };

    if (url.pathname === '/.well-known/openid-configuration') {
      return send(200, {
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        jwks_uri: `${issuer}/jwks`,
        response_types_supported: ['code'],
        subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'],
        code_challenge_methods_supported: ['S256'],
        token_endpoint_auth_methods_supported: ['client_secret_post'],
      });
    }
    if (url.pathname === '/jwks') return send(200, { keys: [jwk] });

    if (url.pathname === '/authorize') {
      const p = url.searchParams;
      if (p.get('client_id') !== opts.clientId || p.get('code_challenge_method') !== 'S256') {
        return send(400, 'invalid request', 'text/plain');
      }
      const wahl = p.get('person');
      if (!wahl) {
        const links = Object.entries(PERSONEN)
          .map(([k, v]) => {
            const q = new URLSearchParams(p);
            q.set('person', k);
            return `<li><a href="/authorize?${escapeHtml(q.toString())}">Als ${escapeHtml(v.name)} anmelden</a></li>`;
          })
          .join('');
        return send(
          200,
          `<!doctype html><html lang="de"><title>Test-IdP</title><h1>Test-IdP</h1><ul>${links}</ul></html>`,
          'text/html',
        );
      }
      const person = PERSONEN[wahl];
      if (!person) return send(400, 'unknown person', 'text/plain');
      const code = randomBytes(16).toString('hex');
      codes.set(code, {
        person,
        clientId: opts.clientId,
        redirectUri: p.get('redirect_uri') ?? '',
        nonce: p.get('nonce') ?? '',
        challenge: p.get('code_challenge') ?? '',
      });
      const back = new URL(p.get('redirect_uri') ?? '');
      back.searchParams.set('code', code);
      back.searchParams.set('state', p.get('state') ?? '');
      back.searchParams.set('iss', issuer);
      res.writeHead(302, { location: back.toString() });
      return res.end();
    }

    if (url.pathname === '/token' && req.method === 'POST') {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const body = new URLSearchParams(raw);
      const pending = codes.get(body.get('code') ?? '');
      codes.delete(body.get('code') ?? '');
      const verifier = body.get('code_verifier') ?? '';
      const challenge = createHash('sha256').update(verifier).digest('base64url');
      if (
        !pending ||
        body.get('client_id') !== opts.clientId ||
        body.get('client_secret') !== opts.clientSecret ||
        body.get('redirect_uri') !== pending.redirectUri ||
        challenge !== pending.challenge
      ) {
        return send(400, { error: 'invalid_grant' });
      }
      const idToken = await new SignJWT({
        name: pending.person.name,
        email: pending.person.email,
        groups: pending.person.groups,
        nonce: pending.nonce,
      })
        .setProtectedHeader({ alg: 'RS256', kid: 'test' })
        .setIssuer(issuer)
        .setAudience(opts.clientId)
        .setSubject(pending.person.sub)
        .setIssuedAt()
        .setExpirationTime('5m')
        .sign(privateKey);
      const accessToken = randomBytes(16).toString('hex');
      zugaenge.add(accessToken);
      return send(200, {
        access_token: accessToken,
        token_type: 'Bearer',
        expires_in: 300,
        id_token: idToken,
      });
    }
    // Group search like Microsoft Graph: GET /graph/v1.0/groups?$search="displayName:…"
    if (url.pathname === '/graph/v1.0/groups' && req.method === 'GET') {
      const auth = req.headers.authorization ?? '';
      if (!auth.startsWith('Bearer ') || !zugaenge.has(auth.slice(7))) {
        return send(401, { error: { code: 'InvalidAuthenticationToken' } });
      }
      if (req.headers.consistencylevel !== 'eventual') {
        return send(400, { error: { code: 'Request_UnsupportedQuery' } });
      }
      const m = /^"displayName:(.*)"$/.exec(url.searchParams.get('$search') ?? '');
      const text = (m?.[1] ?? '').toLowerCase();
      const alle = [
        { id: 'grp-it', displayName: 'IT-Abteilung', description: 'Platzhalter-Gruppe' },
        { id: 'grp-redaktion-oeffentlich', displayName: 'Redaktion Öffentlich', description: null },
        { id: 'grp-personal-foyer', displayName: 'Personal Foyer', description: 'Vorderhaus' },
      ];
      return send(200, { value: alle.filter((g) => g.displayName.toLowerCase().includes(text)) });
    }
    send(404, 'not found', 'text/plain');
  });

  await new Promise<void>((resolve) => server.listen(opts.port, '127.0.0.1', resolve));
  return server;
}
