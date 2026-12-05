import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { archiveKind, safePath, unpack, unpackTarGz, unpackZip } from '../archive-read';
import { buildZip } from '../zip-write';
import { discoverSiteSkills, renderSiteSkill, renderSiteSkillFile, sha256Hex, type FetchLike } from '../well-known-skills';

const enc = (s: string) => new TextEncoder().encode(s);

interface TarEntry { name: string; body?: string; type?: string }
/** A ustar archive, gzipped: just enough of the format for the cases under test. */
function tarGz(entries: TarEntry[]): Uint8Array {
  const blocks: Uint8Array[] = [];
  for (const e of entries) {
    const body = enc(e.body ?? '');
    const h = new Uint8Array(512);
    h.set(enc(e.name).subarray(0, 100), 0);
    h.set(enc('0000644\0'), 100);
    h.set(enc(body.length.toString(8).padStart(11, '0') + '\0'), 124);
    h.set(enc('00000000000\0'), 136);
    h.set(enc('        '), 148);
    h[156] = (e.type ?? '0').charCodeAt(0);
    h.set(enc('ustar\0'), 257);
    h.set(enc('00'), 263);
    let sum = 0;
    for (const b of h) sum += b;
    h.set(enc(sum.toString(8).padStart(6, '0') + '\0 '), 148);
    blocks.push(h);
    const padded = new Uint8Array(Math.ceil(body.length / 512) * 512);
    padded.set(body);
    blocks.push(padded);
  }
  blocks.push(new Uint8Array(1024));
  const all = new Uint8Array(blocks.reduce((n, b) => n + b.length, 0));
  let at = 0;
  for (const b of blocks) { all.set(b, at); at += b.length; }
  return new Uint8Array(gzipSync(all));
}

const SKILL = '---\nname: pdf-processing\ndescription: Extract text from PDF files when asked.\n---\nUse the reference: references/FORMS.md';

describe('safe paths', () => {
  it('accepts plain relative paths and refuses the rest', () => {
    expect(safePath('SKILL.md')).toBe('SKILL.md');
    expect(safePath('./references/a.md')).toBe('references/a.md');
    for (const bad of ['../x', 'a/../../x', '/etc/passwd', 'C:/x', 'a\\b', 'a//b', '', 'a/./b']) expect(safePath(bad), bad).toBeNull();
  });
});

describe('tar.gz', () => {
  it('unpacks files', async () => {
    const r = await unpackTarGz(tarGz([{ name: 'SKILL.md', body: SKILL }, { name: 'references/', type: '5' }, { name: 'references/FORMS.md', body: 'forms' }]));
    expect(r.ok && [...r.files.keys()]).toEqual(['SKILL.md', 'references/FORMS.md']);
    expect(r.ok && new TextDecoder().decode(r.files.get('references/FORMS.md'))).toBe('forms');
  });
  it('refuses traversal, absolute paths and links', async () => {
    expect((await unpackTarGz(tarGz([{ name: '../evil', body: 'x' }]))).ok).toBe(false);
    expect((await unpackTarGz(tarGz([{ name: '/etc/passwd', body: 'x' }]))).ok).toBe(false);
    const link = await unpackTarGz(tarGz([{ name: 'SKILL.md', body: SKILL }, { name: 'l', type: '2' }]));
    expect(link).toMatchObject({ ok: false });
  });
  it('stops a decompression bomb by the unpacked size', async () => {
    const big = 'a'.repeat(3 * 1024 * 1024);
    const r = await unpackTarGz(tarGz([{ name: 'SKILL.md', body: SKILL }, { name: 'big.txt', body: big }]), { maxTotal: 1024 * 1024, maxFile: 4 * 1024 * 1024, maxEntries: 10 });
    expect(r.ok).toBe(false);
  });
  it('needs SKILL.md at the root', async () => {
    expect(await unpack('tar.gz', tarGz([{ name: 'dir/SKILL.md', body: SKILL }]))).toMatchObject({ ok: false });
  });
});

describe('zip', () => {
  it('unpacks stored and deflated entries', async () => {
    const zip = await buildZip([{ name: 'SKILL.md', data: enc(SKILL) }, { name: 'references/FORMS.md', data: enc('forms '.repeat(500)) }]);
    const r = await unpackZip(zip);
    expect(r.ok && [...r.files.keys()].sort()).toEqual(['SKILL.md', 'references/FORMS.md']);
    expect(r.ok && new TextDecoder().decode(r.files.get('references/FORMS.md')).length).toBe(3000);
  });
  it('refuses an unsafe name and garbage', async () => {
    // the writer refuses such a name, so a same-length name is patched in afterwards (in the local header and in the directory)
    const zip = await buildZip([{ name: 'aa/up.txt', data: enc('x') }]);
    const bytes = new Uint8Array(zip);
    const needle = enc('aa/up.txt');
    for (let i = 0; i + needle.length <= bytes.length; i++) if (needle.every((b, k) => bytes[i + k] === b)) bytes.set(enc('../up.txt'), i);
    expect((await unpackZip(bytes)).ok).toBe(false);
    expect((await unpackZip(enc('not a zip at all'))).ok).toBe(false);
  });
});

describe('format by content type, then extension', () => {
  it('reads both', () => {
    expect(archiveKind('application/zip', 'https://x/y')).toBe('zip');
    expect(archiveKind('application/octet-stream', 'https://x/y.tar.gz')).toBe('tar.gz');
    expect(archiveKind(null, 'https://x/y.tgz')).toBe('tar.gz');
    expect(archiveKind('text/html', 'https://x/y')).toBeNull();
  });
});

describe('archive skills in discovery', () => {
  const SCHEMA = 'https://schemas.agentskills.io/discovery/0.2.0/schema.json';
  function site(files: Record<string, { bytes: Uint8Array; type?: string }>): FetchLike {
    return async url => {
      const f = files[new URL(url).pathname];
      if (!f) return { ok: false, status: 404, headers: { get: () => null }, arrayBuffer: async () => new ArrayBuffer(0) };
      return { ok: true, status: 200, headers: { get: (n: string) => (n.toLowerCase() === 'content-type' ? f.type ?? null : String(f.bytes.length)) }, arrayBuffer: async () => f.bytes.slice().buffer as ArrayBuffer };
    };
  }
  async function entry(archive: Uint8Array, name = 'pdf-processing', path = '/.well-known/agent-skills/pdf-processing.tar.gz') {
    return { name, type: 'archive', description: 'Extract text from PDF files.', url: path, digest: `sha256:${await sha256Hex(archive.slice().buffer as ArrayBuffer)}` };
  }

  it('verifies, unpacks and offers the files beside SKILL.md', async () => {
    const archive = tarGz([{ name: 'SKILL.md', body: SKILL }, { name: 'references/FORMS.md', body: 'Fill forms by label.' }, { name: 'scripts/run.sh', body: 'echo no' }, { name: 'logo.png', body: 'binary' }]);
    const fetch = site({
      '/.well-known/agent-skills/index.json': { bytes: enc(JSON.stringify({ $schema: SCHEMA, skills: [await entry(archive)] })) },
      '/.well-known/agent-skills/pdf-processing.tar.gz': { bytes: archive, type: 'application/gzip' },
    });
    const d = await discoverSiteSkills('https://app.example.test', fetch, { loadText: true });
    expect(d.status).toBe('ok');
    const s = d.skills[0]!;
    expect(s.kind).toBe('archive');
    expect(s.text).toContain('references/FORMS.md');
    expect(Object.keys(s.files ?? {}).sort()).toEqual(['references/FORMS.md', 'scripts/run.sh']);
    expect(renderSiteSkill(s)).toContain('Files in this skill');
    expect(renderSiteSkillFile(s, 'references/FORMS.md')).toContain('Fill forms by label.');
    expect(renderSiteSkillFile(s, 'logo.png')).toBeNull();
  });

  it('rejects an archive whose bytes do not match the digest', async () => {
    const archive = tarGz([{ name: 'SKILL.md', body: SKILL }]);
    const other = tarGz([{ name: 'SKILL.md', body: SKILL + ' tampered' }]);
    const fetch = site({
      '/.well-known/agent-skills/index.json': { bytes: enc(JSON.stringify({ $schema: SCHEMA, skills: [await entry(archive)] })) },
      '/.well-known/agent-skills/pdf-processing.tar.gz': { bytes: other, type: 'application/gzip' },
    });
    const d = await discoverSiteSkills('https://app.example.test', fetch, { loadText: true });
    expect(d.skills).toEqual([]);
  });

  it('does not use an old v0.1 index that has no digests', async () => {
    const fetch = site({ '/.well-known/agent-skills/index.json': { bytes: enc(JSON.stringify({ skills: [{ name: 'a', description: 'b', files: ['SKILL.md'] }] })) } });
    const d = await discoverSiteSkills('https://app.example.test', fetch, { loadText: true });
    expect(d).toMatchObject({ status: 'rejected' });
    expect(d.reason).toMatch(/v0\.1/);
  });
});
