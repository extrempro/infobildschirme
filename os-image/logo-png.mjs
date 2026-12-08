// Wandelt das Logo (SVG) für das Startbild in PNG um; Plymouth kann kein SVG.
// Aufruf: node os-image/logo-png.mjs <logo.svg> <logo.png>
// Nutzt sharp aus apps/server (dort ohnehin vorhanden).
import { createRequire } from 'node:module';

const require = createRequire(new URL('../apps/server/package.json', import.meta.url));
const sharp = require('sharp');

const [eingabe, ausgabe] = process.argv.slice(2);
if (!eingabe || !ausgabe) {
  console.error('Aufruf: node os-image/logo-png.mjs <logo.svg> <logo.png>');
  process.exit(2);
}
// Groß genug für 4K (ein Fünftel von 2160 px); das Startbild verkleinert passend.
await sharp(eingabe, { density: 300 })
  .resize({ width: 2304, height: 432, fit: 'inside', withoutEnlargement: false })
  .png()
  .toFile(ausgabe);
