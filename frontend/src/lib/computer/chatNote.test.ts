import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stepEvidence } from './narration';
import { adaptTerminalEvent } from '../terminal/terminalEventAdapter';
import { coalesceActivity } from '../terminal/activityPresentation';
import { thoughtFrame } from '../terminal/clientSteps';
import { computerWorkNote, stoppedWork } from './chatNote';

/** The rows of a reply as the chat really keeps them. */
const rows = (...steps: object[]) => { let seq = 0; return coalesceActivity(steps.flatMap((evidence, at) => { const made = adaptTerminalEvent('progress', { ...thoughtFrame('completed', `Step ${at}`, {}, `computer-step-${at}`), evidence }, { fromSeq: seq }); seq += made.length; return made; })); };

test('work on the computer is told to whoever reads the next message, also when the reply was stopped', () => {
  const stopped = { role: 'assistant', content: '', executionActivity: rows(...['a', 'b'].map(text => stepEvidence('write', { path: 'C:\\g\\index.html', text }, {})!), stepEvidence('run', { command: 'node test.js' }, { exitCode: 0, output: 'ok' })!) };
  const note = computerWorkNote([{ role: 'user', content: 'Make a racing game' }, stopped, { role: 'user', content: 'Thanks' }, { role: 'assistant', content: 'You are welcome.' }]);
  assert.match(note!, /- "Make a racing game": C:\\g\\index\.html$/);
  assert.match(stoppedWork(stopped), /stopped before it was finished/);
});

test('ordinary replies and website steps leave no such note', () => {
  const web = { role: 'assistant', content: '', executionActivity: rows({ step: 'look' }) };
  assert.equal(computerWorkNote([{ role: 'user', content: 'Hi' }, { role: 'assistant', content: 'Hello' }, web]), undefined);
  assert.equal(stoppedWork(web), ''); assert.equal(stoppedWork({ role: 'assistant', content: 'Done.' }), '');
});
