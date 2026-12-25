import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { CUSTOM_API_AUTH_CHOICES, customApiAbilities, customApiFields, customApiSecret, customApiSignInInput, isCustomApiToolkit } from './customApiText';

const source = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

test('a custom API toolkit is recognised only in its exact form', () => {
  assert.equal(isCustomApiToolkit('customapi_1234567890'), true);
  assert.equal(isCustomApiToolkit('customapi_123'), false);
  assert.equal(isCustomApiToolkit('custom_xroga_abc_server'), false);
});

test('an API row says in plain words what it can do', () => {
  assert.equal(customApiAbilities({ operations: [
    { title: 'List orders', kind: 'reads' }, { title: 'Create item', kind: 'changes' },
    { title: 'Delete item', kind: 'asks first' }, { title: 'Charge', kind: 'not offered' },
  ] }), '1 to read, 1 to change, 1 that always ask first, 1 payment actions not offered');
  assert.equal(customApiAbilities({ operations: [] }), 'No actions found');
});

test('the key field is hidden, cleared after saving, and the chat card names the API plainly', () => {
  const manager = source('frontend/src/components/integrations/CustomApiManager.tsx');
  assert.match(manager, /type="password"/);
  assert.match(manager, /setApiKey\(''\)/);
  // The key appears only as the password field's own value, never as text on the page.
  assert.equal(manager.split('{apiKey}').length, manager.split('value={apiKey}').length);
  assert.match(source('frontend/src/lib/formatAiMarkdown.tsx'), /isCustomApiToolkit\(toolkit\)\) return 'Your API'/);
  assert.match(source('frontend/src/components/integrations/PluginMarketplace.tsx'), /<CustomApiManager \/>/);
});

test('each way of signing in asks for its own details, and only those are sent', () => {
  for (const { value } of CUSTOM_API_AUTH_CHOICES) {
    const names = (customApiFields[value] ?? []).map((one) => one.name);
    assert.equal(new Set(names).size, names.length, value);
  }
  assert.equal(customApiSecret('none'), null);
  assert.equal(customApiSecret('browser')?.optional, true);
  assert.equal(customApiSecret('jwt')?.severalLines, true);
  assert.equal(customApiSecret('bearer')?.label, 'Your key');
  const typed = { tokenUrl: ' https://a.example/login ', username: ' amina ', fields: 'login={username}\n', region: 'left from another way', secretInBase64: true, scope: '' };
  assert.deepEqual(customApiSignInInput('password', typed), { tokenUrl: 'https://a.example/login', signIn: { username: 'amina', fields: 'login={username}\n' } });
  assert.deepEqual(customApiSignInInput('bearer', typed), {});
  assert.deepEqual(customApiSignInInput('signature', typed), { signIn: { secretInBase64: true } });
});

test('a mailbox asks for the address and the password, not for a web address', () => {
  assert.deepEqual(customApiFields.mailbox!.filter((one) => one.required).map((one) => one.name), ['username']);
  assert.equal(customApiSecret('mailbox')?.label, 'Password or app password');
  assert.deepEqual(customApiSignInInput('mailbox', { username: 'a@b.example', imapServer: '', clientId: 'amina' }), { clientId: 'amina', signIn: { username: 'a@b.example' } });
  assert.match(source('frontend/src/components/integrations/CustomApiManager.tsx'), /Connect a mailbox/);
});
