import { describe, expect, it } from 'vitest';
import { clip, fitRequest, MAX_DESCRIPTION, MAX_TEXT } from '../fit-request';

describe('fitRequest', () => {
  it('keeps the start and the end of an over-long message and says what was cut', () => {
    const long = 'A'.repeat(30_000) + 'MIDDLE' + 'B'.repeat(30_000);
    const out = clip(long, MAX_TEXT);
    expect(out.length).toBeLessThanOrEqual(MAX_TEXT);
    expect(out.startsWith('AAAA')).toBe(true);
    expect(out.endsWith('BBBB')).toBe(true);
    expect(out).toContain('characters cut to fit the request');
  });

  it('leaves a request that already fits unchanged', () => {
    const request = { messages: [{ role: 'user', content: 'hello' }], tools: [{ type: 'function', function: { name: 'a', description: 'b', parameters: {} } }] };
    expect(fitRequest(request)).toEqual(request);
  });

  it('fits long string content, text parts, tool descriptions and over-long call arguments', () => {
    const request = {
      messages: [
        { role: 'user', content: 'x'.repeat(70_000) },
        { role: 'tool', content: [{ type: 'text', text: 'y'.repeat(70_000) }] },
        { role: 'assistant', content: null, tool_calls: [{ id: '1', type: 'function', function: { name: 'f', arguments: 'z'.repeat(20_000) } }] },
      ],
      tools: [{ type: 'function', function: { name: 'f', description: 'd'.repeat(9_000), parameters: {} } }],
    };
    const out = fitRequest(request) as any;
    expect(out.messages[0].content.length).toBeLessThanOrEqual(MAX_TEXT);
    expect(out.messages[1].content[0].text.length).toBeLessThanOrEqual(MAX_TEXT);
    expect(() => JSON.parse(out.messages[2].tool_calls[0].function.arguments)).not.toThrow();
    expect(out.tools[0].function.description.length).toBeLessThanOrEqual(MAX_DESCRIPTION);
  });
});

describe('limits a server states for itself', () => {
  it('uses them instead of the built-in numbers, and keeps the built-in ones when none are stated', async () => {
    const { fitRequest, MAX_TEXT } = await import('../fit-request');
    const long = 'x'.repeat(MAX_TEXT + 5_000);
    const req = { messages: [{ role: 'user', content: long }] };
    expect((fitRequest(req).messages[0] as { content: string }).content.length).toBeLessThanOrEqual(MAX_TEXT);
    expect((fitRequest(req, { textChars: 200_000 }).messages[0] as { content: string }).content).toBe(long);
  });
});

describe('no silent loss of work', () => {
  it('resends every earlier tool call and every message part when the server states no count limit', async () => {
    const { fitRequest } = await import('../fit-request');
    const calls = Array.from({ length: 150 }, (_, i) => ({ id: 'c' + i, type: 'function', function: { name: 'f', arguments: '{}' } }));
    const parts = Array.from({ length: 80 }, (_, i) => ({ type: 'text', text: 'p' + i }));
    const out = fitRequest({ messages: [{ role: 'assistant', tool_calls: calls, content: parts }] }) as { messages: Array<{ tool_calls: unknown[]; content: unknown[] }> };
    expect(out.messages[0].tool_calls).toHaveLength(150); expect(out.messages[0].content).toHaveLength(80);
  });
});
