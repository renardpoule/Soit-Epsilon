// À lancer avant chaque mise en ligne : node outils/version.mjs
// Calcule la version à partir du contenu des fichiers et l'écrit dans sw.js et js/version.js.
// Le téléphone voit que sw.js a changé et prend la nouvelle version.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const racine = path.resolve(import.meta.dirname, '..');
const lister = (d) => fs.readdirSync(path.join(racine, d)).map((f) => `${d}/${f}`);
const fichiers = [
  'index.html', 'style.css', 'manifest.webmanifest', 'cartes.json',
  'katex/katex.min.js', 'katex/katex.min.css',
  ...['js', 'katex/fonts', 'polices', 'icones'].flatMap(lister),
].filter((f) => !f.endsWith('.txt')).sort();

const h = createHash('sha256');
for (const f of fichiers) {
  if (f !== 'js/version.js') h.update(f).update(fs.readFileSync(path.join(racine, f)));
}
const version = h.digest('hex').slice(0, 8);
if (!fichiers.includes('js/version.js')) fichiers.push('js/version.js');

fs.writeFileSync(path.join(racine, 'js/version.js'), `export const VERSION = '${version}';\n`);
const sw = path.join(racine, 'sw.js');
fs.writeFileSync(sw, fs.readFileSync(sw, 'utf8')
  .replace(/const VERSION = .*;/, `const VERSION = '${version}';`)
  .replace(/const FICHIERS = \[[\s\S]*?\];/, `const FICHIERS = [\n  './',\n${fichiers.map((f) => `  './${f}',`).join('\n')}\n];`));
console.log(`Version ${version}, ${fichiers.length} fichiers hors ligne`);
