/**
 * Writes helpersAnimals.ts (the xroga-animals library) from a checkout of
 * github.com/majidmanzarpour/threejs-procedural-animals (MIT) and game/animalkit.js. three.js is passed in by the game. Run:
 *   node scripts/xroga/vendor-animals.mjs <path to the checkout>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';

const at = (path) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const source = resolve(process.argv[2] || '');
const commit = (() => {
  const head = readFileSync(join(source, '.git/HEAD'), 'utf8').trim();
  return head.startsWith('ref: ') ? readFileSync(join(source, '.git', head.slice(5)), 'utf8').trim() : head;
})();
// startWorker runs the library's own worker, so the worker needs no second copy of it.
const entry = `export * from './index.js'; export const startWorker = () => { require('./worker.js'); };`;
// One addition to the library's build step: params.shape scales the species' own proportion warps.
const changes = [
  ['const warps = [...(params.warps || [])];', "const warps = (params.warps || []).map((w) => ({ ...w, k: w.k * (params.shape?.[w.type === 'scaleAbout' ? 'head' : w.type] ?? 1) }));"],
];
const reshape = { name: 'reshape', setup(b) { b.onLoad({ filter: /build[\\/]pipeline\.js$/ }, (a) => ({ loader: 'js', contents: changes.reduce((s, [from, to]) => {
  if (!s.includes(from)) throw new Error('the build step changed: ' + from);
  return s.replace(from, () => to);
}, readFileSync(a.path, 'utf8').replace(/\r\n/g, '\n')) })); } };
const { outputFiles: [out] } = await build({ plugins: [reshape],  stdin: { contents: entry, resolveDir: join(source, 'src'), loader: 'js' }, bundle: true, write: false, format: 'iife', globalName: 'animals', external: ['three'], minify: true, charset: 'ascii', legalComments: 'none', logLevel: 'silent' });
// three.js 0.187 took shGetIrradianceAt out of its shaders: the fur carries its own.
const marker = 'uniform vec3 uEnvSH[9];';
if (!out.text.includes(marker)) throw new Error('the fur shader changed: ' + marker);
const SH = 'vec3 xrogaShAt( in vec3 n, in vec3 c[ 9 ] ) { return c[0] * 0.886227 + ( c[1] * n.y + c[2] * n.z + c[3] * n.x ) * 1.023328 + ( c[4] * n.x * n.y + c[5] * n.y * n.z + c[7] * n.x * n.z ) * 0.858086 + c[6] * ( 0.743125 * n.z * n.z - 0.247708 ) + c[8] * 0.429043 * ( n.x * n.x - n.y * n.y ); }';
// Sun lights are newer than the three.js many games load, which leaves the name undefined and the coat not compiled.
const SUN_IF = '#if NUM_SUN_LIGHTS > 0';
if (!out.text.includes(SUN_IF)) throw new Error('the sun light blocks changed: ' + SUN_IF);
const SUNS = "var xrogaSuns = THREE.ShaderChunk.lights_fragment_begin.indexOf('NUM_SUN_LIGHTS') < 0 ? '0' : 'NUM_SUN_LIGHTS';\n";
const code = SUNS + out.text.replaceAll('shGetIrradianceAt', 'xrogaShAt').replaceAll(marker, marker + ' ' + SH).replaceAll(SUN_IF, '#if ${xrogaSuns} > 0').trim();
const notice = readFileSync(join(source, 'LICENSE'), 'utf8').replace(/\r\n/g, '\n').trim();
const kit = ['mount.js', 'animalkit.js'].map((name) => readFileSync(at('frontend/src/lib/game/' + name), 'utf8').replace(/\r\n/g, '\n').replace(/^export \{.*\};\n?/m, '').trim()).join('\n\n');
const body = `/*\nAnimals: threejs-procedural-animals, ${commit}\n${notice}\n*/\nfunction animalLibrary(THREE) {\nvar require = function () { return THREE; };\n${code}\nreturn animals;\n}\n\n${kit}\n`;
const text = `/** xroga-animals, written into a build when it imports it (see helpers.ts). Made by scripts/xroga/vendor-animals.mjs: do not edit it here. */\nexport const XROGA_ANIMALS = { body: ${JSON.stringify(body)}, names: ['animalKit'], global: 'xrogaAnimals' };\n`;
writeFileSync(at('frontend/src/lib/browserBuilder/helpersAnimals.ts'), text);
console.log(`helpersAnimals.ts: ${Math.round(text.length / 1024)} KB from ${commit.slice(0, 10)}`);
