#!/usr/bin/env node
// Ready 3D engines, so nobody needs a compiler. Built by Xroga, unchanged, from their authors' MIT sources.
//
//   node engines.mjs get geomeshy|rootcause|bonedry     downloads, checks and prints where the program is
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const FROM = 'https://github.com/Xroga/xroga.com/releases/download/engines-v1';
const SHA256 = {
  'bonedry-linux-x64': '83f0fa7db716f255345cacc33e7c07e2a7a3823b63e214e729e3740c6f92e8fe',
  'bonedry-windows-x64.exe': '5723e2dfc36e1a95ecac8fa877696ba541c382457fa5229e8bb4a09b1354238e',
  'geomeshy-linux-x64': '21c5e72d4c75798565aafbe87580ec356c1b96bebf420fde68d5a06e81ae1322',
  'geomeshy-windows-x64.exe': 'fded4945e6dfbd443e2597cfceae4c1ea23e47bed851baab988f6d28104a9b25',
  'rootcause-linux-x64': '92e6ad5367816239aef99187beec30184421c47a9e05feaf8e8b1f2a9f879f0d',
  'rootcause-windows-x64.exe': 'f5a4c23a7acad92e9435d3153bf13143ce2042ad9e875152eac0c9503e14b0c2',
};

const [what, name] = process.argv.slice(2);
const system = process.arch === 'x64' || process.platform === 'win32' ? { win32: 'windows-x64.exe', linux: 'linux-x64' }[process.platform] : undefined;
const file = `${name}-${system}`;
if (what !== 'get' || !['geomeshy', 'rootcause', 'bonedry'].includes(name)) {
  console.log('write: node engines.mjs get geomeshy|rootcause|bonedry');
  process.exitCode = 2;
} else if (!SHA256[file]) {
  console.log(`there is no ready build of ${name} for this computer; build it from source with cargo (see its README)`);
  process.exitCode = 1;
} else {
  const to = join(HERE, file);
  const right = (bytes) => createHash('sha256').update(bytes).digest('hex') === SHA256[file];
  if (!existsSync(to) || !right(readFileSync(to))) {
    const response = await fetch(`${FROM}/${file}`, { signal: AbortSignal.timeout(600000) });
    if (!response.ok) throw new Error(`the download failed (${response.status})`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!right(bytes)) throw new Error('the download does not match its checksum; nothing was saved');
    writeFileSync(to, bytes);
    if (process.platform !== 'win32') chmodSync(to, 0o755);
  }
  console.log(`${to}\nIts guide: ${FROM}/${name}-SKILL.md (geomeshy and bonedry); licences: ${FROM}/${name}-LICENSES.txt`);
}
