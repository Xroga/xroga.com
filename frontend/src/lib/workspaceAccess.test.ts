import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SIGN_IN_FOR_WORKSPACE, visitorMustSignIn } from './workspaceAccess';

test('on the live site a visitor signs in before the Workspace opens', () => {
  assert.equal(visitorMustSignIn(false, 'production'), true);
  assert.equal(visitorMustSignIn(true, 'production'), false);
  assert.equal(visitorMustSignIn(false, undefined), false);
  assert.equal(SIGN_IN_FOR_WORKSPACE, '/auth/login?next=%2Fworkspace');
  const layout = readFileSync(new URL('../app/(workspace)/layout.tsx', import.meta.url), 'utf8');
  assert.match(layout, /if \(visitorMustSignIn\(Boolean\(user\), process\.env\.VERCEL_ENV\)\) redirect\(SIGN_IN_FOR_WORKSPACE\);/);
});

test('no guest conversation is claimed or announced after sign-in', () => {
  const gate = readFileSync(new URL('../components/workspace/WorkspaceAuthGate.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(gate, /api\/guest\/claim|Guest conversation restored/);
});
