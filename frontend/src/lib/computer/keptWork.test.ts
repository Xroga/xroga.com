import test from 'node:test';
import assert from 'node:assert/strict';
import { leaveRun, stopRun } from '../chatRunControl';
import { KeptWork, stopKeptWork, withReply, workIn } from './keptWork';
import { beginGoal, checkpoint, holdNotes, keepTask, markDone, pauseTask, savedTask, setCheckpointOwner } from './checkpoint';

const screen = () => { const seen: string[] = []; return { seen, event: (name: string, payload: Record<string, unknown>) => void seen.push(`${name}:${String(payload.message)}`), thought: (text: string) => void seen.push(`thought:${text}`), content: (text: string) => void seen.push(`content:${text}`) }; };

test('opening another chat ends the wait and not the work, and coming back shows it all', async () => {
  const chat = new AbortController(), first = screen(), work = new KeptWork('chat-1', 'a1', chat.signal, first);
  work.event('progress', { message: 'one' });
  let finish = (_: string) => {};
  const run = new Promise<string>(resolve => { finish = resolve; });
  const waiting = work.whileOpen(run);
  leaveRun(chat);
  await assert.rejects(waiting, { name: 'AbortError' });
  assert.equal(work.signal.aborted, false);
  work.event('progress', { message: 'two' });
  work.thought('next');
  assert.deepEqual(first.seen, ['progress:one']);
  const again = screen(), back = new AbortController();
  workIn('chat-1')!.show(again, back.signal);
  assert.deepEqual(again.seen, ['progress:one', 'progress:two', 'thought:next']);
  leaveRun(back);
  assert.equal(work.shown, false);
  assert.equal(work.signal.aborted, false);
  finish('done');
  assert.equal(await run, 'done');
  work.end();
  assert.equal(workIn('chat-1'), undefined);
});

test('Stop ends the work, before it was left and after coming back', () => {
  const chat = new AbortController(), work = new KeptWork('chat-2', 'a', chat.signal, screen());
  stopRun(chat, 'a', async () => undefined);
  assert.equal(work.signal.aborted, true);
  const second = new AbortController(), other = new KeptWork('chat-3', 'b', second.signal, screen()), back = new AbortController();
  leaveRun(second);
  other.show(screen(), back.signal);
  back.abort();
  assert.equal(other.signal.aborted, true);
  const third = new KeptWork('chat-4', 'c', new AbortController().signal, screen());
  stopKeptWork();
  assert.equal(third.signal.aborted, true);
  for (const one of [work, other, third]) one.end();
});

test('work that may not stay ends when its chat is left', () => {
  const chat = new AbortController(), work = new KeptWork('chat-5', 'a', chat.signal, screen(), false);
  leaveRun(chat);
  assert.equal(work.signal.aborted, true);
  work.end();
});

test('the reply takes its place in the saved conversation', () => {
  assert.deepEqual(withReply([{ id: 'u', content: 'q' }, { id: 'a', content: '' }, { id: 'u2', content: 'x' }], { id: 'a', content: 'done' }).map(one => one.content), ['q', 'done', 'x']);
  assert.deepEqual(withReply([{ id: 'u', content: 'q' }], { id: 'a', content: 'done' }).map(one => one.content), ['q', 'done']);
});

test('work of a chat that was left writes in the notes of that chat', () => {
  const kept = new Map<string, string>();
  const store = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) };
  setCheckpointOwner('u:one', store);
  const { notes, release } = holdNotes();
  beginGoal('make the robot', notes);
  setCheckpointOwner('u:two', store);
  beginGoal('another thing');
  markDone('arm built', undefined, notes);
  keepTask({ request: 'make the robot', turns: [{ tool: 'run', args: {}, result: 'ok' }] }, notes);
  assert.deepEqual(checkpoint().done, []);
  assert.equal(savedTask('make the robot'), undefined);
  setCheckpointOwner('u:one', store);
  assert.deepEqual(checkpoint().done, ['arm built']);
  assert.equal(savedTask('continue')?.request, 'make the robot');
  pauseTask(notes);
  release();
  setCheckpointOwner('u:two', store);
  setCheckpointOwner('u:one', store);
  assert.deepEqual([checkpoint().goal, checkpoint().done], ['make the robot', ['arm built']]);
  setCheckpointOwner('', store);
});

test('the ending is told to the screen that shows the work now, not to the one that started it', () => {
  const told: string[] = [];
  const named = (name: string) => ({ ...screen(), ended: (stopped: boolean) => void told.push(`${name} ended ${stopped}`), settled: (reply: { content: string }) => void told.push(`${name} got ${reply.content}`) });
  const chat = new AbortController(), work = new KeptWork('chat-9', 'a', chat.signal, named('Workspace'));
  leaveRun(chat);
  work.show(named('Plugins'), new AbortController().signal);
  work.ended(false);
  work.settled({ id: 'a', role: 'assistant', content: 'done', createdAt: 1 }, []);
  assert.deepEqual(told, ['Plugins ended false', 'Plugins got done']);
  work.end();
});
