import assert from 'node:assert/strict';
import test from 'node:test';
import { selectRepositoryChatEvidence } from './repositoryChatEvidence.js';

test('repository chat evidence includes exact arbitrary paths and their real contents', () => {
  const files = [
    { path: 'src/unrelated.zig', content: 'pub fn unrelated() void {}' },
    { path: 'checks/folding_case.test.py', content: 'def test_folded_name():\n    assert fold("e\\u0301") == "é"\n' },
    { path: 'lib/folding_case.py', content: 'def fold(value):\n    return normalize("NFC", value)\n' },
  ];
  const selected = selectRepositoryChatEvidence(
    files,
    'Read lib/folding_case.py and checks/folding_case.test.py and explain the invariant.',
  );
  assert.deepEqual(selected.slice(0, 2).map((file) => file.path), [
    'checks/folding_case.test.py',
    'lib/folding_case.py',
  ]);
  assert.match(selected[0]!.content, /test_folded_name/);
  assert.match(selected[1]!.content, /normalize\("NFC"/);
});

test('repository chat evidence is bounded by bytes and names what did not fit', () => {
  const files = Array.from({ length: 40 }, (_, index) => ({
    path: `source/module-${index}.txt`,
    content: `source-${index}-` + 'x'.repeat(10_000),
  }));
  const selected = selectRepositoryChatEvidence(files, 'Review the repository', 30_000);
  assert.ok(selected.length > 0);
  const shown = selected.filter((file) => !file.path.startsWith('['));
  assert.ok(shown.length < files.length);
  assert.ok(shown.reduce((sum, file) => sum + Buffer.byteLength(file.path + file.content), 0) <= 30_000);
  assert.match(shown[0]!.content, /^source-0-/);
  assert.match(selected.at(-1)!.content, /module-39\.txt/);
  assert.equal(selected.at(-1)!.content.split('\n').length, 40, 'the index lists every file');
});

test('repository chat evidence excludes credential files and redacts recognizable secret values', () => {
  const selected = selectRepositoryChatEvidence([
    { path: '.env.production', content: 'API_KEY=must-not-leave' },
    { path: 'config/credentials.json', content: '{"token":"must-not-leave"}' },
    { path: '.env.example', content: 'API_KEY=replace-me' },
    { path: 'src/config.ts', content: 'const token = "ghp_abcdefghijklmnopqrstuvwxyz123456";' },
  ], 'Review configuration');
  assert.deepEqual(selected.filter((file) => !file.path.startsWith('[')).map((file) => file.path), ['.env.example', 'src/config.ts']);
  assert.doesNotMatch(JSON.stringify(selected), /ghp_abcdefghijklmnopqrstuvwxyz123456/);
});

test('a file beyond the old 24 files and 160 KB limits is found by what it contains', () => {
  const files = Array.from({ length: 60 }, (_, index) => ({ path: `src/m${index}.ts`, content: `export const v${index} = 1;\n` + 'filler line\n'.repeat(900) }));
  files.push({ path: 'src/deep/z_last.ts', content: 'export function reconcileLedgerEntries() { return 42; }\n' });
  const selected = selectRepositoryChatEvidence(files, 'Where is reconcileLedgerEntries used?');
  assert.equal(selected[0]!.path, 'src/deep/z_last.ts');
  assert.ok(selected.filter((file) => !file.path.startsWith('[')).length > 24);
});
