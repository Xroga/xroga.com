import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openInAnotherTab, showsChat } from './tabChat';
import { buildsInWords, withoutBuildMarks } from './chatHistory';

test('a tab knows when a chat is open in another tab, and lets go of the one it leaves', async () => {
  const held = new Map<string, number>();
  const locks = {
    request: async (name: string, _options: unknown, work: () => Promise<void>) => { held.set(name, (held.get(name) ?? 0) + 1); await work(); held.set(name, held.get(name)! - 1); },
    query: async () => ({ held: [...held].flatMap(([name, count]) => Array.from({ length: count }, () => ({ name }))) }),
  } as never;
  assert.equal(await openInAnotherTab('film', locks), false);
  held.set('xroga-chat-open:film', 1);
  assert.equal(await openInAnotherTab('film', locks), true);
  showsChat('dragon', locks);
  assert.equal(held.get('xroga-chat-open:dragon'), 1);
  assert.equal(await openInAnotherTab('dragon', locks), false, 'its own chat is not another tab\'s');
  held.set('xroga-chat-open:dragon', 2);
  assert.equal(await openInAnotherTab('dragon', locks), true, 'opened on purpose in a second tab');
  held.set('xroga-chat-open:dragon', 1);
  showsChat('runner', locks);
  await new Promise((done) => setTimeout(done));
  assert.equal(held.get('xroga-chat-open:dragon'), 0);
});

test('the model reads an earlier build in words and can never put an old build into a new answer', () => {
  const mark = '```xroga-build\n773f0a79-1111-4222-8333-444455556666\n```';
  const [turn, plain] = buildsInWords([{ role: 'assistant', content: mark }, { role: 'user', content: 'a dragon model' }], () => 'Xroga built a zoo film');
  assert.equal(turn!.content, '(Xroga built a zoo film)');
  assert.equal(plain!.content, 'a dragon model');
  assert.match(buildsInWords([{ content: mark }])[0]!.content, /built software here/);
  assert.equal(withoutBuildMarks(`Here it is.\n\n${mark}\n\nEnjoy.`), 'Here it is.\n\nEnjoy.');
});
