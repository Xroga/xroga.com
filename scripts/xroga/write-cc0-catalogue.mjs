// Writes the names of the free (CC0) 3D models Builder can load, from the file list of
// github.com/Papyszoo/CC0-Public-Domain-Models at one commit. Usage:
//   gh api "repos/Papyszoo/CC0-Public-Domain-Models/git/trees/<commit>?recursive=1" > tree.json
//   gh api ... pack licences into licences.json as { "<pack>": "<licence>" }
//   node scripts/xroga/write-cc0-catalogue.mjs tree.json licences.json <commit>
import { readFileSync, writeFileSync } from 'node:fs';

const [treeFile, licenceFile, commit] = process.argv.slice(2);
const licences = JSON.parse(readFileSync(licenceFile, 'utf8'));
const packs = new Map();
for (const { path } of JSON.parse(readFileSync(treeFile, 'utf8')).tree) {
  const found = /^packs\/([^/]+)\/models\/(.+)\.glb$/.exec(path);
  if (!found || !/^cc0/i.test(licences[found[1]] || '')) continue;
  const [, pack, rest] = found, [folder, file] = rest.split('/');
  // Almost every model is <name>/<name>.glb, so only the name is kept; any other place is kept whole.
  packs.set(pack, [...(packs.get(pack) || []), folder === file ? folder : rest]);
}
const lines = [...packs].map(([pack, names]) => `${pack}=${names.join(',')}`).join('\n');
writeFileSync(new URL('../../frontend/src/lib/browserBuilder/cc0Catalogue.ts', import.meta.url),
  `/** Made by scripts/xroga/write-cc0-catalogue.mjs: change that, not this. All CC0 (public domain). */\n`
  + `export const CC0_COMMIT = '${commit}';\nexport const CC0_MODELS = ${JSON.stringify(lines)};\n`);
console.log(packs.size, 'packs', [...packs.values()].reduce((sum, names) => sum + names.length, 0), 'models');
