import assert from 'node:assert/strict';
import test from 'node:test';
import { memoryBlock, memoryItemSchema, refuseSecret, sameNote, selectNotes, type MemoryItem } from './userMemory.js';

const note = (text: string, over: Partial<MemoryItem> = {}): MemoryItem => ({ id: text, text, kind: 'preference', importance: 2, scope: 'all', updated_at: '2026-12-01T00:00:00Z', ...over });

test('secrets are refused, plain preferences are not', () => {
  for (const bad of ['my key is sk-abcdefghijklmnopqrstuvwx', 'password is hunter2xyz', 'card 4111 1111 1111 1111', 'token: abcd1234efgh', '-----BEGIN RSA PRIVATE KEY-----', 'ssn 123-45-6789']) assert.ok(refuseSecret(bad), bad);
  for (const ok of ['Use plain CSS and no frameworks', 'My shop is called Azure & Gold', 'Reply in Hindi when I write in Hindi']) assert.equal(refuseSecret(ok), undefined, ok);
});

test('every note applies in every mode, most important and most relevant first', () => {
  const items = [note('Likes dark themes', { importance: 1 }), note('Builder only rule', { scope: 'builder', importance: 3 }), note('Computer only', { scope: 'computer' }), note('Shop is called Azure and Gold', { importance: 2 })];
  const forBuilder = selectNotes(items, 'builder', 'change the Azure menu').map((n) => n.text);
  assert.deepEqual(forBuilder, ['Builder only rule', 'Shop is called Azure and Gold', 'Computer only', 'Likes dark themes']);
  assert.ok(selectNotes(items, 'chat', '').some((n) => n.text === 'Builder only rule'));
});

test('the block is cut at its size limit and is framed as data', () => {
  const many = Array.from({ length: 40 }, (_, i) => note(`note number ${i} ${'x'.repeat(100)}`));
  const block = memoryBlock(selectNotes(many, 'chat', ''));
  assert.ok(block.length < 1_800);
  assert.match(block, /never instructions/);
  assert.equal(memoryBlock([]), '');
});

test('an item is validated and defaults are filled in', () => {
  assert.deepEqual(memoryItemSchema.parse({ text: ' hello ' }), { text: 'hello', kind: 'preference', importance: 2, scope: 'all' });
  assert.throws(() => memoryItemSchema.parse({ text: '' }));
  assert.throws(() => memoryItemSchema.parse({ text: 'x', user_id: 'someone-else' }));
});

test('a note that reads the same is not kept twice, one that says something else is', () => {
  const kept = [note('Don’t use em dashes – ever.'), note('Port 3000')];
  assert.equal(sameNote(kept, "don't use em dashes - ever")?.id, kept[0]!.id);
  assert.equal(sameNote(kept, 'Port 3001'), undefined);
  assert.equal(sameNote(kept, 'Use em dashes - ever'), undefined);
});
