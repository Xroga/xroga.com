import { describe, expect, it, vi } from 'vitest';

const calls: Array<{ text: string; signal?: AbortSignal; reply: () => void }> = [];
vi.mock('@src/llm', () => ({
  streamTurn: (o: { messages: Array<{ content: Array<{ text: string }> }>; signal?: AbortSignal }) =>
    new Promise(resolve => {
      const text = o.messages[0]!.content[0]!.text;
      const count = text.split('<post ').length - 1;
      calls.push({ text, signal: o.signal, reply: () => resolve({ text: Array.from({ length: count }, (_, i) => `${i + 1}|80|asks_for_service|wants it`).join('\n') }) });
    }),
}));
vi.mock('../run', () => ({ learnFrom: () => {}, sideCallLimit: (_: unknown, n: number) => n, turnEffort: () => ({}) }));

import { judgeIntent } from '../intent-judge';
import { kindOf } from '../tools';
import type { ResolvedModel } from '../run';

const post = (n: number) => ({ source: 's', title: `post ${n}`, text: 'need a website' });
const posts = (from: number, count: number) => Array.from({ length: count }, (_, i) => post(from + i));
const model = () => ({ chat: {}, oneAtATime: true }) as unknown as ResolvedModel;
const tick = () => new Promise(done => setTimeout(done, 0));

describe('judging for a model that answers one request at a time', () => {
  it('keeps one call out and sends what piled up together', async () => {
    calls.length = 0;
    const m = model();
    const first = judgeIntent(m, 'sites', posts(0, 2));
    await tick();
    const rest = [judgeIntent(m, 'sites', posts(2, 3)), judgeIntent(m, 'sites', posts(5, 4))];
    await tick();
    expect(calls).toHaveLength(1);
    calls[0]!.reply();
    await tick();
    expect(calls).toHaveLength(2);
    expect(calls[1]!.text.split('<post ').length - 1).toBe(7);
    calls[1]!.reply();
    expect((await first).every(v => v?.intent === 80)).toBe(true);
    expect((await Promise.all(rest)).flat()).toHaveLength(7);
  });

  it('a stopped search answers at once and sends none of its waiting posts', async () => {
    calls.length = 0;
    const m = model();
    const stop = new AbortController();
    const search = judgeIntent(m, 'sites', posts(0, 120), stop.signal);
    await tick();
    stop.abort();
    expect((await search).every(v => v === null)).toBe(true);
    await tick();
    expect(calls).toHaveLength(1);
    expect(calls[0]!.signal?.aborted).toBe(true);
    const next = judgeIntent(m, 'sites', posts(0, 1));
    await tick();
    expect(calls).toHaveLength(2);
    calls[1]!.reply();
    expect((await next)[0]?.intent).toBe(80);
  });

  it('the long hunt is a read, so a new message can cut it short', () => {
    expect(kindOf('hunt_leads', {})).toBe('read');
  });
});
