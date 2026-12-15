import { describe, expect, it } from 'vitest';
import { thinkingOffFetch } from '../providers';

const sent = async (baseUrl: string, body: Record<string, unknown>) => {
  let wire = '';
  const base = (async (_: unknown, init?: RequestInit) => {
    wire = String(init?.body);
    return new Response('{}');
  }) as typeof fetch;
  await thinkingOffFetch(baseUrl, base)!(`${baseUrl}/chat/completions`, { method: 'POST', body: JSON.stringify(body) });
  return JSON.parse(wire) as Record<string, unknown>;
};

describe('thinking off on Zurelay', () => {
  it('replaces effort none, which Zurelay holds for over 40 seconds', async () => {
    expect(await sent('https://api.zurelay.com/v1', { model: 'm', reasoning_effort: 'none' })).toEqual({ model: 'm', thinking: { type: 'disabled' } });
  });
  it('keeps any other effort', async () => {
    expect(await sent('https://api.zurelay.com/v1', { reasoning_effort: 'high' })).toEqual({ reasoning_effort: 'high' });
  });
  it('leaves other servers alone', async () => {
    expect(await sent('https://example.com/v1', { reasoning_effort: 'none' })).toEqual({ reasoning_effort: 'none' });
  });
});
