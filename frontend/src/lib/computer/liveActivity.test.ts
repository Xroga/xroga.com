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
