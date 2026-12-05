// CA tool for setup (spec 3.2). Runs once on a trusted machine, not on the server:
//   node src/ca-cli.ts wurzel <ordner>
//   node src/ca-cli.ts zwischen <wurzel.key.pem> <wurzel.crt.pem> <ordner>
//   node src/ca-cli.ts gateway <zwischen.key.pem> <zwischen.crt.pem> <ordner> <host[,host…]>
//   node src/ca-cli.ts manifest <zwischen.key.pem> <zwischen.crt.pem> <ordner>
//   node src/ca-cli.ts zeigen <zertifikat.pem>
// The root key belongs offline into the password vault; the intermediate key becomes the
// Docker secret ca_intermediate_key.
import { X509Certificate } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  createIntermediate,
  createRoot,
  issueGatewayCert,
  issueManifestCert,
  type PemPaar,
} from './lib/server/ca/ca.ts';

function schreiben(ordner: string, name: string, paar: PemPaar) {
  mkdirSync(ordner, { recursive: true, mode: 0o700 });
  const key = join(ordner, `${name}.key.pem`);
  const crt = join(ordner, `${name}.crt.pem`);
  for (const f of [key, crt]) {
    if (existsSync(f)) throw new Error(`${f} gibt es schon – nichts überschrieben.`);
  }
  writeFileSync(key, paar.keyPem, { mode: 0o600 });
  writeFileSync(crt, paar.certPem, { mode: 0o644 });
  console.log(`geschrieben: ${key}\ngeschrieben: ${crt}`);
}

function lesen(datei: string): string {
  return readFileSync(datei, 'utf8');
}

function zeigen(pem: string) {
  const c = new X509Certificate(pem);
  console.log(
    `Inhaber:    ${c.subject}\nAussteller: ${c.issuer}\nGültig ab:  ${c.validFrom}\nGültig bis: ${c.validTo}\nCA:         ${c.ca ? 'ja' : 'nein'}`,
  );
  if (c.subjectAltName) console.log(`Namen:      ${c.subjectAltName}`);
}

async function main(args: string[]) {
  const [befehl, ...rest] = args;
  switch (befehl) {
    case 'wurzel': {
      const [ordner] = rest;
      if (!ordner) break;
      schreiben(ordner, 'wurzel', await createRoot());
      console.log(
        '\nDen Schlüssel der Wurzel-CA verschlüsselt und offline im Passwort-Tresor ablegen,\ndann hier löschen. Er wird nur für eine neue Zwischen-CA gebraucht.',
      );
      return;
    }
    case 'zwischen': {
      const [key, crt, ordner] = rest;
      if (!key || !crt || !ordner) break;
      schreiben(
        ordner,
        'zwischen',
        await createIntermediate({ keyPem: lesen(key), certPem: lesen(crt) }),
      );
      console.log('\nzwischen.key.pem wird das Docker-Secret ca_intermediate_key.');
      return;
    }
    case 'gateway': {
      const [key, crt, ordner, hosts] = rest;
      if (!key || !crt || !ordner || !hosts) break;
      const liste = hosts
        .split(',')
        .map((h) => h.trim())
        .filter(Boolean);
      schreiben(
        ordner,
        'gateway',
        await issueGatewayCert({ keyPem: lesen(key), certPem: lesen(crt) }, liste),
      );
      console.log(
        '\ngateway.key.pem wird das Docker-Secret gateway_tls_key. Gültig 397 Tage – rechtzeitig erneuern.',
      );
      return;
    }
    case 'manifest': {
      const [key, crt, ordner] = rest;
      if (!key || !crt || !ordner) break;
      const paar = await issueManifestCert({ keyPem: lesen(key), certPem: lesen(crt) });
      // The player gets the certificate together with the intermediate CA.
      schreiben(ordner, 'manifest', { keyPem: paar.keyPem, certPem: paar.certPem + lesen(crt) });
      console.log(
        '\nmanifest.key.pem wird das Docker-Secret manifest_signatur_key. Gültig 397 Tage – rechtzeitig erneuern.',
      );
      return;
    }
    case 'zeigen': {
      const [datei] = rest;
      if (!datei) break;
      zeigen(lesen(datei));
      return;
    }
  }
  console.error(
    'Aufruf:\n  ca wurzel <ordner>\n  ca zwischen <wurzel.key.pem> <wurzel.crt.pem> <ordner>\n  ca gateway <zwischen.key.pem> <zwischen.crt.pem> <ordner> <host[,host…]>\n  ca manifest <zwischen.key.pem> <zwischen.crt.pem> <ordner>\n  ca zeigen <zertifikat.pem>',
  );
  process.exit(2);
}

main(process.argv.slice(2)).catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
