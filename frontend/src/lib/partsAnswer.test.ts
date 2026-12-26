import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerWithParts, partsProgress } from './partsAnswer';

test('progress names each part and its state, never the internal steps', () => {
  const text = partsProgress({ status: 'running', tasks: [
    { id: 'root', title: 'Plan the work', state: 'succeeded' },
    { id: 'sa1-uae', title: 'UAE costs', state: 'succeeded' },
    { id: 'sa2-oman', title: 'Oman costs', state: 'running' },
    { id: 'join', title: 'Combine the results', state: 'pending' },
  ] });
  assert.match(text, /2 parts at the same time \(1 done\)/);
  assert.match(text, /- Oman costs: working/);
  assert.doesNotMatch(text, /Plan the work|Combine/);
});

test('the combined answer comes back as the reply, with progress shown on the way', async () => {
  const seen: string[] = [];
  let polls = 0;
  const fetcher = (async (path: string, init?: RequestInit) => {
    if (init?.method === 'POST') { await new Promise((r) => setTimeout(r, 30)); return { status: 'succeeded', answer: 'Combined answer', tasks: [] }; }
    polls += 1;
    return { status: 'running', tasks: [{ id: 'sa1-a', title: 'Part A', state: 'running' }] };
  }) as Parameters<typeof answerWithParts>[1];
  const result = await answerWithParts('goal', fetcher, { onPartial: (text) => seen.push(text), everyMs: 5 });
  assert.equal(result.response, 'Combined answer');
  assert.ok(polls >= 1);
  assert.ok(seen.some((text) => text.includes('Part A: working')));
});

test('no answer from the parts is an error, so the normal answer can take over', async () => {
  const fetcher = (async () => ({ status: 'failed', tasks: [] })) as Parameters<typeof answerWithParts>[1];
  await assert.rejects(answerWithParts('goal', fetcher, { everyMs: 5 }));
});
