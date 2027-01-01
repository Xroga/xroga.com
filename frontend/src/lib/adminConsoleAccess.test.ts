import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { consoleAllowlist, consoleState } from './adminConsoleAccess';

const founder = { email: 'hello@xroga.com', email_confirmed_at: '2026-01-01' };

test('the console page is withheld unless every founder condition holds', () => {
  const list = consoleAllowlist('');
  assert.equal(consoleState(founder, 'owner', 'aal2', list), 'allowed');
  assert.equal(consoleState(founder, 'owner', 'aal1', list), 'needs_mfa');
  assert.equal(consoleState(founder, 'member', 'aal2', list), 'denied');
  assert.equal(consoleState({ ...founder, email_confirmed_at: null }, 'owner', 'aal2', list), 'denied');
  assert.equal(consoleState({ ...founder, email: 'user@example.test' }, 'admin', 'aal2', list), 'denied');
  assert.equal(consoleState(null, 'owner', 'aal2', list), 'denied');
});

test('the middleware refuses the exact /admin route and the console stays unlisted and unrecorded', () => {
  const read = (path: string) => readFileSync(join(process.cwd(), 'frontend/src', path), 'utf8');
  assert.match(read('lib/supabase/middleware.ts'), /pathname === '\/admin'/);
  assert.match(read('app/admin/page.tsx'), /index: false/);
  assert.match(read('app/admin/AdminConsole.tsx'), /data-clarity-mask="true"/);
});
