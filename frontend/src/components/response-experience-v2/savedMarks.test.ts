import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { usesWorkspaceMarks } from '../../lib/savedNativeAnswer';

test('a saved shopping answer with marks is never drawn by a view that shows the notation', () => {
  assert.equal(usesWorkspaceMarks('{icon-shopping-cart} The cheapest is the Zolo.\n\n## {tag} Sellers and prices\n\n| Model | Price |\n|---|---|\n| A | $1 [13] |'), true);
  const gate = readFileSync(new URL('./ResponseExperienceGate.tsx', import.meta.url), 'utf8');
  assert.match(gate, /enabled && !streaming && !workspace && !usesWorkspaceMarks\(message\.content \?\? ''\) \? adaptResponseV2\(message\) : null/);
});
