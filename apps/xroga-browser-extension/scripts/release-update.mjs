// Builds the extension and publishes nothing: it writes a signed release (the zip and latest.json) into an output folder. Upload both files to the
// update host to roll the build out. The private key never enters the repo: XROGA_UPDATE_KEY_FILE points at it (default ~/.xroga-release/update-private.jwk).
import { execSync } from 'node:child_process';
import { createHash, createPrivateKey, sign } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative } from 'node:path';
import { writeBuildInfo } from './lib/build-info.mjs';
import { zip } from './lib/zip-write.mjs';

const out = process.env.XROGA_RELEASE_OUT || join(homedir(), 'xroga-releases');
const keyFile = process.env.XROGA_UPDATE_KEY_FILE || join(homedir(), '.xroga-release', 'update-private.jwk');
const privateKey = createPrivateKey({ key: JSON.parse(readFileSync(keyFile, 'utf8')), format: 'jwk' });

if (!process.argv.includes('--no-build')) execSync('npx wxt build', { stdio: 'inherit' });
const { build, commit } = writeBuildInfo('dist', process.env.XROGA_RELEASE_BUILD ? Number(process.env.XROGA_RELEASE_BUILD) : undefined);

const walk = dir => readdirSync(dir).flatMap(n => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
const files = walk('dist').sort().map(p => ({ name: `Xroga-Extension/${relative('dist', p).split('\\').join('/')}`, data: readFileSync(p) }));
const archive = zip(files);

const descriptor = { build, commit, sha256: createHash('sha256').update(archive).digest('hex'), size: archive.length, zip: `xroga-extension-${build}.zip` };
const text = ['xroga-extension-update/1', descriptor.build, descriptor.commit, descriptor.sha256, descriptor.size, descriptor.zip].join('\n');
descriptor.signature = sign('sha256', Buffer.from(text), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');

mkdirSync(out, { recursive: true });
writeFileSync(join(out, descriptor.zip), archive);
writeFileSync(join(out, 'latest.json'), JSON.stringify(descriptor, null, 2));
console.log(`Release ${build} (${commit}) written to ${out}: ${descriptor.zip} (${(archive.length / 1048576).toFixed(1)} MB) and latest.json. Not uploaded.`);
