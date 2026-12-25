// Image and agent updates (spec 6.6) on the command line: Verwaltung › Updates without a browser.
// Runs in the worker container (database as owner, media store, manifest certificate):
//   update-cli hochladen <ordner>          check, sign, store (not released yet)
//   update-cli freigeben <version> <ring> [agent]
//                                          ring 0 staging, 1 pilot, 2 all; "zurueck" withdraws;
//                                          "agent": the agent package of this version
//   update-cli ring <S-03> <ring>          ring of a screen (default 2)
//   update-cli stand                       updates and the state of every screen
//   update-cli signieren <ordner>          only sign (update.json to stdout, by hand per SSH)
import pg from 'pg';
import { databaseUrl, readSetting, requireSetting } from './lib/server/config.ts';
import { signiererLaden } from './lib/server/ca/erneuerung.ts';
import { medienPfad } from './lib/server/medien/ablage.ts';
import { paketLesen, updateName } from './lib/server/update/agent-paket.ts';
import { updateSignieren } from './lib/server/update/paket.ts';
import type { Ring } from './lib/server/update/verteilen.ts';
import {
  freigeben,
  paketHochladen,
  ringSetzen,
  uebersicht,
} from './lib/server/update/verwalten.ts';

const AUFRUF = `Aufruf:
  update-cli hochladen <ordner>
  update-cli freigeben <version> <0|1|2|zurueck> [agent]
  update-cli ring <S-03> <0|1|2>
  update-cli stand
  update-cli signieren <ordner> > <ordner>/update.json`;

async function signierer() {
  const pfad = readSetting('ZERTIFIKATE_PFAD');
  if (!pfad) throw new Error('ZERTIFIKATE_PFAD fehlt (im Worker-Container aufrufen)');
  const s = await signiererLaden(pfad, requireSetting('CA_INTERMEDIATE_CERT'));
  if (!s) throw new Error('Kein Manifest-Zertifikat – läuft der Worker schon mit der Zwischen-CA?');
  return s;
}

function ring(wert: string | undefined, zurueck: boolean): Ring | null {
  if (zurueck && wert === 'zurueck') return null;
  if (wert === '0' || wert === '1' || wert === '2') return Number(wert) as Ring;
  throw new Error(`Ring muss 0, 1 oder 2 sein${zurueck ? ' (oder „zurueck“)' : ''}`);
}

async function mitDatenbank<T>(fn: (pool: pg.Pool) => Promise<T>): Promise<T> {
  const pool = new pg.Pool({ connectionString: databaseUrl('MIGRATION_DATABASE'), max: 1 });
  try {
    return await fn(pool);
  } finally {
    await pool.end();
  }
}

async function main(args: string[]): Promise<number> {
  const [befehl, a, b, art, ...rest] = args;
  if (rest.length > 0 || (art !== undefined && (befehl !== 'freigeben' || art !== 'agent')))
    return (console.error(AUFRUF), 2);
  switch (befehl) {
    case 'signieren': {
      if (!a || b) break;
      const s = await signierer();
      console.error('Prüfe Paket (Prüfsummen, System entpackt) …');
      const u = await paketLesen(a);
      process.stdout.write(JSON.stringify(updateSignieren(u.text, s)) + '\n');
      console.error(`Signiert: ${updateName(u.art, u.version)}, ${u.dateien[0]!.sha256}`);
      return 0;
    }
    case 'hochladen': {
      if (!a || b) break;
      const root = medienPfad();
      if (!root) throw new Error('MEDIEN_PFAD fehlt (im Worker-Container aufrufen)');
      const s = await signierer();
      console.log('Prüfe Paket (Prüfsummen, System entpackt) …');
      const u = await mitDatenbank((pool) => paketHochladen(pool, root, a, s));
      console.log(
        `${updateName(u.art, u.version)} hochgeladen (${u.dateien[0]!.sha256}).\nFreigeben: update-cli freigeben ${u.version} 0${u.art === 'agent' ? ' agent' : ''}`,
      );
      return 0;
    }
    case 'freigeben': {
      if (!a || !b) break;
      const r = ring(b, true);
      const paket = art === 'agent' ? 'agent' : 'image';
      await mitDatenbank((pool) => freigeben(pool, a, r, paket));
      const name = updateName(paket, a);
      console.log(r === null ? `${name} zurückgezogen.` : `${name} freigegeben bis Ring ${r}.`);
      return 0;
    }
    case 'ring': {
      if (!a || !b) break;
      const r = ring(b, false)!;
      await mitDatenbank((pool) => ringSetzen(pool, a, r));
      console.log(`${a} ist jetzt in Ring ${r}.`);
      return 0;
    }
    case 'stand': {
      if (a) break;
      const u = await mitDatenbank(uebersicht);
      console.log('Updates:');
      for (const x of u.updates) {
        console.log(
          `  ${x.art.padEnd(6)} ${x.version.padEnd(14)} ${x.ring === null ? 'nicht freigegeben' : `Ring ${x.ring}`}`,
        );
      }
      console.log('Bildschirme:');
      for (const x of u.bildschirme) {
        const version = x.player_version?.replace('infobildschirme-agent/', '') ?? '–';
        const stand = [
          x.zustand && `${x.update_version} ${x.zustand}${x.meldung ? `: ${x.meldung}` : ''}`,
          x.agent_zustand &&
            `Agent ${x.agent_update_version} ${x.agent_zustand}${x.agent_meldung ? `: ${x.agent_meldung}` : ''}`,
        ]
          .filter(Boolean)
          .join(', ');
        console.log(
          `  ${x.kuerzel.padEnd(6)} Ring ${x.ring}  ${version.padEnd(14)} ${(x.image ?? '–').padEnd(20)} ${stand}  (${x.name})`,
        );
      }
      return 0;
    }
  }
  console.error(AUFRUF);
  return 2;
}

main(process.argv.slice(2))
  .then((code) => process.exit(code))
  .catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
