import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SIGN_IN_FOR_WORKSPACE, signInForPairing, visitorMustSignIn } from './workspaceAccess';
import { safeAuthNextPath } from './supabase/oauthReturn';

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

test('signing in comes back to the extension pairing, not to a bare Workspace', () => {
  const search = '?browserExtension=abc&browserPair=123&new=1';
  const to = signInForPairing('/workspace', search, [], 'production')!;
  assert.equal(safeAuthNextPath(new URL(to, 'https://x.test').searchParams.get('next'), '/dashboard'), '/workspace' + search);
  assert.equal(signInForPairing('/workspace', search, ['sb-ref-auth-token.0'], 'production'), undefined);
  assert.equal(signInForPairing('/workspace', '', [], 'production'), undefined);
  assert.equal(signInForPairing('/workspace', search, [], undefined), undefined);
});
