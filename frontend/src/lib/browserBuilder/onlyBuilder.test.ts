import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const chat = readFileSync(new URL('../../context/TerminalChatContext.tsx', import.meta.url), 'utf8');

test('the chat never sends a build to the earlier engine', () => {
  assert.match(chat, /const runSwarmBuild: boolean = false;/);
  assert.doesNotMatch(chat, /runSwarmBuild = true|runSwarmBuild =\s*explicitResume/);
  assert.match(chat, /if \(explicitResume \|\| semanticSoftwareExecution\) startBrowserBuild\(\);/);
});
