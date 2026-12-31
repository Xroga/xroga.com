import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  classifyError, classifyFailure, classifyRefinement, completeTask, createReasoningState, describeEffort, effortAfterFailures,
  effortForRequest, recordFailedAttempt, recordRefinement, resolveStartEffort, settleEffort, NEXT_TASK_DEFAULT, type TaskReasoningState,
} from './reasoningPolicy.js';
import { providerReasoningControls, assertProviderControls, taskReasoningMode } from './openaiCompat.js';
import { builderStepLimits, builderStepSchema, readBuilderStep } from './browserBuilderStep.js';
import { computerStepEffort, type ComputerStep } from './computerStep.js';
import { buildEffort } from './buildEffort.js';

const MODEL = 'deepseek_v4_1_flash_1214' as const;
const fail = (state: TaskReasoningState, id: string, kind?: Parameters<typeof recordFailedAttempt>[1]['kind']) => recordFailedAttempt(state, { id, kind }).state;

// ── V14 §8 items 1-4: ordinary tasks send none, and none is never overridden by thinking.enabled ────────────────────────

test('V14-1/2/3: an ordinary Normal Chat, Builder and Computer Agent task starts at none', () => {
  for (const prompt of ['Explain what an API is.', "Change this button's label and fix its spacing.", 'Open the downloads folder and list the PDFs']) {
    assert.deepEqual(resolveStartEffort(prompt), { effort: 'none', reason: 'default' });
    assert.equal(buildEffort({ prompt }), 'none');
  }
  const build = builderStepSchema.parse({ step: 'write', attempt: '11111111-1111-4111-8111-111111111111', request: 'Make a chess game for two players', plan: ['Make the game'] });
  // Owner decision 2026-12-29: a new build thinks before it writes; a change to what exists does not.
  assert.equal(builderStepLimits(build).reasoningMode, 'high');
  // Owner 2026-12-31: a website took over nine minutes before its first file; it is written at once.
  assert.equal(builderStepLimits(builderStepSchema.parse({ step: 'write', attempt: '11111111-1111-4111-8111-111111111111', request: 'Make a landing page for a bakery', plan: ['Make the page'] })).reasoningMode, 'none');
  const change = builderStepSchema.parse({ step: 'write', attempt: '11111111-1111-4111-8111-111111111111', request: 'Change the headline', plan: ['Change it'], files: { 'index.html': '<h1>a</h1>' } });
  assert.equal(builderStepLimits(change).reasoningMode, 'none');
  const computer = { attempt: '11111111-1111-4111-8111-111111111111', request: 'List the PDFs in Downloads', computer: '{}', earlier: [], turns: [] } as ComputerStep;
  assert.equal(computerStepEffort(computer), 'none');
});

test('V14-4: the serialized request for none is thinking disabled; it never carries thinking.enabled or reasoning_effort', () => {
  // A call that names no mode is an ordinary task and is sent as none, not as the provider default (which is high).
  assert.equal(taskReasoningMode(undefined), 'none');
  assert.equal(taskReasoningMode('default'), 'default');
  const wire = JSON.parse(JSON.stringify({ model: 'deepseek-v4.1-flash-1214', messages: [], ...providerReasoningControls('zurelay', taskReasoningMode(undefined), MODEL) }));
  assert.deepEqual(wire.thinking, { type: 'disabled' });
  assert.equal('reasoning_effort' in wire, false);
  assert.notEqual(wire.thinking?.type, 'enabled');
  assert.doesNotThrow(() => assertProviderControls(JSON.stringify(wire), MODEL, 'zurelay', 'none'));
  // A body that enables thinking beside none is refused before any bytes leave.
  assert.throws(() => assertProviderControls(JSON.stringify({ ...wire, thinking: { type: 'enabled' } }), MODEL, 'zurelay', 'none'), { code: 'MODEL_DISPATCH_BINDING_DENIED' });
});

test('escalated requests carry exactly reasoning_effort high / max and no disabled-thinking control', () => {
  for (const level of ['high', 'max'] as const) {
    const wire = JSON.parse(JSON.stringify({ ...providerReasoningControls('zurelay', level, MODEL) }));
    assert.deepEqual(wire, { reasoning_effort: level });
    assert.doesNotThrow(() => assertProviderControls(JSON.stringify(wire), MODEL, 'zurelay', level));
  }
});

// ── V14 §8 items 5-8: the two-failure ladder ───────────────────────────────────────────────────────────────────────────

test('V14-5/6: one genuine failure escalates the same run to high', () => {
  const state = createReasoningState({ runId: 'r1', prompt: 'Fix this bug' });
  assert.equal(state.currentEffort, 'none');
  const first = recordFailedAttempt(state, { id: 'a1' });
  assert.equal(first.state.currentEffort, 'high');
  assert.equal(first.state.runId, 'r1');
  assert.equal(first.transition?.trigger, 'non_failure_threshold');
  assert.deepEqual([first.transition?.from, first.transition?.to], ['none', 'high']);
  assert.deepEqual(first.transition?.failureIds, ['a1']);
});

test('V14-7/8: one failure at high escalates to max; max stays max', () => {
  let state = createReasoningState({ runId: 'r2', prompt: 'x' });
  state = fail(state, 'a1');
  const next = recordFailedAttempt(state, { id: 'a2' });
  assert.equal(next.state.currentEffort, 'max');
  assert.equal(next.transition?.trigger, 'high_failure_threshold');
  const later = fail(fail(next.state, 'a3'), 'a4');
  assert.equal(later.currentEffort, 'max');
});

test('the same failure id replayed after a reconnect or resume is not counted twice', () => {
  let state = createReasoningState({ runId: 'r3', prompt: 'x' });
  state = fail(state, 'a1'); state = fail(state, 'a1'); state = fail(state, 'a1');
  assert.equal(state.nonFailureCount, 1);
  assert.equal(state.currentEffort, 'high');
});

// ── V14 §8 items 9-11: early escalation ────────────────────────────────────────────────────────────────────────────────

test('V14-9 (changed 2026-12-19): advanced wording starts at none; effort rises only after failures', () => {
  for (const prompt of [
    'Build a highly advanced, premium UI/UX with complex animations and interactions.',
    'Create a sophisticated animated 3D scene.',
    'Implement a complex multi-service application with many dependencies.',
    'Debug this difficult, intermittent, multi-module production issue.',
    'Perform a deep root-cause analysis of this distributed-system failure.',
    'Build a premium highly advanced dashboard with sophisticated transitions, data visualizations and responsive interactions.',
  ]) {
    const start = resolveStartEffort(prompt);
    assert.deepEqual(start, { effort: 'none', reason: 'default' }, prompt);
  }
});

test('V14-10 (changed 2026-12-19): exceptional complexity wording still starts at none', () => {
  const start = resolveStartEffort('Build an exceptionally complex interactive 3D scene with multiple interdependent systems, sophisticated animation and a distributed multi-service backend.');
  assert.deepEqual(start, { effort: 'none', reason: 'default' }, 'wording about complexity never raises the starting level');
});

test('V14-11: refinement counts only when the feedback agrees with a recorded check of the artifact, never on a keyword alone', () => {
  assert.equal(classifyRefinement('This still does not work.', {}), 'ordinary');
  assert.equal(classifyRefinement('This still does not work.', { artifactMissesCriteria: false }), 'ordinary');
  assert.equal(classifyRefinement('This still does not work.', { artifactMissesCriteria: true }), 'failed_attempt');
  assert.equal(classifyRefinement('Change the title colour to blue.', { artifactMissesCriteria: true }), 'ordinary');
  assert.equal(classifyRefinement('Make it more advanced.', {}), 'ordinary');
  assert.equal(classifyRefinement('Make it more advanced.', { scopeClearlyLarger: true }), 'substantial_upgrade');
  const state = createReasoningState({ runId: 'r4', prompt: 'a landing page' });
  const up = recordRefinement(state, 'substantial_upgrade');
  assert.equal(up.state.currentEffort, 'high');
  assert.equal(up.transition?.trigger, 'repeated_refinement');
  assert.equal(recordRefinement(state, 'ordinary').state.currentEffort, 'none');
});

// ── V14 §8 items 12-13: infrastructure is not a reasoning failure ──────────────────────────────────────────────────────

test('V14-12/13: provider, network, permission, credential and missing-tool failures never escalate', () => {
  let state = createReasoningState({ runId: 'r5', prompt: 'x' });
  for (const [i, kind] of (['network', 'provider', 'permission', 'credential', 'tool_unavailable', 'user_input', 'running'] as const).entries()) state = fail(state, `i${i}`, kind);
  assert.equal(state.currentEffort, 'none');
  assert.equal(state.nonFailureCount, 0);
  assert.equal(classifyFailure('Error: connect ETIMEDOUT 10.0.0.1:443'), 'network');
  assert.equal(classifyFailure('Failed: EACCES: permission denied, open C:\\x'), 'permission');
  assert.equal(classifyFailure('HTTP 401 invalid API key'), 'credential');
  assert.equal(classifyFailure('Zurelay returned 503 service unavailable'), 'provider');
  assert.equal(classifyFailure("'git' is not recognized as an internal or external command"), 'tool_unavailable');
  assert.equal(classifyFailure('AssertionError: expected 3 to equal 4'), 'reasoning');
  assert.equal(classifyError({ status: 429 }), 'provider');
  assert.equal(classifyError({ status: 403 }), 'permission');
  assert.equal(classifyError(new Error('expected the heading to be visible')), 'reasoning');
});

// ── V14 §8 items 14-16: isolation, resume, reset ───────────────────────────────────────────────────────────────────────

test('V14-14: parallel runs keep independent counters', () => {
  const a = createReasoningState({ runId: 'A', conversationId: 'c1', prompt: 'x' });
  const b = createReasoningState({ runId: 'B', conversationId: 'c2', prompt: 'x' });
  const a2 = fail(a, 'f1');
  assert.equal(a2.currentEffort, 'high');
  assert.equal(b.currentEffort, 'none');
  assert.equal(b.nonFailureCount, 0);
  assert.equal(a.nonFailureCount, 0, 'recording is pure: the earlier state object is untouched');
});

test('V14-15: an unfinished task resumed from the same history lands on the same effort and counters', () => {
  const history = [{ id: 'a1' }];
  assert.equal(effortAfterFailures('none', history), 'high');
  assert.equal(effortAfterFailures('none', history), 'high');
  const serialised = JSON.parse(JSON.stringify(fail(createReasoningState({ runId: 'r6', prompt: 'x' }), 'a1'))) as TaskReasoningState;
  assert.equal(serialised.currentEffort, 'high');
  assert.equal(fail(serialised, 'a2').currentEffort, 'max');
});

test('V14-16: a completed max task does not carry into the next independent task', () => {
  let state = createReasoningState({ runId: 'r7', prompt: 'hard bug' });
  for (const id of ['a1', 'a2', 'a3', 'a4']) state = fail(state, id);
  assert.equal(state.currentEffort, 'max');
  const done = completeTask(state);
  assert.equal(done.status, 'completed');
  assert.equal(fail(done, 'late').currentEffort, 'max', 'a closed task ignores later events');
  assert.equal(NEXT_TASK_DEFAULT, 'none');
  const next = createReasoningState({ runId: 'r8', prompt: 'Explain what an API is.' });
  assert.equal(next.currentEffort, 'none');
  assert.equal(next.maxFailureCount + next.highFailureCount + next.nonFailureCount, 0);
  assert.equal(buildEffort({ prompt: 'Explain what an API is.' }), 'none');
});

test('V14-17: choosing the effort makes no model call (the policy is synchronous and pure)', () => {
  const result = resolveStartEffort('Build a premium animated dashboard with sophisticated transitions');
  assert.equal(typeof (result as unknown as { then?: unknown }).then, 'undefined');
  assert.equal(effortForRequest('anything', 0), 'none');
});

// ── Computer Agent: its own turn list is the history ───────────────────────────────────────────────────────────────────

const turn = (result: string) => ({ tool: 'run' as const, args: {}, result });
const base = { attempt: '11111111-1111-4111-8111-111111111111', request: 'Fix the printer driver', computer: '{}', earlier: [] as string[] };

test('Computer Agent: one genuine failed action raises to high, a failure the next action fixed does not count', () => {
  assert.equal(computerStepEffort({ ...base, turns: [turn('{"exit":0}'), turn('Failed: no')] }), 'high');
  assert.equal(computerStepEffort({ ...base, turns: [turn('Failed: x'), turn('{"exit":0}'), turn('Failed: y'), turn('{"exit":0}')] }), 'none');
});

test('Computer Agent: permission / network / missing-tool results are not reasoning failures', () => {
  assert.equal(computerStepEffort({ ...base, turns: [turn('Failed: EACCES permission denied'), turn('Failed: connect ETIMEDOUT'), turn('Failed: git is not recognized as an internal or external command')] }), 'none');
});

test('Computer Agent: one more failure at high raises to max', () => {
  const failures = Array.from({ length: 2 }, () => turn('Failed: the key was not pressed'));
  assert.equal(computerStepEffort({ ...base, turns: failures }), 'max');
  assert.equal(computerStepEffort({ ...base, turns: failures.slice(0, 1) }), 'high');
});

// ── V15 §10 ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const SUBSTANTIAL = 'Build me a complete invoicing application with customers, line items, PDF export and email reminders, and make sure everything works.';

test('V15-1/2/3: ordinary starts at none; explicit full High effort starts at high; explicit maximum effort starts at max', () => {
  assert.equal(resolveStartEffort(SUBSTANTIAL).effort, 'none');
  for (const prompt of ['Use full High effort on this: ' + SUBSTANTIAL, 'Give this task high effort please.']) assert.deepEqual(resolveStartEffort(prompt), { effort: 'high', reason: 'explicit_effort' });
  for (const prompt of ['Use maximum effort. ' + SUBSTANTIAL, 'Full Max effort on this.', 'Use your maximum reasoning for this.', 'Please use max effort']) assert.deepEqual(resolveStartEffort(prompt), { effort: 'max', reason: 'explicit_effort' }, prompt);
  assert.equal(resolveStartEffort('Set max retries to 5 and use max-width on the card').effort, 'none');
});

test('2026-12-23: only a plain request for effort sets the starting level, never the subject or wording of the task', () => {
  assert.equal(resolveStartEffort('Use maximum effort on this.').effort, 'max');
  assert.equal(resolveStartEffort('Use high effort here.').effort, 'high');
  for (const prompt of [
    'Use your full potential and all capabilities. ' + SUBSTANTIAL,
    'Build a multi-tenant analytics dashboard with authenticated roles, real-time updates, several data sources, complex filters, persistent state, export functionality and integration with our existing backend.',
    'Build a highly advanced, premium UI/UX with sophisticated animations and cinematic transitions for a landing page about coffee.',
  ]) assert.deepEqual(resolveStartEffort(prompt), { effort: 'none', reason: 'default' }, prompt);
});

test('V15-5: "use all tools but keep it fast" and quick/simple requests stay at none', () => {
  assert.equal(resolveStartEffort('Use all your capabilities and tools on this, but keep it fast: ' + SUBSTANTIAL).effort, 'none');
  assert.equal(resolveStartEffort('Just a quick answer: what does CORS stand for?').effort, 'none');
  assert.equal(resolveStartEffort('Give me a simple answer on how a premium animated 3D scene differs from 2D').effort, 'none');
});

test('V15-8/9/10: explicit effort survives rounds, resume and parallel build shares because it is read from the request every step', () => {
  const request = 'Use full High effort. ' + SUBSTANTIAL;
  const write = builderStepSchema.parse({ step: 'write', attempt: '11111111-1111-4111-8111-111111111111', request, plan: ['a'] });
  const share = builderStepSchema.parse({ step: 'write', attempt: '11111112-1111-4111-8111-111111111111', request, plan: ['a'], part: { files: ['a.js'], others: ['b.js'], agreement: 'x', first: false } });
  const repair = builderStepSchema.parse({ step: 'repair', attempt: '11111113-1111-4111-8111-111111111111', request, files: { 'a.js': 'x' }, failures: ['boom'], effort: 'none' });
  for (const step of [write, share, repair]) assert.equal(builderStepLimits(step).reasoningMode, 'high');
  // A client that has already climbed to max is never lowered, and a client that says none is never trusted below the wording.
  assert.equal(builderStepLimits(builderStepSchema.parse({ step: 'repair', attempt: '11111114-1111-4111-8111-111111111111', request, files: { 'a.js': 'x' }, failures: ['boom'], effort: 'max' })).reasoningMode, 'max');
  assert.equal(settleEffort(request, 0, undefined), 'high');
  // An explicit High task is escalated by its own failures, never forced down.
  assert.equal(effortForRequest(request, 2), 'max');
  assert.equal(effortForRequest(request, 1), 'max');
  // A plan decides everything after it, so it is never made below high; with explicit wording it follows that.
  assert.equal(builderStepLimits(builderStepSchema.parse({ step: 'plan', attempt: '11111111-1111-4111-8111-111111111111', request })).reasoningMode, 'high');
});

test('V15-17: completion resets only the next independent task: a new prompt without wording starts at none', () => {
  const first = createReasoningState({ runId: 'x1', prompt: 'Use maximum effort. ' + SUBSTANTIAL });
  assert.equal(first.currentEffort, 'max');
  assert.equal(describeEffort(first), 'Max — as you asked');
  const second = createReasoningState({ runId: 'x2', prompt: SUBSTANTIAL });
  assert.equal(second.currentEffort, 'none');
  assert.equal(describeEffort(second), undefined);
});

test('Auto: the plan’s own judgement decides how hard the writer thinks, in any language and without the person naming a level', () => {
  const attempt = '11111115-1111-4111-8111-111111111111';
  const written = (request: string, effort?: string) => builderStepLimits(builderStepSchema.parse({ step: 'write', attempt, request, plan: ['a'], ...(effort ? { effort } : {}) })).reasoningMode;
  assert.equal(written('میری بیکری کے لیے ایک سادہ صفحہ بنا دو', 'none'), 'none');
  assert.equal(written('एक ओपन वर्ल्ड गेम बनाओ', 'max'), 'max');
  assert.equal(written('A booking system with roles and payments', 'high'), 'high');
  assert.equal(written('A booking system'), 'high', 'without a judgement something new is thought about');
  assert.equal(written('Use maximum effort. A simple page', 'none'), 'max', 'what the person asked for is never lowered');
  for (const depth of ['none', 'max']) assert.equal((readBuilderStep('plan', JSON.stringify({ steps: ['a'], depth })) as { depth?: string }).depth, depth);
});

test('Auto: a provider, network or permission problem never raises the effort', () => {
  for (const kind of ['provider', 'network', 'permission', 'credential', 'running'] as const) assert.equal(effortAfterFailures('none', [{ id: 'a', kind }, { id: 'b', kind }]), 'none', kind);
  assert.equal(effortAfterFailures('none', [{ id: 'a', kind: 'reasoning' }]), 'high');
});
