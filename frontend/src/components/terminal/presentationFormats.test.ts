import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

// The five ways an answer is shown in the Workspace. Their own tests cover how each draws; this one fails when
// the chat log stops choosing between them.
const log = readFileSync(fileURLToPath(new URL('./SwarmMessageLog.tsx', import.meta.url)), 'utf8');

test('the chat log still draws all five answer formats', () => {
  for (const [format, drawn] of [
    ['native rich answer', '<NativeWorkspaceAnswer'],
    ['structured document canvas', '<ResponseExperienceGate'],
    ['feature and build output', '<FeatureOutputView'],
    ['streamed text', '<ModernResponseText'],
    ['rich search result cards', '<XrogaRichResultsView'],
  ]) assert.ok(log.includes(drawn!), `${format} is no longer drawn (${drawn})`);
});
