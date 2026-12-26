import { describe, expect, it } from 'vitest';
import { CallScheduler, directRunner, programText, show } from '../ptc';

const tick = (ms: number) => new Promise(r => setTimeout(r, ms));

describe('run_code programs', () => {
  it('runs a loop of tool calls and returns only what was printed', async () => {
    const seen: string[] = [];
    const r = await directRunner({
      code: `const out = [];
        for (const q of ['a', 'b', 'c']) out.push((await tools.web_search({ query: q })).text);
        inspect(out.join(','));`,
      tools: ['web_search'],
      call: async (_n, args) => { seen.push((args as { query: string }).query); return { text: 'r-' + (args as { query: string }).query }; },
      signal: new AbortController().signal,
    });
    expect(seen).toEqual(['a', 'b', 'c']);
    expect(r).toEqual({ output: 'r-a,r-b,r-c' });
  });

  it('lets the program catch a failed call and go on', async () => {
    const r = await directRunner({
      code: `try { await tools.http_get({ url: 'x' }); } catch (e) { inspect('caught ' + e.message); }
        inspect((await tools.http_get({ url: 'y' })).text);`,
      tools: ['http_get'],
      call: async (_n, args) => { if ((args as { url: string }).url === 'x') throw new Error('http_get: 504'); return { text: 'ok' }; },
      signal: new AbortController().signal,
    });
    expect(r.output).toBe('caught http_get: 504\nok');
    expect(r.error).toBeUndefined();
  });

  it('refuses a tool that is not offered and reports an uncaught error with what was printed so far', async () => {
    const r = await directRunner({ code: `inspect('before'); await tools.done({});`, tools: ['web_search'], call: async () => ({}), signal: new AbortController().signal });
    expect(r.output).toBe('before');
    expect(r.error).toMatch(/no tool is called done/);
    expect(programText(r, 0, 0)).toMatch(/stopped with an error/);
  });

  it('shows a tool result by its text', () => {
    expect(show({ text: 'hello', data: { a: 1 } })).toBe('hello');
    expect(show({ a: 1 })).toContain('"a": 1');
  });
});

describe('CallScheduler', () => {
  it('runs reads together and a change alone, in order', async () => {
    const s = new CallScheduler(10);
    const log: string[] = [];
    let live = 0;
    let most = 0;
    const job = (name: string, read: boolean) => s.run(read, async () => {
      live++; most = Math.max(most, live); log.push(`start ${name}`);
      await tick(20);
      live--; log.push(`end ${name}`);
    });
    await Promise.all([job('r1', true), job('r2', true), job('w', false), job('r3', true)]);
    expect(log.indexOf('start w')).toBeGreaterThan(log.indexOf('end r2'));
    expect(log.indexOf('start r3')).toBeGreaterThan(log.indexOf('end w'));
    expect(most).toBe(2);
  });

  it('holds reads to the width', async () => {
    const s = new CallScheduler(3);
    let live = 0;
    let most = 0;
    await Promise.all(Array.from({ length: 9 }, () => s.run(true, async () => { live++; most = Math.max(most, live); await tick(10); live--; })));
    expect(most).toBe(3);
  });
});
