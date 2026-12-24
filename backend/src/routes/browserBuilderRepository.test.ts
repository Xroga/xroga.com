/**
 * A change to a repository, end to end: the Builder's own loop talks over HTTP to the real routes, with a real sign-in
 * check and the real reading of the model's replies. Only GitHub, Supabase and the words of the model are stand-ins.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import express from 'express';
import { SignJWT } from 'jose';
import { builderStepMessages, builderStepSchema, readFinished } from '../ai/browserBuilderStep.js';
import { sealRuntimeCredential } from '../services/integrations/credentialVaultRuntime.js';
import router from './browserBuilder.js';

const SECRET = 'test-only-jwt-secret-not-a-real-credential-000000', SUPABASE = 'http://127.0.0.1:55439';
const fence = '```';

test('one rename and one rewrite reach a file the model never saw, after it looked up what it needed', async (t) => {
  const settings = { NODE_ENV: 'test', SUPABASE_URL: SUPABASE, SUPABASE_SERVICE_ROLE_KEY: 'synthetic-only', SUPABASE_JWT_SECRET: SECRET };
  const old = Object.keys(settings).map((key) => [key, process.env[key]] as const);
  Object.assign(process.env, settings);
  t.after(() => old.forEach(([key, value]) => { if (value === undefined) delete process.env[key]; else process.env[key] = value; }));

  const owner = randomUUID(), revision = randomUUID();
  const envelope = await sealRuntimeCredential(owner, { provider: 'github', account: 'github', credentialType: 'oauth-token', recordId: 'github', revision, scope: 'github-connection' }, 'synthetic-read-only-token');
  // The far file sits past what the first look reads, so the model knows it by name only.
  const branch: Record<string, string> = {
    'src/money.ts': 'export function total(a: number) { return a; }\nlog("start", 1);\n',
    ...Object.fromEntries(Array.from({ length: 125 }, (_, i) => [`src/part${i}.ts`, `export const p${i} = ${i};\n`])),
    'a/very/deep/far.ts': 'import { total } from "../../../src/money";\n// total stays in words\nexport const x = total(2);\nlog("far", x);\n',
    'a/very/deep/own.ts': 'const total = 1;\nexport default total;\n',
  };
  const paths = Object.keys(branch), sha = (n: number) => String(n).padStart(40, '0');
  let blobReads = 0;
  const outside = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname === '127.0.0.1' && url.origin !== SUPABASE) return outside(input, init);
    if (url.origin === 'https://api.github.com') {
      assert.equal(init?.method ?? 'GET', 'GET', 'nothing is written to GitHub');
      if (url.pathname.endsWith('/branches/main')) return Response.json({ commit: { commit: { tree: { sha: sha(999) } } } });
      if (url.pathname.includes('/git/trees/')) return Response.json({ tree: paths.map((path, i) => ({ path, type: 'blob', sha: sha(i), size: branch[path]!.length })) });
      blobReads++;
      return Response.json({ encoding: 'base64', content: Buffer.from(branch[paths[Number(url.pathname.split('/').at(-1))]!]!).toString('base64') });
    }
    assert.equal(url.origin, SUPABASE, `no other address is called: ${url.origin}`);
    if (url.pathname === '/rest/v1/github_integrations') return Response.json({ user_id: owner, access_token: envelope, repo_strategy: 'auto', default_repo: 'owned/repository' });
    if (url.pathname === '/rest/v1/user_integrations') return Response.json({ user_id: owner, provider: 'github', access_token: envelope, credential_revision: revision, metadata: { vault_format: 'github-oauth-v1', vault_revision: revision, revoked: false } });
    return Response.json([]);
  });

  const shownToModel: string[] = [];
  const replies = [
    JSON.stringify(['Rename total and update log']),
    `${fence}need\nread: src/nowhere.ts\nread: src/money.ts\nsearch: p7 =\n${fence}`,
    `Renamed.\n${fence}rename\ntotal -> sum\n${fence}\n${fence}rewrite\n<<<<<<< SEARCH\nlog($A, $B)\n=======\nlog({ name: $A, value: $B })\n>>>>>>> REPLACE\n${fence}`,
  ];
  const app = express();
  app.use(express.json({ limit: '20mb' }));
  app.post('/api/browser-builder/step', (req, res) => {
    const step = builderStepSchema.parse(req.body);
    shownToModel.push(JSON.stringify(builderStepMessages(step)));
    const files = 'files' in step ? step.files : undefined, outline = 'outline' in step ? step.outline : undefined;
    res.json(readFinished(step.step, replies.shift()!, 'stop', files, outline, 'repository' in step && step.repository === true));
  });
  app.use('/api/browser-builder', router);
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const token = await new SignJWT({ email: 'tester@example.test', role: 'authenticated' }).setProtectedHeader({ alg: 'HS256' }).setSubject(owner).setIssuer(`${SUPABASE}/auth/v1`).setAudience('authenticated').setIssuedAt().setExpirationTime('5m').sign(new TextEncoder().encode(SECRET));
  const call = async (path: string, body?: unknown, headers: Record<string, string> = { authorization: `Bearer ${token}` }) => {
    const response = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const reply = await response.json() as Record<string, unknown>;
    if (!response.ok) throw Object.assign(new Error(String(reply.error)), { status: response.status });
    return reply;
  };

  // Nobody reaches a repository without signing in, and a change of the wrong shape is refused.
  await assert.rejects(call('/api/browser-builder/across', { repo: 'owned/repository', branch: 'main', shown: [], renames: [['a', 'b']], rewrites: [] }, {}), { status: 401 });
  await assert.rejects(call('/api/browser-builder/across', { repo: 'owned/repository', branch: 'main', shown: [], renames: [['a b', '../c']], rewrites: [] }), { status: 400 });
  // A project attached as a ZIP sends its own files, needs the same sign-in, and never reads a repository.
  const attached = { files: { 'src/money.ts': 'export function total(a) { return a; }', 'src/all.ts': 'export * from "./money";', 'src/cart.ts': 'import { total } from "./money";\nexport const x = total(2); // total' }, shown: ['src/money.ts'], renames: [['total', 'sum']], rewrites: [] };
  await assert.rejects(call('/api/browser-builder/across', attached, {}), { status: 401 });
  await assert.rejects(call('/api/browser-builder/across', { ...attached, repo: 'owned/repository', branch: 'main' }), { status: 400 });
  await assert.rejects(call('/api/browser-builder/across', { ...attached, files: undefined }), { status: 400 });
  assert.deepEqual((await call('/api/browser-builder/across', attached) as { after: object }).after, { 'src/cart.ts': 'import { sum } from "./money";\nexport const x = sum(2); // total' });
  assert.equal(blobReads, 0);

  // The addresses are worked out here so that this server project does not take the website's files into its own build.
  const website = (file: string) => import(new URL(`../../../frontend/src/lib/browserBuilder/${file}.ts`, import.meta.url).href);
  const { newBuildSession, runBuild } = await website('loop'), { modelSteps } = await website('modelSteps');
  const read = await call('/api/browser-builder/repository?repo=owned/repository&branch=main') as { files: Record<string, string>; outline: string };
  assert.equal(read.files['a/very/deep/far.ts'], undefined);
  assert.match(read.outline, /^- a\/very\/deep\/far\.ts/m);

  const steps = modelSteps((body: unknown) => call('/api/browser-builder/step', body), randomUUID, true);
  const notes: string[] = [];
  const done = await runBuild({ ...newBuildSession('b', 'Rename total to sum and give log an object', read.files), repo: { name: 'owned/repository', branch: 'main', outline: read.outline } }, {
    ...steps,
    look: async (need: object, repo: { name: string; branch: string }) => {
      const found = await call('/api/browser-builder/look', { ...need, repo: repo.name, branch: repo.branch }) as { files: Record<string, string>; notes: string };
      notes.push(found.notes);
      return found;
    },
    across: (change: object, repo: { name: string; branch: string }, shown: string[], held: object) => call('/api/browser-builder/across', { ...change, held, repo: repo.name, branch: repo.branch, shown }),
    check: async () => ({ failures: [], checked: ['Opened it'], unchecked: [] }),
    save: async () => {},
  });

  assert.equal(done.status, 'done', done.error);
  assert.match(notes[0]!, /src\/nowhere\.ts is not in the repository/);
  assert.equal(done.files['src/money.ts'], 'export function sum(a: number) { return a; }\nlog({ name: "start", value: 1 });\n');
  assert.equal(done.files['a/very/deep/far.ts'], 'import { sum } from "../../../src/money";\n// total stays in words\nexport const x = sum(2);\nlog({ name: "far", value: x });\n');
  assert.equal(done.files['a/very/deep/own.ts'] ?? branch['a/very/deep/own.ts'], branch['a/very/deep/own.ts'], 'another thing of the same name is left alone');
  assert.equal(done.base['a/very/deep/far.ts'], branch['a/very/deep/far.ts'], 'the person sees what the file was');
  assert.match(done.check.unchecked.join('\n'), /own\.ts/);
  assert.ok(blobReads <= paths.length, `each file was downloaded once at most (${blobReads} of ${paths.length})`);
  assert.equal(replies.length, 0);
});
