// Copy off-site (spec 12.2): S3-compatible object storage of the hoster, signed with AWS
// Signature Version 4 (no SDK: only PUT and DELETE are needed). Path style
// <endpoint>/<bucket>/<key> or virtual host <bucket>.<endpoint>/<key>.
import { createHash, createHmac } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { request as httpsRequest } from 'node:https';
import { request as httpRequest } from 'node:http';

export interface S3Ziel {
  endpoint: URL;
  bucket: string;
  region: string;
  zugriff: string;
  geheim: string;
  /** Prefix of the keys, e.g. "infobildschirme/" (may be empty). */
  praefix: string;
  /** Virtual-host addressing (<bucket>.<endpoint>/<key>) instead of the path style. */
  virtuell?: boolean;
}

const hmac = (key: Buffer | string, text: string) =>
  createHmac('sha256', key).update(text, 'utf8').digest();
const sha = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

/** RFC 3986 encoding as S3 expects it (slashes kept in the path). */
function kodieren(pfad: string): string {
  return pfad
    .split('/')
    .map((teil) =>
      encodeURIComponent(teil).replace(
        /[!'()*]/g,
        (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
      ),
    )
    .join('/');
}

/**
 * Signature V4 for one request: returns the headers to send (with Authorization).
 * `headers` must contain host; names are lower case.
 */
export function signieren(e: {
  methode: string;
  pfad: string;
  query?: string;
  headers: Record<string, string>;
  payloadHash: string;
  region: string;
  zugriff: string;
  geheim: string;
  zeit: Date;
  dienst?: string;
}): Record<string, string> {
  const amzDate = e.zeit
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
  const tag = amzDate.slice(0, 8);
  const dienst = e.dienst ?? 's3';
  const headers: Record<string, string> = {
    ...e.headers,
    'x-amz-content-sha256': e.payloadHash,
    'x-amz-date': amzDate,
  };
  const namen = Object.keys(headers)
    .map((n) => n.toLowerCase())
    .sort();
  const kanonisch = [
    e.methode,
    kodieren(e.pfad),
    e.query ?? '',
    namen.map((n) => `${n}:${String(headers[n]).trim().replace(/\s+/g, ' ')}\n`).join(''),
    namen.join(';'),
    e.payloadHash,
  ].join('\n');
  const bereich = `${tag}/${e.region}/${dienst}/aws4_request`;
  const text = ['AWS4-HMAC-SHA256', amzDate, bereich, sha(kanonisch)].join('\n');
  const schluessel = hmac(
    hmac(hmac(hmac(`AWS4${e.geheim}`, tag), e.region), dienst),
    'aws4_request',
  );
  const signatur = createHmac('sha256', schluessel).update(text, 'utf8').digest('hex');
  return {
    ...headers,
    authorization: `AWS4-HMAC-SHA256 Credential=${e.zugriff}/${bereich}, SignedHeaders=${namen.join(';')}, Signature=${signatur}`,
  };
}

function senden(
  ziel: S3Ziel,
  methode: 'PUT' | 'DELETE',
  key: string,
  koerper: { pfad: string; groesse: number; sha256: string } | null,
): Promise<void> {
  const basis = ziel.endpoint.pathname.replace(/\/$/, '');
  const pfad = ziel.virtuell
    ? `${basis}/${ziel.praefix}${key}`
    : `${basis}/${ziel.bucket}/${ziel.praefix}${key}`;
  const host = ziel.virtuell ? `${ziel.bucket}.${ziel.endpoint.host}` : ziel.endpoint.host;
  const headers = signieren({
    methode,
    pfad,
    headers: {
      host,
      ...(koerper ? { 'content-length': String(koerper.groesse) } : {}),
    },
    payloadHash: koerper?.sha256 ?? sha(''),
    region: ziel.region,
    zugriff: ziel.zugriff,
    geheim: ziel.geheim,
    zeit: new Date(),
  });
  const req = (ziel.endpoint.protocol === 'https:' ? httpsRequest : httpRequest)({
    method: methode,
    host: ziel.virtuell ? `${ziel.bucket}.${ziel.endpoint.hostname}` : ziel.endpoint.hostname,
    port: ziel.endpoint.port || undefined,
    path: kodieren(pfad),
    headers,
    timeout: 10 * 60_000,
  });
  return new Promise((resolve, reject) => {
    req.on('response', (res) => {
      let text = '';
      res.on('data', (d: Buffer) => {
        if (text.length < 2000) text += d.toString();
      });
      res.on('end', () => {
        const s = res.statusCode ?? 0;
        if (s >= 200 && s < 300) resolve();
        else {
          // error codes of S3 are plain words; anything else is dropped
          const code = /<Code>([A-Za-z]{1,60})<\/Code>/.exec(text)?.[1];
          reject(new Error(`Object Storage antwortet mit ${s}${code ? ` (${code})` : ''}`));
        }
      });
    });
    req.on('timeout', () => req.destroy(new Error('Zeitüberschreitung beim Object Storage')));
    req.on('error', reject);
    if (koerper) createReadStream(koerper.pfad).on('error', reject).pipe(req);
    else req.end();
  });
}

/** Single PUT: S3 allows at most 5 GB per object. */
export const MAX_OBJEKT_BYTES = 5 * 1024 ** 3;

export async function hochladen(
  ziel: S3Ziel,
  key: string,
  pfad: string,
  sha256: string,
): Promise<void> {
  const { size } = await stat(pfad);
  if (size > MAX_OBJEKT_BYTES) {
    throw new Error(`${key} ist größer als 5 GB und kann nicht außer Haus kopiert werden.`);
  }
  await senden(ziel, 'PUT', key, { pfad, groesse: size, sha256 });
}

export async function loeschen(ziel: S3Ziel, key: string): Promise<void> {
  await senden(ziel, 'DELETE', key, null);
}
