/**
 * Writes helpersWildlife.ts (the xroga-wildlife library) from a checkout of github.com/maxliebscher/animaJS (MIT),
 * a three.js checkout for its glTF loader, and game/wildlifekit.js. three.js itself is passed in by the game, and
 * the model packs are read from the same commit of the library when a game asks for an animal. Run:
 *   node scripts/xroga/vendor-wildlife.mjs <animaJS checkout> <three.js checkout>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';

const at = (path) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n').trim();
const source = resolve(process.argv[2] || '');
const three = resolve(process.argv[3] || '');
const commit = (() => {
  const head = read(join(source, '.git/HEAD'));
  return head.startsWith('ref: ') ? read(join(source, '.git', head.slice(5))) : head;
})();
const entry = `export { loadAnimalPack, loadAnimalSculpt, sculptKeys } from './loader.js';
export { addCloseDetail } from './detail.js';
export { makeAnimalMotion, makeAnimalGroup, makeAnimalView, makeSurface, makeFrame, animalSpecies } from './index.js';`;
const loader = { name: 'loader', setup(b) { b.onResolve({ filter: /^three\/addons\// }, (a) => ({ path: join(three, 'examples/jsm', a.path.slice('three/addons/'.length)) })); } };
const { outputFiles: [out] } = await build({ plugins: [loader], stdin: { contents: entry, resolveDir: join(source, 'src'), loader: 'js' }, bundle: true, write: false, format: 'iife', globalName: 'wildlife', external: ['three'], minify: true, charset: 'ascii', legalComments: 'none', logLevel: 'silent' });
const notices = [read(join(source, 'LICENSE')), read(join(source, 'assets/credits/InsectWorld.txt'))].join('\n\n');
// Pasted as text, so the close-view watcher goes in beside the kit and neither imports the other.
const kit = ['frontend/src/lib/game/modelcheck.js', 'frontend/src/lib/game/inspect.js', 'frontend/src/lib/game/wildlifekit.js']
  .map((file) => read(at(file)).replace(/^(import|export \{).*\n?/gm, '').trim()).join('\n\n');
const base = `https://raw.githubusercontent.com/maxliebscher/animaJS/${commit}/assets`;
const body = `/*\nWildlife: animaJS, ${commit}\n${notices}\n*/\nconst WILDLIFE_BASE = '${base}';\nfunction wildlifeLibrary(THREE) {\nvar require = function () { return THREE; };\n${out.text.trim()}\nreturn wildlife;\n}\n\n${kit}\n`;
const text = `/** xroga-wildlife, written into a build when it imports it (see helpers.ts). Made by scripts/xroga/vendor-wildlife.mjs: do not edit it here. */\nexport const XROGA_WILDLIFE = { body: ${JSON.stringify(body)}, names: ['wildlifeKit'], global: 'xrogaWildlife' };\n`;
writeFileSync(at('frontend/src/lib/browserBuilder/helpersWildlife.ts'), text);
console.log(`helpersWildlife.ts: ${Math.round(text.length / 1024)} KB from ${commit.slice(0, 10)}`);
