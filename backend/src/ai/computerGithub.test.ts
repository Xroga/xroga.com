import assert from 'node:assert/strict';
import test from 'node:test';
import { GithubRefused, githubSchema, handToGithub, type GithubDeps } from './computerGithub.js';
import type { TenantContext } from '../security/tenantContext.js';

const context = { userId: 'u1', tenantId: 'u1' } as unknown as TenantContext;
const body = githubSchema.parse({ name: 'space-game', files: [{ path: 'index.html', content: '<p>x</p>' }] });
const deps = (more: Partial<GithubDeps> = {}): GithubDeps & { sent: unknown[] } => {
  const sent: unknown[] = [];
  return { sent, connected: async () => true, project: async () => 'p1', push: async (...all) => { sent.push(all); return { needsConfirmation: true, reviewUrl: '/dashboard/actions/confirm/1', repoName: 'a/space-game', repoUrl: 'https://github.com/a/space-game', branch: 'main' } as never; }, ...more };
};

test('a project is prepared for review in a new private repository, with its source kept in an own project', async () => {
  const d = deps();
  assert.deepEqual(await handToGithub(context, body, d), { repository: 'a/space-game', address: 'https://github.com/a/space-game', branch: 'main', review: '/dashboard/actions/confirm/1' });
  assert.deepEqual(d.sent, [['u1', body.files, { tenantContext: context, projectId: 'p1', slug: 'space-game', visibility: 'private', newRepository: true }]]);
});

test('an existing repository and a public one are asked for by name only', async () => {
  const d = deps();
  await handToGithub(context, { ...body, repository: 'a/old', public: true }, d);
  assert.deepEqual((d.sent[0] as unknown[])[2], { tenantContext: context, projectId: 'p1', slug: 'space-game', visibility: 'public', targetRepo: 'a/old', allowEmptyBootstrap: true });
});

test('what stands in the way is said in words, and nothing is prepared without a connection', async () => {
  let made = 0;
  await assert.rejects(handToGithub(context, body, deps({ connected: async () => false, project: async () => { made += 1; return 'p'; } })), (e: Error) => e instanceof GithubRefused && /Connect Apps/.test(e.message));
  assert.equal(made, 0);
  await assert.rejects(handToGithub(context, body, deps({ push: async () => { throw Object.assign(Error('x'), { code: 'SECRET_EGRESS_DENIED' }); } })), /key or password/);
  await assert.rejects(handToGithub(context, body, deps({ push: async () => { throw Error('other'); } })), /^Error: other$/);
});

test('the request names no owner and no approval', () => {
  assert.equal(githubSchema.safeParse({ ...body, userId: 'x' }).success, false);
  assert.equal(githubSchema.safeParse({ ...body, approved: true }).success, false);
});
