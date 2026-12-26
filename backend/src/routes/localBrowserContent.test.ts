import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import express from 'express';
import { SignJWT } from 'jose';
import { authMiddleware } from '../middleware/auth.js';
import { MemoryLeaseStore } from '../workers/leaseStore.js';
import { MemoryBrowserRunStore } from '../workers/browserRunStore.js';
import { MemoryContentStore } from '../browserOps/contentStore.js';
import { createLocalBrowserRouter } from './localBrowser.js';

const owner = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';

test('large content is stored in verified chunks, whole, private, and a missing reference refuses the turn', async t => {
  const env = { SUPABASE_URL: 'http://127.0.0.1:1', SUPABASE_JWT_SECRET: 'test-only-local-browser-signing-secret', SUPABASE_SERVICE_ROLE_KEY: '',
    REQUIRE_REMOTE_AUTH_CHECK: '0', XROGA_LOCAL_BROWSER_ALLOWED_USER_IDS: `${owner},${other}`, XROGA_LOCAL_BROWSER_VISION_PROBE: '', ZURELAY_DEEPSEEK_VISION_VERIFIED: '' };
  const before = Object.fromEntries(Object.keys(env).map(k => [k, process.env[k]]));
  Object.assign(process.env, env);
  t.after(() => { for (const [k, v] of Object.entries(before)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  const tokenFor = (u: string) => new SignJWT({ role: 'authenticated' }).setProtectedHeader({ alg: 'HS256' }).setSubject(u).setAudience('authenticated')
    .setIssuer(`${env.SUPABASE_URL}/auth/v1`).setExpirationTime('2m').sign(new TextEncoder().encode(env.SUPABASE_JWT_SECRET));
  const [ownerToken, otherToken] = await Promise.all([tokenFor(owner), tokenFor(other)]);
  const runs = new MemoryBrowserRunStore(); const leases = new MemoryLeaseStore(); const content = new MemoryContentStore();
  const app = express(); app.use(express.json({ limit: '10mb' })); app.use(authMiddleware);
  app.use((req: import('./localBrowserDevice.js').BrowserDeviceRequest, _res, next) => { req.revalidateBrowserDevice = async () => true; next(); });
  app.use(createLocalBrowserRouter(() => ({ runs, leases, content }), async () => { throw new Error('no model here'); }, { configured: () => false } as never));
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const send = (path: string, method = 'GET', data?: unknown, token = ownerToken) => fetch(`http://127.0.0.1:${address.port}${path}`, {
    method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: data === undefined ? undefined : JSON.stringify(data) });
  try {
    const { runId } = await (await send('/runs', 'POST', { goal: 'Big', startUrl: 'https://example.com' })).json() as { runId: string };
    const base = `/runs/${runId}/content`;
    const text = 'é😀 line\n'.repeat(400_000); // ~3.6 million characters, far over the old 200,000 and 96,000-byte limits
    const parts: string[] = []; for (let i = 0; i < text.length; i += 900_000) parts.push(text.slice(i, i + 900_000));
    const { contentId } = await (await send(base, 'POST', {})).json() as { contentId: string };
    for (let i = parts.length - 1; i >= 0; i--) assert.equal((await send(`${base}/${contentId}/${i}`, 'PUT', { text: parts[i] })).status, 204); // out of order is fine
    assert.equal((await send(`${base}/${contentId}/0`, 'PUT', { text: parts[0] })).status, 204, 'the same chunk again is a harmless retry');
    assert.equal((await send(`${base}/${contentId}/0`, 'PUT', { text: 'different' })).status, 400, 'different text for a stored chunk is refused');
    const sha = createHash('sha256').update(text, 'utf8').digest('hex');
    assert.equal((await send(`${base}/${contentId}/seal`, 'POST', { chunks: parts.length + 1, sha256: sha })).status, 400, 'missing chunks');
    assert.equal((await send(`${base}/${contentId}/seal`, 'POST', { chunks: parts.length, sha256: '0'.repeat(64) })).status, 400, 'wrong checksum');
    const sealed = await send(`${base}/${contentId}/seal`, 'POST', { chunks: parts.length, sha256: sha });
    assert.equal(sealed.status, 200); assert.equal(((await sealed.json()) as { chars: number }).chars, text.length);
    assert.equal((await send(`${base}/${contentId}/seal`, 'POST', { chunks: parts.length, sha256: sha })).status, 200, 'sealing twice is idempotent');
    assert.equal((await send(`${base}/${contentId}/9`, 'PUT', { text: 'late' })).status, 409, 'sealed content takes no more chunks');
    assert.equal(await content.read(owner, runId, contentId), text, 'every character is returned');
    assert.equal(await content.read(other, runId, contentId), null, 'another tenant cannot read it');
    assert.equal((await send(`${base}/${contentId}/seal`, 'POST', { chunks: parts.length, sha256: sha }, otherToken)).status, 404);
    // A turn that names content that does not exist is refused before any model call.
    const bad = await send(`/runs/${runId}/turn`, 'POST', { turn: 1, messages: [{ role: 'user', content: [{ type: 'content_ref', contentId: '00000000-0000-4000-8000-0000000000ff' }] }] });
    assert.equal(bad.status, 404); assert.match(JSON.stringify(await bad.json()), /BROWSER_CONTENT_NOT_FOUND/);
  } finally { server.close(); }
});
