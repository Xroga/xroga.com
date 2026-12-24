import { describe, expect, it } from 'vitest';
import { applyRelease, safeMemberPath, type FolderLike } from '../apply';
import { parseDescriptor, sha256Hex, signatureValid, signedText, zipMatches, type ReleaseDescriptor } from '../release';
import { downloadVerified, findUpdate, installUpdate, installedBuild } from '../updater';
import { zip } from '../../../scripts/lib/zip-write.mjs';

const bytes = (s: string) => new TextEncoder().encode(s);
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function keys() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return { pair, publicJwk: await crypto.subtle.exportKey('jwk', pair.publicKey) };
}

async function release(files: Array<{ name: string; text: string }>, build = 200, sign = true) {
  const { pair, publicJwk } = await keys();
  const archive = new Uint8Array(zip(files.map(f => ({ name: f.name, data: Buffer.from(f.text) }))));
  const base = { build, commit: 'abc1234', sha256: await sha256Hex(archive), size: archive.length, zip: `xroga-extension-${build}.zip` };
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, bytes(signedText(base))));
  const descriptor: ReleaseDescriptor = { ...base, signature: sign ? b64url(sig) : b64url(new Uint8Array(64)) };
  return { archive, descriptor, publicJwk };
}

function fakeFolder() {
  const written: string[] = [];
  const content = new Map<string, string>();
  let failOn: string | undefined;
  const dir = (prefix: string): FolderLike => ({
    getDirectoryHandle: async name => dir(`${prefix}${name}/`),
    getFileHandle: async name => ({
      createWritable: async () => ({
        write: async data => {
          if (failOn && `${prefix}${name}`.endsWith(failOn)) throw new Error('disk full');
          content.set(`${prefix}${name}`, new TextDecoder().decode(data));
        },
        close: async () => { written.push(`${prefix}${name}`); },
      }),
    }),
  });
  return { root: dir(''), written, content, failOn: (n: string) => { failOn = n; } };
}

describe('safeMemberPath', () => {
  it('keeps paths inside the folder', () => {
    expect(safeMemberPath('chunks/a.js')).toBe('chunks/a.js');
    for (const bad of ['../x', 'a/../../x', '/etc/passwd', 'C:/x', 'a\\b', '', 'a/./b']) expect(safeMemberPath(bad)).toBeUndefined();
  });
});

describe('signed releases', () => {
  it('accepts its own signature and refuses a changed field, a wrong signature or another key', async () => {
    const r = await release([{ name: 'Xroga-Extension/manifest.json', text: '{}' }]);
    expect(await signatureValid(r.descriptor, r.publicJwk)).toBe(true);
    expect(await signatureValid({ ...r.descriptor, build: r.descriptor.build + 1 }, r.publicJwk)).toBe(false);
    expect(await signatureValid({ ...r.descriptor, sha256: 'f'.repeat(64) }, r.publicJwk)).toBe(false);
    const bad = await release([{ name: 'manifest.json', text: '{}' }], 200, false);
    expect(await signatureValid(bad.descriptor, bad.publicJwk)).toBe(false);
    expect(await signatureValid(r.descriptor, (await keys()).publicJwk)).toBe(false);
  });
  it('rejects malformed descriptors', () => {
    expect(parseDescriptor(null)).toBeUndefined();
    expect(parseDescriptor({ build: 1, commit: 'abc1234', sha256: 'zz', size: 5, zip: 'a.zip', signature: 'x' })).toBeUndefined();
    expect(parseDescriptor({ build: 1, commit: 'abc1234', sha256: 'a'.repeat(64), size: 5, zip: '../a.zip', signature: 'x' })).toBeUndefined();
  });
  it('checks the zip against its size and hash', async () => {
    const r = await release([{ name: 'manifest.json', text: '{}' }]);
    expect(await zipMatches(r.descriptor, r.archive)).toBe(true);
    expect(await zipMatches(r.descriptor, r.archive.slice(0, -1))).toBe(false);
  });
});

describe('applyRelease', () => {
  const files = [
    { name: 'Xroga-Extension/manifest.json', text: '{"name":"Xroga"}' },
    { name: 'Xroga-Extension/background.js', text: 'console.log(1)' },
    { name: 'Xroga-Extension/chunks/a.js', text: 'export {}' },
  ];
  it('strips the shared top folder and writes manifest.json last', async () => {
    const f = fakeFolder();
    const count = await applyRelease(new Uint8Array(zip(files.map(x => ({ name: x.name, data: Buffer.from(x.text) })))), f.root);
    expect(count).toBe(3);
    expect(f.written[f.written.length - 1]).toBe('manifest.json');
    expect(f.content.get('chunks/a.js')).toBe('export {}');
  });
  it('writes nothing for an unsafe path or a missing manifest', async () => {
    const f = fakeFolder();
    await expect(applyRelease(new Uint8Array(zip([{ name: 'manifest.json', data: Buffer.from('{}') }, { name: '../evil.js', data: Buffer.from('x') }])), f.root)).rejects.toThrow(/unsafe/);
    await expect(applyRelease(new Uint8Array(zip([{ name: 'a.js', data: Buffer.from('x') }])), f.root)).rejects.toThrow(/manifest/);
    expect(f.written).toEqual([]);
  });
  it('leaves the old manifest when a write fails part way', async () => {
    const f = fakeFolder();
    f.failOn('chunks/a.js');
    await expect(applyRelease(new Uint8Array(zip(files.map(x => ({ name: x.name, data: Buffer.from(x.text) })))), f.root)).rejects.toThrow(/disk full/);
    expect(f.written).not.toContain('manifest.json');
  });
});

describe('updater', () => {
  const respond = (map: Record<string, Uint8Array | object>) => async (url: string) => {
    const hit = Object.entries(map).find(([k]) => url.endsWith(k));
    if (!hit) return new Response('', { status: 404 });
    return hit[1] instanceof Uint8Array ? new Response(hit[1] as BufferSource) : Response.json(hit[1]);
  };
  it('finds only a signed build that is newer than the installed one', async () => {
    const r = await release([{ name: 'manifest.json', text: '{}' }], 300);
    const fetcher = respond({ 'latest.json': r.descriptor });
    expect((await findUpdate('https://h/', 100, fetcher, r.publicJwk))?.build).toBe(300);
    expect(await findUpdate('https://h/', 300, fetcher, r.publicJwk)).toBeUndefined();
    expect(await findUpdate('https://h/', 100, fetcher, (await keys()).publicJwk)).toBeUndefined();
    expect(await findUpdate('https://h/', 100, respond({}), r.publicJwk)).toBeUndefined();
  });
  it('refuses a zip that does not match what was signed, and installs one that does', async () => {
    const r = await release([{ name: 'Xroga-Extension/manifest.json', text: '{"n":1}' }, { name: 'Xroga-Extension/x.js', text: '1' }], 400);
    await expect(downloadVerified('https://h/', r.descriptor, respond({ [r.descriptor.zip]: bytes('tampered') }), r.publicJwk)).rejects.toThrow(/does not match/);
    const f = fakeFolder();
    expect(await installUpdate('https://h/', r.descriptor, f.root, undefined, respond({ [r.descriptor.zip]: r.archive }), r.publicJwk)).toBe(2);
    expect(f.content.get('manifest.json')).toBe('{"n":1}');
  });
  it('reads the installed build, 0 when there is none', async () => {
    expect(await installedBuild(async () => ({ build: 42 }))).toBe(42);
    expect(await installedBuild(async () => undefined)).toBe(0);
    expect(await installedBuild(async () => { throw new Error('missing'); })).toBe(0);
  });
});
