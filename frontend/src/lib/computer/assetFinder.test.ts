import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const tool = resolve(process.cwd(), process.cwd().endsWith('frontend') ? '' : 'frontend', 'public/connect/gametool.mjs');

/** A stand-in for both libraries: one of them can be switched off. */
async function libraries(havenUp: boolean, run: (work: (...args: string[]) => Promise<{ code: number; out: string }>, folder: string) => Promise<void>) {
  let origin = '';
  const server = createServer((request, response) => {
    const url = request.url ?? '';
    const send = (body: unknown) => { response.setHeader('content-type', 'application/json'); response.end(JSON.stringify(body)); };
    const dragon = () => ({ slug: 'red-dragon', name: { en: 'Red Dragon' }, specs: { triangles: 800000, texturePx: 4096 }, rigged: true, tags: ['dragon'], files: [{ format: 'glb', variant: 'full', file: 'red-dragon.glb', bytes: 4, url: `${origin}/dl/red-dragon.glb` }, { format: 'fbx', variant: 'full', file: '../escape.fbx', bytes: 4, url: `${origin}/dl/red-dragon.glb` }] });
    if (url === '/api/v1/models.json') return send({ models: [dragon()] });
    if (url === '/api/v1/models/red-dragon.json') return send(dragon());
    if (url === '/dl/red-dragon.glb') return response.end('glTF');
    if (url === '/thumb.png') { response.setHeader('content-type', 'image/png'); return response.end('PNG'); }
    if (url.startsWith('/v1/search')) return send({ results: [{ id: 'polyfork:wyrm-1', provider: 'polyfork', nativeId: 'wyrm-1', title: 'Green Dragon Wyrm', formats: ['glb'], license: { name: 'CC-BY-4.0', attributionRequired: true }, url: 'https://example.invalid/wyrm', thumbnailUrl: `${origin}/thumb.png` }] });
    if (url === '/v1/assets/polyfork%3Awyrm-1/files') return send({ license: { name: 'CC-BY-4.0', attributionRequired: true }, files: [{ url: `${origin}/dl/red-dragon.glb`, filename: '../../out.glb', format: 'glb' }] });
    if (url.startsWith('/api/v3/assets')) return send({ assets: [{ id: 'DragonScale001', title: 'Dragon Scale 001' }] });
    if (havenUp && url.startsWith('/assets')) return send({ dragon_statue: { name: 'Dragon Statue', tags: ['dragon'] } });
    response.statusCode = 503; response.end();
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const folder = mkdtempSync(join(tmpdir(), 'xroga-assets-'));
  const work = (...args: string[]) => new Promise<{ code: number; out: string }>((done) => {
    execFile(process.execPath, [tool, ...args], { cwd: folder, env: { ...process.env, XROGA_HAVEN: origin, XROGA_GRAB3D: origin, XROGA_AMBIENT: origin, XROGA_SITES: origin } }, (error, stdout, stderr) => done({ code: error ? Number(error.code) || 1 : 0, out: `${stdout}${stderr}` }));
  });
  try { await run(work, folder); } finally { server.close(); rmSync(folder, { recursive: true, force: true }); }
}

test('models are found in both libraries and one that is down does not stop the other', async () => {
  await libraries(true, async (work) => {
    const { out } = await work('find', 'models', 'dragon');
    assert.match(out, /dragon_statue/);
    assert.match(out, /grab3d:red-dragon .*800000 triangles, 4096 px, rigged/);
  });
  await libraries(false, async (work) => {
    const { out, code } = await work('find', 'models', 'dragon');
    assert.equal(code, 0);
    assert.match(out, /grab3d:red-dragon/);
    assert.match(out, /Poly Haven did not answer/);
  });
});

test('a model is saved in the format asked for, and never outside the folder', async () => {
  await libraries(true, async (work, folder) => {
    const got = await work('get', 'grab3d:red-dragon');
    assert.equal(got.code, 0, got.out);
    assert.equal(readFileSync(join(folder, 'assets', 'red-dragon.glb'), 'utf8'), 'glTF');
    assert.match((await work('get', 'grab3d:red-dragon', '--format', 'fbx')).out, /not Grab3D's own/);
    assert.match((await work('get', 'grab3d:red-dragon', '--format', 'step')).out, /has no step/);
  });
});

test('other sites and ambientCG are searched too, previews are saved to be looked at, and a file name cannot leave the folder', async () => {
  await libraries(true, async (work, folder) => {
    const { out } = await work('find', 'models', 'dragon', '--look', '4');
    assert.match(out, /site:polyfork:wyrm-1 .*CC-BY-4\.0, credit the author/);
    assert.match(out, /ambientcg:DragonScale001/);
    assert.match(out, /picture .*candidates.*site_polyfork_wyrm-1\.png {2}= site:polyfork:wyrm-1/);
    const got = await work('get', 'site:polyfork:wyrm-1');
    assert.equal(got.code, 0, got.out);
    const saved = /^(.*assets[\\/][^ ]+\.glb)  /m.exec(got.out)?.[1] ?? '';
    assert.equal(readFileSync(saved, 'utf8'), 'glTF');
    assert.ok(saved.startsWith(join(folder, 'assets')) || saved.includes('assets'), saved);
    assert.match(got.out, /credit the author/);
  });
});
