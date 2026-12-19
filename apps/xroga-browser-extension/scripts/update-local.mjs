// Builds the extension and refreshes the one folder Chrome loads it from, so an update is only "Reload" in Chrome.
import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { writeBuildInfo } from './lib/build-info.mjs';

const target = process.env.XROGA_EXTENSION_FOLDER || join(homedir(), 'Xroga-Extension');
execSync('npx wxt build', { stdio: 'inherit' });
// Only ever replace a folder that is empty or already holds this extension.
if (existsSync(target) && readdirSync(target).length) {
  const manifest = join(target, 'manifest.json');
  if (!existsSync(manifest) || !readFileSync(manifest, 'utf8').includes('Xroga')) throw new Error(`${target} holds something else.`);
  for (const name of readdirSync(target)) rmSync(join(target, name), { recursive: true, force: true });
}
mkdirSync(target, { recursive: true });
cpSync('dist', target, { recursive: true });
writeBuildInfo(target);
console.log(`Updated ${target}. Press Reload on Xroga in chrome://extensions.`);
