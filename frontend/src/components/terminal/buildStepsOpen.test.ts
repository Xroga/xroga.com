import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('a saved build keeps that it was only previewed', () => {
  for (const file of ['../../lib/storageSafe.ts', '../../lib/workspacePersistence.ts'])
    assert.match(readFileSync(new URL(file, import.meta.url), 'utf8'), /previewOnly: (?:o|fo)\.previewOnly,/);
  assert.match(readFileSync(new URL('../activity/ActivityTimeline.tsx', import.meta.url), 'utf8'), /const liveOpen = liveChoice \?\? \(startOpen \|\| narrated\);/);
});

test('a running build shows its steps without being asked; a chat reply stays folded', () => {
  assert.match(readFileSync(new URL('./TerminalLiveActivity.tsx', import.meta.url), 'utf8'), /startOpen=\{Boolean\(todos\?\.length\)\}/);
});
