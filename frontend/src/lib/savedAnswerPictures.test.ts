import assert from 'node:assert/strict';
import { test } from 'node:test';
import { offeredOnly } from './offeredPictures';
import { sanitizeChatMessages } from './sanitizeChatMessages';

test('a saved answer shows its own photos and links again in a browser that never saw them', () => {
  const photo = 'https://images.example.com/times-square.jpg';
  const shop = 'https://shop.example.pk/whey';
  const [saved] = sanitizeChatMessages([{ id: '1', role: 'assistant', content: 'x', pictureUrls: [photo, shop, 'javascript:alert(1)'] }]);
  assert.deepEqual(saved!.pictureUrls, [photo, shop]);
  const block = offeredOnly({ kind: 'cards', cards: [{ title: 'Whey', picture: photo, action: { label: 'Buy', url: shop } }] } as never) as { cards: Array<{ picture?: string; action?: unknown }> };
  assert.equal(block.cards[0]!.picture, photo);
  assert.ok(block.cards[0]!.action);
});

test('a person’s own message cannot allow an address', () => {
  const [mine] = sanitizeChatMessages([{ id: '2', role: 'user', content: 'x', pictureUrls: ['https://tracker.example.com/a.png'] }]);
  assert.equal(mine!.pictureUrls, undefined);
});

test('nothing a message was saved with is lost on reload', () => {
  const saved = {
    id: '3', role: 'assistant', content: 'x', createdAt: 5, attachedFiles: [{ name: 'a.pdf', kind: 'pdf' }], modelReceiptId: 'r', buildStopped: true,
    stoppedRunId: 's', stoppedTodos: [{ id: '1', label: 'a', status: 'done' }], stoppedPhase: 2, stoppedActivityLog: ['a'], originalBuildPrompt: 'p',
    githubRepoName: 'o/r', capacityUnavailable: { prompt: 'p' }, updateTrail: { headline: 'h', files: [] },
  };
  const [back] = sanitizeChatMessages([saved]) as unknown as Array<Record<string, unknown>>;
  for (const [key, value] of Object.entries(saved)) assert.deepEqual(back![key], value, key);
});
