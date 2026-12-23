// Bau-Dienst (Spec 6.6): läuft als eigener Container neben der Anwendung, holt
// sich Bau-Aufträge aus der Verwaltung (Verwaltung › Updates › „Image bauen“) und baut mit
// dem Quellstand, der in diesem Image steckt – also immer genau die Version des Images.
// Einstellungen der IT (SSH-Schlüssel, VPN, WLAN, Update-Zertifikat) kommen aus /lokal.
// Er nimmt keine Verbindungen an, sondern fragt alle 15 s mit dem Token BAU_TOKEN nach.
import { spawn } from 'node:child_process';
import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as warten } from 'node:timers/promises';

const SERVER = (process.env.SERVER_URL ?? 'http://server:3000').replace(/\/$/, '');
const VERSION = process.env.BAU_VERSION ?? '';
const AUSGABE = process.env.AUSGABE ?? '/ausgabe';
const ABSTAND_MS = Number(process.env.BAU_ABSTAND_MS ?? 15_000);

// Das Token kommt als Umgebungsvariable; das Startskript liest es aus dem Docker-Secret
// (BAU_TOKEN_FILE), damit es nicht im Image oder in der Compose-Datei steht.
function token() {
  const t = process.env.BAU_TOKEN ?? '';
  if (!t) throw new Error('BAU_TOKEN fehlt (Docker-Secret bau_token leer?)');
  return t;
}

const kopf = () => ({ authorization: `Bearer ${token()}`, 'content-type': 'application/json' });

class Abgebrochen extends Error {}

async function senden(pfad, daten) {
  const r = await fetch(`${SERVER}/api/bau/v1/${pfad}`, {
    method: 'POST',
    headers: kopf(),
    body: daten === undefined ? undefined : JSON.stringify(daten),
  });
  if (r.status === 204) return null;
  // 409: the job does not run any more – the IT cancelled it in the admin UI (0.122.0)
  if (r.status === 409) throw new Abgebrochen(`${pfad}: Auftrag läuft nicht mehr`);
  if (!r.ok) throw new Error(`${pfad}: HTTP ${r.status}`);
  return r.json();
}

/**
 * Nach jedem Bau, auch nach einem fehlgeschlagenen: nur die Dateien dieses Auftrags behalten
 * (Player-Image und fehlerhafte Images braucht hier niemand, das Protokoll steht in der
 * Verwaltung) und den Arbeitsordner /work leeren (mehrere GB im Container).
 */
async function aufraeumen(version, behalten) {
  await rm('/work', { recursive: true, force: true });
  for (const name of await readdir(AUSGABE).catch(() => [])) {
    if (behalten.includes(name)) continue;
    if (name.startsWith('infobildschirme-installer_') && name.endsWith('.raw')) {
      // Sticks früherer Aufträge löscht die Anwendung nach 24 Stunden selbst.
      if (!name.includes(`_${version}`)) continue;
    }
    await rm(join(AUSGABE, name), { recursive: true, force: true });
  }
}

async function bauen(a) {
  if (a.version !== VERSION) {
    await senden(`auftrag/${a.id}/fertig`, {
      ok: false,
      meldung: `Der Bau-Dienst hat Version ${VERSION || 'unbekannt'}, bestellt ist ${a.version}. Bau-Dienst auf dieselbe Version wie den Server bringen.`,
    });
    return;
  }
  const args = [a.version];
  if (a.update) args.push('--update');
  if (a.installer) args.push('--installer');
  if (a.agent) args.push('--agent');
  let puffer = [];
  let abgebrochen = false;
  let prozess = null;
  // Stops the build with everything it started (own process group: mkosi, apt, …).
  const stoppen = () => {
    if (!prozess || prozess.exitCode !== null) return;
    try {
      process.kill(-prozess.pid, 'SIGTERM');
    } catch {
      prozess.kill('SIGTERM');
    }
  };
  const schicken = async () => {
    try {
      if (puffer.length > 0) {
        const zeilen = puffer.splice(0, 500).map((z) => z.slice(0, 2000));
        await senden(`auftrag/${a.id}/log`, { zeilen });
      } else {
        await senden(`auftrag/${a.id}/stand`);
      }
    } catch (err) {
      if (err instanceof Abgebrochen) {
        if (!abgebrochen) console.log(`Auftrag ${a.id}: in der Verwaltung abgebrochen.`);
        abgebrochen = true;
        stoppen();
        return;
      }
      console.error(`Protokoll nicht gesendet: ${err.message}`);
    }
  };
  const takt = setInterval(() => void schicken(), 5000);
  const status = await new Promise((fertig) => {
    const p = spawn('/usr/local/bin/infobildschirme-bauen', args, {
      env: { ...process.env, LOKAL: '/lokal' },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    });
    prozess = p;
    let rest = '';
    const lesen = (stueck) => {
      rest += stueck.toString('utf8');
      const teile = rest.split(/\r?\n/);
      rest = teile.pop() ?? '';
      for (const z of teile) {
        process.stdout.write(`${z}\n`);
        if (z.trim()) puffer.push(z);
      }
    };
    p.stdout.on('data', lesen);
    p.stderr.on('data', lesen);
    p.on('close', (code) => {
      if (rest.trim()) puffer.push(rest);
      fertig(code ?? 1);
    });
    p.on('error', (err) => {
      puffer.push(`Start fehlgeschlagen: ${err.message}`);
      fertig(1);
    });
  });
  clearInterval(takt);
  if (abgebrochen) {
    // nothing of a cancelled build is kept; the job is already ended in the admin UI
    await aufraeumen(a.version, []);
    return;
  }
  await schicken();
  const behalten = [];
  if (a.update) behalten.push(`infobildschirme-update_${a.version}.tar`);
  if (a.agent) behalten.push(`infobildschirme-agent_${a.version}.tar`);
  if (a.installer) behalten.push(`infobildschirme-installer_${a.version}.raw`);
  await aufraeumen(a.version, status === 0 ? behalten : []);
  await senden(`auftrag/${a.id}/fertig`, {
    ok: status === 0,
    meldung:
      status === 0 ? undefined : `Der Bau ist fehlgeschlagen (Code ${status}) – siehe Protokoll.`,
  });
}

console.log(`Bau-Dienst ${VERSION}: fragt ${SERVER} alle ${ABSTAND_MS / 1000} s nach Aufträgen.`);
// A job still marked as running was interrupted by our own restart (e.g. an update): end it
// at once instead of letting it hang for 3 hours (0.122.0). Retried until the server answers.
for (;;) {
  try {
    const r = await senden('start');
    if (r?.abgebrochen) console.log(`Bau-Dienst: ${r.abgebrochen} unterbrochenen Auftrag beendet.`);
    break;
  } catch (err) {
    // an older server does not know the call yet: carry on as before
    if (/HTTP 404/.test(err.message)) break;
    console.error(`Bau-Dienst: Start nicht gemeldet: ${err.message}`);
    await warten(ABSTAND_MS);
  }
}
for (;;) {
  try {
    const a = await senden('auftrag');
    if (a) {
      console.log(
        `Auftrag ${a.id}: ${a.version}${a.update ? ' Update' : ''}${a.installer ? ' Stick' : ''}${a.agent ? ' Agent-Paket' : ''}`,
      );
      await bauen(a);
      continue;
    }
  } catch (err) {
    console.error(`Bau-Dienst: ${err.message}`);
  }
  await warten(ABSTAND_MS);
}
