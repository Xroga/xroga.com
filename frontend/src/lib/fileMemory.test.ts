import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildCompletedChatHistory } from './chatHistory';
import { rememberFiles, withRememberedFiles } from './fileMemory';

const turns = [
  { id: 'q1', role: 'user' as const, content: 'Plan from my file' },
  { id: 'a1', role: 'assistant' as const, content: 'Here is the plan' },
];

test('a follow-up carries the earlier file with the question it came with', () => {
  rememberFiles('q1', [{ name: 'Pasted text.md', text: 'Budget is 600 a day' }, { name: 'video speech.txt', text: 'skip' }, { name: 3 }]);
  const history = buildCompletedChatHistory(withRememberedFiles(turns));
  assert.match(history[0]!.content, /^Plan from my file\n\nAttached file "Pasted text\.md":\nBudget is 600 a day$/);
  assert.equal(history[1]!.content, 'Here is the plan');
  assert.equal(turns[0]!.content, 'Plan from my file');
});

test('very long files are cut to a fixed size, newest first, and other turns are untouched', () => {
  rememberFiles('old', [{ name: 'old.md', text: 'o'.repeat(250_000) }]);
  rememberFiles('new', [{ name: 'new.md', text: 'n'.repeat(250_000) }]);
  const sent = withRememberedFiles([{ id: 'old', role: 'user', content: 'a' }, { id: 'new', role: 'user', content: 'b' }, { id: 'none', role: 'user', content: 'c' }]);
  assert.ok(sent[1]!.content.length > 250_000);
  assert.ok(sent[0]!.content.length < 51_000);
  assert.equal(sent[2]!.content, 'c');
});

test('both signed-in send paths include remembered files, and the reply is remembered', () => {
  const context = readFileSync(new URL('../context/TerminalChatContext.tsx', import.meta.url), 'utf8');
  assert.equal(context.match(/withRememberedFiles\((?:messages|thread)\)/g)?.length, 2);
  assert.match(context, /rememberFiles\(userMessageId, /);
});
