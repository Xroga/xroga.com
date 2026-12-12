import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runTask, type Reply, type Turn } from './agent';
import { forgetRoutine, routineFor, saveRoutine } from './routines';

const store = () => { const kept = new Map<string, string>(); return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } }; };
const turn = (tool: string, args: Record<string, unknown>, result: unknown = { ok: true }): Turn => ({ tool, args, result: JSON.stringify(result) });
const ask = 'make a Reports folder on my desktop';

test('a run that went straight is kept as its actions, without the looking', () => {
  const s = store();
  assert.ok(saveRoutine(ask, [turn('info', {}), turn('mkdir', { path: '~/Desktop/Reports' }), turn('open', { target: '~/Desktop/Reports' })], s));
  assert.deepEqual(routineFor('  Make a Reports folder on my  desktop ', s), [{ tool: 'mkdir', args: { path: '~/Desktop/Reports' } }, { tool: 'open', args: { target: '~/Desktop/Reports' } }]);
  assert.equal(routineFor('make a Photos folder on my desktop', s), undefined);
  forgetRoutine(ask, s);
  assert.equal(routineFor(ask, s), undefined);
});

test('a press by number is turned into a press by the name on the control', () => {
  const s = store();
  assert.ok(saveRoutine('turn on dark mode in the settings window', [
    turn('screen', { window: 'Settings' }, { controls: [{ id: 3, type: 'CheckBox', name: 'Dark mode' }, { id: 5, type: 'Edit', name: 'Title' }] }),
    turn('click', { id: 3, name: 'Dark mode', state: 'on' }), turn('type', { window: 'Settings', id: 5, text: 'Home' })], s));
  assert.deepEqual(routineFor('turn on dark mode in the settings window', s), [
    { tool: 'click', args: { window: 'Settings', name: 'Dark mode', state: 'on' } }, { tool: 'type', args: { window: 'Settings', name: 'Title', text: 'Home' } }]);
});

test('runs that depend on what was found that day, or that cannot be repeated safely, are not kept', () => {
  const s = store();
  const no = (request: string, turns: Turn[]) => assert.equal(saveRoutine(request, turns, s), false, request);
  no('move my newest invoice to documents', [turn('list', { path: '~/Downloads' }, { entries: [{ name: 'invoice-8841.pdf' }] }), turn('move', { path: '~/Downloads/invoice-8841.pdf', to: '~/Documents/invoice-8841.pdf' })]);
  no('summarise my notes file into a new file', [turn('read', { path: '~/notes.txt' }, { text: 'long' }), turn('write', { path: '~/summary.txt', text: 'short' })]);
  no('put todays ip address in a file', [turn('run', { command: 'ipconfig' }, { exitCode: 0, output: 'IPv4 10.0.0.7' }), turn('write', { path: '~/ip.txt', text: '10.0.0.7' })]);
  no('delete the old folder on desktop', [turn('mkdir', { path: 'a' }), turn('delete', { path: '~/Desktop/old' })]);
  no('click the small icon in paint', [turn('windows', {}), turn('mouse', { window: 'Paint', x: 5, y: 9 })]);
  no('install the player app for me', [turn('run', { command: 'winget install x' }, { exitCode: 1 })]);
  no('start the long export for me', [turn('run', { command: 'export' }, { running: true, id: 4 })]);
  no('do it', [turn('mkdir', { path: 'a' }), turn('mkdir', { path: 'b' })]);
});

const deps = (over: object) => ({ step: async (): Promise<Reply> => ({ done: 'ok', status: 'complete' }), tool: async () => ({ ok: true, result: { ok: true } }), approve: async () => true, onStep: () => {}, pause: async () => {}, ...over });

test('saved steps run before the model is asked, which then checks them once', async () => {
  const ran: string[] = [];
  let asked = 0;
  await runTask(deps({ routine: [{ tool: 'mkdir', args: { path: 'a' } }, { tool: 'open', args: { target: 'a' } }], tool: async (name: string) => { ran.push(name); return { ok: true, result: {} }; },
    step: async (turns: Turn[]) => { asked += 1; assert.equal(turns.length, 2); assert.match(turns[1]!.result, /repeated from an earlier/i); return { done: 'Made it.', status: 'complete' }; } }), new AbortController().signal);
  assert.deepEqual(ran, ['mkdir', 'open']);
  assert.equal(asked, 1);
});

test('a saved step that fails or changes nothing stops the replay and hands over', async () => {
  for (const bad of [{ ok: false, error: 'gone' }, { ok: true, result: { changed: [] } }]) {
    const ran: string[] = [];
    let dropped = 0;
    await runTask(deps({ routine: [{ tool: 'click', args: { window: 'w', name: 'Go' } }, { tool: 'mkdir', args: { path: 'a' } }], tool: async (name: string) => { ran.push(name); return bad; }, routineFailed: () => { dropped += 1; },
      step: async () => ({ done: 'It could not be done.', status: 'blocked' }) }), new AbortController().signal);
    assert.deepEqual(ran, ['click']);
    assert.equal(dropped, 1);
  }
});

test('a saved step still needs the same approval as the first time', async () => {
  let approvedRuns = 0;
  await runTask(deps({ routine: [{ tool: 'click', args: { window: 'w', name: 'Go' } }], approve: async () => false, tool: async (_n: string, _a: object, approved: boolean) => { if (approved) approvedRuns += 1; return { ok: false, needsApproval: true }; }, step: async () => ({ done: 'Not allowed.', status: 'blocked' }) }), new AbortController().signal);
  assert.equal(approvedRuns, 0);
});
