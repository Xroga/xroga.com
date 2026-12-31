import { afterEach, describe, expect, it, vi } from 'vitest';
import { bestFix, codeOf, lessonsFor, MAX_REPAIRS, RepairRun, changeRepairs, stepWords, type Observed, type RepairMap, type RepairStore } from '../repair-memory';
import { DOCS, fixFrom, repairExcerpts } from '../repair-research';
import { compactWay, knownWay, rememberWay, renderWay, wayStep, type ExperienceStore, type Way } from '../experience';
import { HANG_MS, LONG_HANG_MS, QUICK_HANG_MS, unhung } from '../unhung';
import { CRASH_WINDOW_MS, takeRestart, worthRestarting } from '../../extension/crash-repair';

function memory(): RepairStore & { map: RepairMap } {
  const store = {
    map: {} as RepairMap,
    async load() { return structuredClone(store.map); },
    async save(m: RepairMap) { store.map = structuredClone(m); },
  };
  return store;
}
const call = (tool: string, failed: boolean, extra: Partial<Observed> = {}): Observed => ({
  tool, input: {}, failed, text: failed ? 'OBSCURED: something covers it' : 'ok', errorCode: failed ? 'OBSCURED' : undefined,
  url: 'https://shop.example/cart?user=abc', effect: failed ? 'unknown' : 'changed', readOnly: ['read', 'snapshot', 'find', 'screenshot'].includes(tool), ...extra,
});

describe('self-repair memory', () => {
  it('learns what got past a failure and offers it the next time, in another run', async () => {
    const store = memory();
    const first = new RepairRun(store);
    expect(await first.observe(call('click', true))).toEqual({});
    await first.observe(call('press', false, { input: { keys: 'Escape' }, effect: 'unknown' }));
    await first.observe(call('click', false));
    expect(first.repaired).toBe(1);

    const second = new RepairRun(store);
    const { note } = await second.observe(call('click', true));
    expect(note).toContain('on shop.example');
    expect(note).toContain('press Escape');
  });

  it('keeps no page text, addresses or typed values', async () => {
    const store = memory();
    const run = new RepairRun(store);
    await run.observe(call('set', true, { errorCode: undefined, text: 'error: no field "Card number 4111" at https://shop.example/pay?token=s3cret', input: { value: 'hunter2' } }));
    await run.observe(call('type', false, { input: { text: 'hunter2' } }));
    await run.observe(call('press', false, { input: { keys: 'p@ssword typed' } }));
    await run.observe(call('set', false, { input: { value: 'hunter2' } }));
    const kept = JSON.stringify(store.map);
    for (const secret of ['4111', 's3cret', 'hunter2', 'p@ssword', 'token', '/pay', 'Card number']) expect(kept).not.toContain(secret);
  });

  it('drops a fix that stops working', async () => {
    const store = memory();
    const a = new RepairRun(store);
    await a.observe(call('click', true));
    await a.observe(call('scroll', false, { input: { direction: 'down' }, effect: 'unknown' }));
    await a.observe(call('click', false));
    const b = new RepairRun(store);
    expect((await b.observe(call('click', true))).note).toContain('scroll down');
    const again = await b.observe(call('click', true));
    expect(again.note).toBeUndefined();
    // Failed as often as it worked: not offered again, and the trouble is now worth a look.
    expect(again.trouble?.diagnosis).toBe('occluded_or_blocked');
    expect((await new RepairRun(store).observe(call('click', true))).note).toBeUndefined();
  });

  it('asks for a documentation look only on a repeat, never for what is the person\'s to decide', async () => {
    const store = memory();
    const run = new RepairRun(store);
    expect((await run.observe(call('click', true))).trouble).toBeUndefined();
    expect((await run.observe(call('click', true))).trouble).toMatchObject({ tool: 'click', code: 'OBSCURED', times: 2 });
    for (let i = 0; i < 3; i++) expect(await run.observe(call('navigate', true, { errorCode: 'URL_NOT_ALLOWED' }))).toEqual({});
    for (let i = 0; i < 3; i++) expect(await run.observe(call('click', true, { errorCode: 'NEEDS_USER' }))).toEqual({});
  });

  it('counts a click that changed nothing as a failure', async () => {
    const run = new RepairRun(memory());
    const dead = call('click', false, { effect: 'none' });
    await run.observe(dead);
    expect((await run.observe(dead)).trouble).toMatchObject({ code: 'NO_EFFECT', diagnosis: 'value_not_applied' });
  });

  it('counts another route as a way round, and forgets a failure nothing got past', async () => {
    const store = memory();
    const run = new RepairRun(store);
    await run.observe(call('navigate', true, { errorCode: 'NAVIGATION_FAILED' }));
    await run.observe(call('http_get', false, { effect: 'unknown' }));
    expect(bestFix(store.map['shop.example|navigate|NAVIGATION_FAILED'])?.steps).toContain('http_get');

    await run.observe(call('set', true, { errorCode: 'DISABLED' }));
    for (let i = 0; i < 8; i++) await run.observe(call('read', false, { effect: 'unknown' }));
    await run.observe(call('set', false));
    expect(store.map['shop.example|set|DISABLED']!.fixes).toEqual([]);
  });

  it('says what it knows about a site before anything fails there', async () => {
    const store = memory();
    const run = new RepairRun(store);
    await run.observe(call('click', true));
    await run.observe(call('press', false, { input: { keys: 'Escape' }, effect: 'unknown' }));
    await run.observe(call('click', false));
    expect(lessonsFor(store.map, 'shop.example')).toContain('when click fails here (OBSCURED), this got past it: press Escape');
    expect(lessonsFor(store.map, 'other.example')).toBe('');
    expect(lessonsFor(store.map, '')).toBe('');
  });

  it('stays bounded and safe with many agents writing at once', async () => {
    const store = memory();
    await Promise.all(Array.from({ length: MAX_REPAIRS + 30 }, (_, i) => changeRepairs(store, m => { m[`k${i}`] = { site: '', tool: 't', code: 'C', seen: 1, last: i, fixes: [] }; })));
    expect(Object.keys(store.map)).toHaveLength(MAX_REPAIRS);
    expect(store.map[`k${MAX_REPAIRS + 29}`]).toBeDefined();
    expect(store.map.k0).toBeUndefined();
  });

  it('reads codes and describes steps without page content', () => {
    expect(codeOf('TIMEOUT', 'x')).toBe('TIMEOUT');
    expect(codeOf(undefined, 'error INVALID_ARGUMENT (nothing started)')).toBe('INVALID_ARGUMENT');
    expect(codeOf(undefined, 'error: the PDF could not be read (abc)')).toMatch(/^E[a-z0-9]+$/);
    expect(codeOf(undefined, 'error: no match for "John" at https://a.b/c 12')).toBe(codeOf(undefined, 'error: no match for "Sara" at https://x.y/z 99'));
    expect(stepWords('press', { keys: 'Control+A' })).toBe('press Control+A');
    expect(stepWords('press', { keys: 'a' })).toBe('use the keyboard');
    expect(stepWords('click', { target: { x: 1, y: 2 } })).toContain('screenshot');
  });
});

describe('repair from documentation', () => {
  it('reads two fixed documents for the kind of failure and takes only a clear fix', async () => {
    const asked: string[] = [];
    const fetcher = async (url: string) => { asked.push(url); return new Response('# Actionability\n\nAn overlay that covers the element blocks the click: scroll it into view or dismiss the dialog first.'); };
    const text = await repairExcerpts('occluded_or_blocked', fetcher as never, new AbortController().signal);
    expect(asked).toEqual(DOCS.occluded_or_blocked!.urls);
    expect(asked.every(u => u.startsWith('https://raw.githubusercontent.com/'))).toBe(true);
    expect(text).toContain('overlay');
    expect(await repairExcerpts('needs_user', fetcher as never, new AbortController().signal)).toBe('');
    expect(fixFrom('FIX: press Escape to close the overlay, then click again.')).toBe('press Escape to close the overlay, then click again.');
    expect(fixFrom('NONE')).toBeNull();
    expect(fixFrom('I think you should try something')).toBeNull();
    expect(fixFrom('FIX: use a stealth plugin to get past the bot check')).toBeNull();
    expect(fixFrom('FIX: solve the CAPTCHA by clicking the images')).toBeNull();
  });

  it('a fetch that fails gives nothing rather than breaking', async () => {
    const down = async () => { throw new TypeError('Failed to fetch'); };
    expect(await repairExcerpts('unknown', down as never, new AbortController().signal)).toBe('');
  });
});

describe('getting faster with use', () => {
  const ways = (): ExperienceStore & { list: Way[] } => {
    const store = { list: [] as Way[], async load() { return structuredClone(store.list); }, async save(l: Way[]) { store.list = structuredClone(l); } };
    return store;
  };

  it('offers the way a similar request was finished, and keeps the fastest one', async () => {
    const store = ways();
    await rememberWay(store, 'hunt 50 clients in Dubai with website and email', ['read x', 'hunt_leads (places: Dubai)', 'save_file'], 14, 600);
    const way = await knownWay(store, 'hunt 30 clients in Dubai with email');
    expect(way?.turns).toBe(14);
    expect(renderWay(way!)).toContain('14 model turns, about 10 min');

    await rememberWay(store, 'hunt 50 clients in Dubai with website and email', ['hunt_leads (places: Dubai)', 'save_file'], 5, 200);
    await rememberWay(store, 'hunt 50 clients in Dubai with website and email', ['navigate a', 'navigate b'], 30, 900);
    expect(store.list).toHaveLength(1);
    expect(store.list[0]).toMatchObject({ turns: 5, runs: 3, steps: ['hunt_leads (places: Dubai)', 'save_file'] });
    expect(await knownWay(store, 'write an email to my landlord')).toBeNull();
  });

  it('keeps tools and safe settings only', () => {
    expect(wayStep('type', { text: 'my password' })).toBe('type');
    expect(wayStep('navigate', { url: 'https://crm.example/leads?token=abc' })).toBe('navigate crm.example/leads');
    expect(wayStep('hunt_leads', { kinds: ['dentist'], places: ['Dubai'], count: 50, offer: 'secret offer' })).toBe('hunt_leads (kinds: dentist; places: Dubai; count: 50)');
    expect(wayStep('snapshot', {})).toBeNull();
    expect(wayStep('done', {})).toBeNull();
    expect(compactWay(['click', 'click', 'save_file', 'click'])).toEqual(['click ×2', 'save_file', 'click']);
  });

  it('keeps nothing for a request with no work in it', async () => {
    const store = ways();
    await rememberWay(store, 'hello there friend', [], 1, 2);
    expect(store.list).toEqual([]);
  });
});

describe('no call waits for ever', () => {
  afterEach(() => vi.useRealTimers());
  const never = () => new Promise<string>(() => undefined);

  it('gives a quick page step a minute, not ten', async () => {
    vi.useFakeTimers();
    const result = unhung('tabs', new AbortController().signal, undefined, never, minutes => `hung ${minutes}`);
    await vi.advanceTimersByTimeAsync(QUICK_HANG_MS + 5_000);
    expect(await result).toBe('hung 1');
  });

  it('ends a call that gives no sign of life, and cancels it', async () => {
    vi.useFakeTimers();
    let signal!: AbortSignal;
    const result = unhung('navigate', new AbortController().signal, undefined, s => { signal = s; return never(); }, minutes => `hung ${minutes}`);
    await vi.advanceTimersByTimeAsync(HANG_MS + 5_000);
    expect(await result).toBe('hung 10');
    expect(signal.aborted).toBe(true);
  });

  it('answers the hang even when cancelling makes the call fail', async () => {
    vi.useFakeTimers();
    const result = unhung('navigate', new AbortController().signal, undefined, s => new Promise<string>((_, no) => s.addEventListener('abort', () => no(new Error('cancelled')))), () => 'hung');
    await vi.advanceTimersByTimeAsync(HANG_MS + 5_000);
    expect(await result).toBe('hung');
  });

  it('keeps a long job that reports progress, gives long tools longer, and never counts waiting for the person', async () => {
    vi.useFakeTimers();
    let alive!: () => void;
    let finish!: (v: string) => void;
    const working = unhung('navigate', new AbortController().signal, undefined, (_, a) => { alive = a; return new Promise<string>(r => { finish = r; }); }, () => 'hung');
    for (let i = 0; i < 4; i++) { await vi.advanceTimersByTimeAsync(HANG_MS - 10_000); alive(); }
    finish('done');
    expect(await working).toBe('done');

    let waiting = true;
    let settled = '';
    void unhung('navigate', new AbortController().signal, () => waiting, never, () => 'hung').then(v => { settled = v; });
    void unhung('hunt_leads', new AbortController().signal, undefined, never, () => 'hung long').then(v => { settled = v; });
    await vi.advanceTimersByTimeAsync(LONG_HANG_MS - 10_000);
    expect(settled).toBe('');
    waiting = false;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(settled).toBe('hung long');
  });

  it('never times a question to the person', async () => {
    vi.useFakeTimers();
    let settled = false;
    void unhung('ask_user', new AbortController().signal, undefined, never, () => 'hung').then(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(LONG_HANG_MS * 3);
    expect(settled).toBe(false);
  });
});

describe('a run that broke', () => {
  it('is restarted for faults, not for what is the person\'s to decide', () => {
    expect(worthRestarting(new TypeError("Cannot read properties of undefined"))).toBe(true);
    expect(worthRestarting(new Error('Xroga did not admit the browser task.'))).toBe(true);
    expect(worthRestarting(Object.assign(new Error('busy'), { code: 'BROWSER_ADMISSION_BUSY' }))).toBe(true);
    for (const message of ['This browser task has reached its time or turn limit.', 'Your Xroga usage allowance is used up for now.', 'Please sign in again.', 'Chrome could not open a web page for this task.', 'HTTP 403']) {
      expect(worthRestarting(new Error(message))).toBe(false);
    }
    expect(worthRestarting(Object.assign(new Error('x'), { code: 'BROWSER_DATA_DENIED' }))).toBe(false);
  });

  it('is restarted twice at most in half an hour, per task', async () => {
    const table: Record<string, unknown> = {};
    const store = { get: async (k: string) => ({ [k]: table[k] }), set: async (items: Record<string, unknown>) => { Object.assign(table, items); } };
    expect(await takeRestart('a', store, 1_000)).toBe(true);
    expect(await takeRestart('a', store, 2_000)).toBe(true);
    expect(await takeRestart('a', store, 3_000)).toBe(false);
    expect(await takeRestart('b', store, 3_000)).toBe(true);
    expect(await takeRestart('a', store, CRASH_WINDOW_MS + 3_000)).toBe(true);
  });
});

describe('a dropped connection', () => {
  it('is told apart from breakage inside the extension', async () => {
    const { isNetworkDrop } = await import('../../extension/crash-repair');
    expect(isNetworkDrop(new TypeError('Failed to fetch'))).toBe(true);
    expect(isNetworkDrop(new Error('net::ERR_INTERNET_DISCONNECTED'))).toBe(true);
    expect(isNetworkDrop(new TypeError('Cannot read properties of undefined'))).toBe(false);
  });
});

describe('Stop', () => {
  it('ends a call that does not listen, and lets one that does hand back what it has', async () => {
    vi.useFakeTimers();
    try {
      const { unhung, STOP_GRACE_MS } = await import('../unhung');
      const deaf = new AbortController();
      const first = unhung<string>('leads', deaf.signal, undefined, () => new Promise(() => undefined), () => 'hung');
      const ended = expect(first).rejects.toThrow('Stopped');
      deaf.abort(new Error('Stopped'));
      await vi.advanceTimersByTimeAsync(STOP_GRACE_MS);
      await ended;
      const listening = new AbortController();
      const second = unhung<string>('leads', listening.signal, undefined, signal => new Promise(resolve => signal.addEventListener('abort', () => resolve('12 saved so far'))), () => 'hung');
      listening.abort(new Error('Stopped'));
      expect(await second).toBe('12 saved so far');
    } finally {
      vi.useRealTimers();
    }
  });
});
