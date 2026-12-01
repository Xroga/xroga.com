import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileListOnly } from './fileListOnly';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');

test('a saved build keeps its file list and drops every file body', () => {
  assert.deepEqual(fileListOnly([{ path: 'index.html', before: 'secret', after: 'body', added: 3 }, { nothing: true }]),
    [{ path: 'index.html', before: '', after: '', added: 3, removed: 0 }]);
  assert.equal(fileListOnly(undefined), undefined);
  assert.match(read('./storageSafe.ts'), /fileTrail: fileListOnly\(o\.fileTrail\),/);
  assert.match(read('./workspacePersistence.ts'), /fileTrail: fileListOnly\(fo\.fileTrail\),/);
});

test('the button check waits while it is moving, and opening a chat raises no popup', () => {
  assert.match(read('./previewCheck.ts'), /step:pressed/);
  assert.match(read('../components/terminal/PreviewCheck.tsx'), /event\.data\.step > steps && event\.data\.step <= 40/);
  for (const file of ['../components/layout/SidebarProjectHistory.tsx', '../components/dashboard/SwarmRunHistory.tsx'])
    assert.doesNotMatch(read(file), /Conversation restored/);
});
