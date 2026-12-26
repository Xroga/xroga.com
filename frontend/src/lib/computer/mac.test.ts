import assert from 'node:assert/strict';
import test from 'node:test';
import { connectCommand, systemOf } from './store';

test('the Mac and Linux line fetches the helper from this site and hands it the key', () => {
  assert.equal(connectCommand('ab12', 'https://example.test'), 'curl -fsSL https://example.test/connect/unix.py | XROGA_KEY=ab12 XROGA_REMEMBER=1 XROGA_ORIGIN=https://example.test python3');
});

test('the system is told apart, and a phone is not mistaken for a computer', () => {
  assert.equal(systemOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'windows');
  assert.equal(systemOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'), 'unix');
  assert.equal(systemOf('Mozilla/5.0 (X11; Linux x86_64)'), 'unix');
  assert.equal(systemOf('Mozilla/5.0 (Linux; Android 15; Pixel)'), 'phone');
  assert.equal(systemOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), 'phone');
});

test('a computer step that never answers is asked again, and Stop still ends it', async () => {
  const { askStep } = await import('./agent');
  let calls = 0;
  const hung = { step: (_turns: unknown, signal: AbortSignal) => { calls++; return calls < 3 ? new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))) : Promise.resolve({ say: 'ok' }); }, pause: async () => {} } as never;
  assert.deepEqual(await askStep(hung, [], new AbortController().signal, undefined, 10), { say: 'ok' });
  assert.equal(calls, 3);
  const controller = new AbortController();
  const waiting = askStep({ step: (_t: unknown, signal: AbortSignal) => new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))), pause: async () => {} } as never, [], controller.signal, undefined, 5_000);
  controller.abort(new Error('stopped'));
  await assert.rejects(waiting, /stopped|aborted/);
});

test('the permission menu holds only the three modes, and the computer has its own button', async () => {
  const { readFileSync } = await import('node:fs');
  const menu = readFileSync(new URL('../../components/terminal/ModeMenu.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(menu, /Share one folder/);
  assert.match(menu, /function ComputerButton\(\)/);
  const panel = menu.slice(menu.indexOf('className={styles.panel}'), menu.indexOf('</AnchoredPortalPopover>'));
  assert.doesNotMatch(panel, /Connect my computer|computer\.connect/);
});

test('a browser that refused this device is noticed, and nobody is asked to paste a line on Windows', async () => {
  const store = await import('./store');
  const set = (state: string) => Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { permissions: { query: async () => ({ state }) } } });
  const before = Object.getOwnPropertyDescriptor(globalThis, 'navigator')!;
  try {
    set('denied'); assert.equal(await store.browserBlocks(), true);
    set('prompt'); assert.equal(await store.browserBlocks(), false);
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
    assert.equal(await store.browserBlocks(), false);
  } finally { Object.defineProperty(globalThis, 'navigator', before); }
  assert.equal('windowsCommand' in store, false);
});

test('a step whose answer was lost on the way is asked again with how often that happened', async () => {
  const { askStep } = await import('./agent');
  const told: Array<number | undefined> = [];
  const deps = { pause: async () => {}, step: async (...given: unknown[]) => { told.push(given[5] as number | undefined); if (told.length < 4) throw Object.assign(new Error(told.length === 2 ? 'The step returned nothing usable.' : 'lost'), { status: 502 }); return { done: 'ok' }; } };
  await askStep(deps as never, [], new AbortController().signal);
  assert.deepEqual(told, [0, 1, 1, 2]);
});
