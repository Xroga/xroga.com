import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TenantContext } from '../security/tenantContext.js';
import { keepLearned, takeLearned, LEARNED_ROOM, type LearnedStore } from './learnedSkills.js';

const context = { userId: 'u' } as TenantContext;
const store = (over: Partial<LearnedStore> = {}) => {
  const added: string[] = [];
  return { added, enabled: async () => true, archive: async (_id: string) => {}, notes: async () => [{ id: 'mine', text: 'Use British spelling.', source: 'user' }, { id: 'old', text: 'Use a light theme.', source: 'suggested' }], learnedCount: async () => 0, add: async (text: string) => { added.push(text); }, ...over };
};

test('a learn block is taken out of the reply and its habit read', () => {
  const read = takeLearned('Done.\n```learn\nGive their sites a dark theme.\n```\n```css path=a.css\nb{}\n```');
  assert.equal(read.learned, 'Give their sites a dark theme.');
  assert.doesNotMatch(read.text, /learn|dark theme/);
  assert.match(read.text, /path=a\.css/);
  assert.equal(takeLearned('No block here.').learned, undefined);
});

test('a habit is saved once, never when memory is off, full, repeated or holding a secret', async () => {
  const open = store();
  assert.equal(await keepLearned(context, 'Give their sites a dark theme.', open), true);
  assert.deepEqual(open.added, ['Give their sites a dark theme.']);
  assert.equal(await keepLearned(context, 'use british spelling', store()), false);
  assert.equal(await keepLearned(context, 'x', store({ enabled: async () => false })), false);
  assert.equal(await keepLearned(context, 'x', store({ learnedCount: async () => LEARNED_ROOM })), false);
  assert.equal(await keepLearned(context, 'Their password is hunter22', store()), false);
  assert.equal(await keepLearned(context, 'x', store({ add: async () => { throw new Error('down'); } })), false);
});

test('a correction puts away the learned note it replaces, and never a note the person wrote', async () => {
  const read = takeLearned('```learn\nGive their sites a dark theme.\nreplaces: Use a light theme.\n```');
  assert.equal(read.learned, 'Give their sites a dark theme.');
  assert.equal(read.replaces, 'Use a light theme.');
  const gone: string[] = [];
  const open = store({ archive: async (id: string) => { gone.push(id); } });
  assert.equal(await keepLearned(context, read.learned!, open, read.replaces), true);
  assert.equal(await keepLearned(context, 'Use American spelling.', open, 'Use British spelling.'), true);
  assert.deepEqual(gone, ['old']);
});
