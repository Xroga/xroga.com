import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { customApiAbilities, isCustomApiToolkit } from './customApiText';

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
