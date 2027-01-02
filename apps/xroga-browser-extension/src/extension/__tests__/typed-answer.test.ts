// A message typed while the task waits on a question is its answer, so nothing sits behind a card that needs a click.
import { describe, expect, it } from 'vitest';
import { PromptBroker } from '../prompt-broker';

const hooks = (typed: boolean) => {
  const opened: string[] = [];
  return {
    opened,
    broker: new PromptBroker({
      emit: (_id, body) => { if (body.type === 'prompt_open') opened.push(body.prompt.kind); },
      waiting: () => undefined,
      conversationOf: () => 'c1',
      tabUrl: async () => 'https://example.com/',
      remember: async () => undefined,
      typedAlready: () => typed,
    }),
  };
};

describe('a typed message and a question', () => {
  it('answers a question asked after the person already typed, without a card', async () => {
    const { broker, opened } = hooks(true);
    const answer = await broker.userPrompt().ask({ kind: 'input', message: 'Which one?', tabId: 1 } as never, new AbortController().signal);
    expect(answer).toMatchObject({ outcome: 'continue' });
    expect(opened).toEqual([]);
  });

  it('still opens the card for a step only the person can do', async () => {
    const { broker, opened } = hooks(true);
    const abort = new AbortController();
    const waiting = broker.userPrompt().ask({ kind: 'takeover', message: 'Sign in', tabId: 1 } as never, abort.signal);
    await new Promise(r => setTimeout(r, 10));
    expect(opened).toEqual(['ask-takeover']);
    abort.abort();
    expect(await waiting).toEqual({ outcome: 'cancel' });
  });
});
