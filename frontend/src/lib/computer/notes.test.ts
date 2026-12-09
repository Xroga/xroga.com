import assert from 'node:assert/strict';
import test from 'node:test';
import { addNote, clearNotes, currentNotes } from './notes';
import { runBrowserTask } from './handoff';
import { saveBuild } from './saveBuild';

const signal = new AbortController().signal;

test('hand-over notes are short, few, recent and never repeated', () => {
  clearNotes();
  for (let i = 0; i < 9; i += 1) addNote(`step ${i} ` + 'x'.repeat(900), 1_000);
  addNote('step 8 ' + 'x'.repeat(900), 1_000);
  const notes = currentNotes(2_000);
  assert.equal(notes.length, 4);
  assert.ok(notes.every(note => note.length < 700));
  assert.equal(currentNotes(1_000 + 3 * 60 * 60_000).length, 0);
});

test('what the browser did becomes a note, and the context the model wrote reaches the extension', async () => {
  clearNotes();
  let seen: { context?: string } = {};
  await runBrowserTask({ task: 'get the invoice', context: 'Already logged in; the invoice is under Billing' }, signal, async task => { seen = task; return { ok: true, text: 'Invoice 42 saved', files: ['C:\Users\a\Downloads\invoice.pdf'] }; }, { mode: 'auto', approved: false });
  assert.equal(seen.context, 'Already logged in; the invoice is under Billing');
  const notes = currentNotes();
  assert.equal(notes.length, 1);
  assert.ok(notes[0]!.includes('invoice.pdf'));
});

test('saving the same project to the same folder twice is answered, not repeated', async () => {
  clearNotes();
  let downloads = 0, writes = 0;
  const source = { download: async () => { downloads += 1; return { blob: new Blob([new Uint8Array(10)]), filename: 'site.zip' }; } };
  const call = async (tool: string) => { if (tool === 'write') writes += 1; return { ok: true as const, result: {} }; };
  const first = await saveBuild('p9', { to: 'D:\same' }, true, call, source);
  const second = await saveBuild('p9', { to: 'D:\same' }, true, call, source);
  assert.equal(first.ok && second.ok, true);
  assert.equal(downloads, 1);
  assert.equal(writes, 1);
  assert.equal((second.result as { alreadySaved?: boolean }).alreadySaved, true);
  assert.ok(currentNotes().some(note => note.includes('D:\same')));
});
