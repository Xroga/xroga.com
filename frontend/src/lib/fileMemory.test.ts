import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildCompletedChatHistory } from './chatHistory';
import { KEPT_DATA_MARK, keptTables, rememberFiles, rememberTables, withoutKeptMark, withRememberedFiles } from './fileMemory';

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

test('the whole table of an earlier question is kept, marked in the conversation, and sent once under its name', () => {
  const file = (name: string, size = 10) => ({ name, url: 'data:,' + 'x'.repeat(size) });
  rememberTables('t1', [file('sales.csv', 5), file('notes.pdf')]);
  rememberTables('t2', [file('sales.csv', 7), file('staff.xlsx')]);
  rememberTables('t3', undefined);
  assert.deepEqual(keptTables([{ id: 't1' }, { id: 't2' }]).map(item => [item.name, item.url.length]), [['sales.csv', 13], ['staff.xlsx', 16]]);
  rememberFiles('t1', [{ name: 'sales.csv', text: 'Table sales' }, { name: 'notes.pdf', text: 'words' }]);
  const [sent] = withRememberedFiles([{ id: 't1', role: 'user', content: 'Total?' }]);
  assert.match(sent!.content, /"sales\.csv": \[\[table-kept\]\]\nTable sales[\s\S]*"notes\.pdf":\nwords/);
  assert.equal(withoutKeptMark([sent!])[0]!.content.includes(KEPT_DATA_MARK), false);
  rememberTables('huge', [file('huge.csv', 19_999_990)]);
  assert.deepEqual(keptTables([{ id: 't1' }, { id: 'huge' }]).map(item => item.name), ['huge.csv'], 'the oldest tables go first');
});
