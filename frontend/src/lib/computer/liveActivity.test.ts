import assert from 'node:assert/strict';
import test from 'node:test';
import { stepEvidence } from './narration';
import { adaptTerminalEvent } from '../terminal/terminalEventAdapter';
import { coalesceActivity } from '../terminal/activityPresentation';
import { buildProcessingStream, groupStream } from '../terminal/processingStream';
import { thoughtFrame } from '../terminal/clientSteps';

const rowsOf = (frames: Record<string, unknown>[]) => {
  let seq = 0;
  const events = frames.flatMap(frame => { const rows = adaptTerminalEvent('progress', frame, { fromSeq: seq }); seq += rows.length; return rows; });
  return coalesceActivity(events);
};

test('a command on the computer can be opened to its output, with secrets hidden', () => {
  const evidence = stepEvidence('run', { command: 'npm test' }, { exitCode: 1, output: 'boom\nAPI_TOKEN=abcdef1234567890' });
  const rows = rowsOf([
    { agent: 'session', status: 'reasoning_summary', activityId: 'computer-say-0', message: 'Running the tests now', swarmActivity: 'Running the tests now' },
    thoughtFrame('running', 'Running npm test', {}, 'computer-step-1'),
    { ...thoughtFrame('completed', 'Ran npm test', {}, 'computer-step-1'), evidence },
  ]);
  const stream = buildProcessingStream(rows, false);
  const step = stream.find(entry => entry.type === 'step' && entry.id.endsWith('computer-step-1'));
  assert.ok(step?.type === 'step' && step.evidence);
  assert.equal(step.evidence.command, 'npm test');
  assert.equal(step.evidence.exitCode, 1);
  assert.match(step.evidence.output!, /boom/);
  assert.doesNotMatch(step.evidence.output!, /abcdef1234567890/);
  assert.equal(stream[0]!.type, 'note');
  assert.ok(groupStream(stream).length >= 2);
});

test('a written file shows its lines only when the write happened', () => {
  const rows = rowsOf([{ ...thoughtFrame('completed', 'Wrote a.txt', {}, 'computer-step-1'), evidence: stepEvidence('write', { path: 'a.txt', text: 'one\ntwo\n' }, {}) }]);
  const step = buildProcessingStream(rows, false)[0]!;
  assert.ok(step.type === 'step');
  assert.deepEqual(step.evidence!.diff, [{ mark: '+', text: 'one' }, { mark: '+', text: 'two' }]);
  assert.equal(stepEvidence('write', { text: 'x' }, undefined, 'no permission')!.diff, undefined);
});

test('file changes gather under one line with accurate counts, and a failed command says so', () => {
  const step = (id: number, tool: string, args: Record<string, unknown>) => ({ ...thoughtFrame('completed', `Wrote ${args.path}`, {}, `computer-step-${id}`), evidence: stepEvidence(tool, args, {}) });
  const stream = buildProcessingStream(rowsOf([
    step(1, 'write', { path: 'a.txt', text: 'one\ntwo' }),
    step(2, 'edit', { path: 'b.txt', old: 'x\ny\nz', new: 'x\nq\nz' }),
    { ...thoughtFrame('completed', 'Ran npm test', {}, 'computer-step-3'), evidence: stepEvidence('run', { command: 'npm test' }, { exitCode: 1, output: 'no' }) },
  ]), false);
  const group = groupStream(stream)[0]!;
  assert.ok(group.type === 'group');
  assert.match(group.text, /^Edited 2 files, ran a command$/);
  assert.deepEqual([group.added, group.removed], [3, 1]);
  assert.equal(group.steps[2]!.detail, 'exit 1');
});

test('computer steps are named and iconed for what they did, whoever asks for them', () => {
  const step = (id: number, kind: string) => ({ ...thoughtFrame('completed', 'Looked at the screen ' + id, {}, `computer-step-${id}`), evidence: { step: kind } });
  const stream = buildProcessingStream(rowsOf([step(1, 'look'), step(2, 'drive'), step(3, 'drive')]), false);
  const group = groupStream(stream)[0]!;
  assert.ok(group.type === 'group');
  assert.equal(group.text, 'Looked at the screen, worked in windows');
  assert.deepEqual(group.families, ['read', 'automation']);
});

test('a group counts its commands and names the app it used', () => {
  const step = (id: number, kind: string, text: string) => ({ ...thoughtFrame('completed', text, {}, `computer-step-${id}`), evidence: { step: kind } });
  const group = groupStream(buildProcessingStream(rowsOf([step(1, 'command', 'Ran a'), step(2, 'command', 'Ran b'), step(3, 'app', 'Used Supabase'), step(4, 'app', 'Used Supabase')]), false))[0]!;
  assert.ok(group.type === 'group');
  assert.equal(group.text, 'Ran 2 commands, used Supabase 2 times');
});
