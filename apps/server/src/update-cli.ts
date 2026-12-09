// Signs an image update package (spec 6.6) with the manifest certificate of the worker:
//   node build-dienste/update-cli.js signieren <ordner> > <ordner>/update.json
// Runs in the worker container (certificate store and intermediate CA as there); the folder
// can be mounted read-only. Until the admin UI takes uploads (step 5), this is the way.
import { readSetting, requireSetting } from './lib/server/config.ts';
import { signiererLaden } from './lib/server/ca/erneuerung.ts';
import { paketPruefen, updateSignieren } from './lib/server/update/paket.ts';

async function main(args: string[]) {
  const [befehl, ordner, ...rest] = args;
  if (befehl !== 'signieren' || !ordner || rest.length > 0) {
    console.error('Aufruf: update-cli signieren <ordner> > <ordner>/update.json');
    process.exit(2);
  }
  const pfad = readSetting('ZERTIFIKATE_PFAD');
  if (!pfad) throw new Error('ZERTIFIKATE_PFAD fehlt (im Worker-Container aufrufen)');
  const signierer = await signiererLaden(pfad, requireSetting('CA_INTERMEDIATE_CERT'));
  if (!signierer)
    throw new Error('Kein Manifest-Zertifikat – läuft der Worker schon mit der Zwischen-CA?');
  console.error('Prüfe Paket (Prüfsummen, System entpackt) …');
  const { inhalt, text } = await paketPruefen(ordner);
  const umschlag = updateSignieren(text, signierer);
  process.stdout.write(JSON.stringify(umschlag) + '\n');
  console.error(
    `Signiert: Update ${inhalt.version}, System ${inhalt.system.sha256}, Kernel ${inhalt.kernel.sha256}`,
  );
}

main(process.argv.slice(2)).catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
