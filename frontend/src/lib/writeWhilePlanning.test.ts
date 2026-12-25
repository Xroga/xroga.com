import assert from 'node:assert/strict';
import { test } from 'node:test';
import { goalContractSchema } from '../../../backend/src/ai/universal/goalContract';
import { worthAskingAgain, canWriteWhilePlanning, draftInsteadOfRefusal, plannedAsPlainAnswer, planningUnavailable, provisionalGoal, startEarlyAnswer, writtenAnswerPlan, type RunAnswer } from './writeWhilePlanning';

const turn = { prompt: 'Why do leaves change colour?', hasAttachments: false, hasProject: false, isBuildWork: false };

test('only a plain turn starts writing early', () => {
  assert.equal(canWriteWhilePlanning(turn), true);
  for (const change of [{ hasAttachments: true }, { hasProject: true }, { isBuildWork: true }, { prompt: '  ' }, { prompt: '/build a shop' },
    { prompt: 'Search the web for train times' }, { prompt: 'Summarise https://example.com' }, { prompt: 'Explain this with sources' }]) {
    assert.equal(canWriteWhilePlanning({ ...turn, ...change }), false, JSON.stringify(change));
  }
});

test('the early request is a valid read-only contract that grants nothing but writing', () => {
  const goal = goalContractSchema.parse(provisionalGoal(turn.prompt));
  assert.deepEqual(goal.requiredCapabilities, ['conversation.respond']);
  assert.deepEqual(goal.requiredAuthorities, ['model:execute']);
  assert.equal(goal.freshnessRequirement, 'NONE');
  assert.deepEqual(goal.deliverables, []);
});

test('the early answer is shown only when the plan is the same ordinary answer', () => {
  const plan = (goal: Record<string, unknown> = {}, top: Record<string, unknown> = {}) => ({
    dispatch: 'chat', blockers: [], goalContract: goalContractSchema.parse({ ...provisionalGoal(turn.prompt), ...goal }), ...top,
  }) as unknown as Parameters<typeof plannedAsPlainAnswer>[0];
  assert.equal(plannedAsPlainAnswer(plan()), true);
  assert.equal(plannedAsPlainAnswer(plan({ contextComplexity: 'low' })), true);
  for (const goal of [
    { semanticIntent: 'MODIFY' }, { semanticIntent: 'INVESTIGATE' }, { contextComplexity: 'high' }, { contextComplexity: 'unknown' },
    { requiredCapabilities: ['conversation.respond', 'research.public-web'] }, { requiredCapabilities: ['software.implement'] },
    { freshnessRequirement: 'CURRENT_REQUIRED' }, { freshnessRequirement: 'PREFERRED' }, { publicWebQuery: 'train times' },
    { presentation: [{ kind: 'calculator', heading: 'Tip', instruction: 'Split the bill.', covers: ['tip'] }] },
    { answerObligations: [{ id: 'flow', description: 'Draw the flow.', origin: 'requested', formats: ['graph'] }] },
  ]) assert.equal(plannedAsPlainAnswer(plan(goal)), false, JSON.stringify(goal));
  for (const top of [{ dispatch: 'build' }, { dispatch: 'blocked' }, { blockers: ['AUTH_REQUIRED'] }, { directResponse: 'Hello' }]) {
    assert.equal(plannedAsPlainAnswer(plan({}, top)), false, JSON.stringify(top));
  }
});

test('nothing is shown before the plan agrees, then the written text and the rest appear', async () => {
  let write!: (text: string) => void;
  let finish!: () => void;
  const run: RunAnswer = (_body, options) => new Promise(resolve => {
    write = text => options.onPartial?.(text);
    finish = () => resolve({ response: 'Leaves lose chlorophyll.' } as never);
    options.onProgress?.({ step: 1 });
  });
  const early = startEarlyAnswer({}, new AbortController().signal, run);
  await Promise.resolve();
  write('Leaves');
  write('Leaves lose');
  const shown: string[] = [];
  const steps: unknown[] = [];
  const answer = early.adopt({ onPartial: text => shown.push(text), onProgress: frame => steps.push(frame) });
  assert.deepEqual(shown, ['Leaves lose']);
  assert.deepEqual(steps, [{ step: 1 }]);
  write('Leaves lose chlorophyll');
  finish();
  assert.equal((await answer).response, 'Leaves lose chlorophyll.');
  assert.deepEqual(shown, ['Leaves lose', 'Leaves lose chlorophyll']);
});

test('with a preview the first words are painted before the plan arrives, then the adopted answer continues', async () => {
  let write!: (text: string) => void;
  let finish!: () => void;
  const run: RunAnswer = (_body, options) => new Promise(resolve => {
    write = text => options.onPartial?.(text);
    finish = () => resolve({ response: 'Leaves lose chlorophyll.' } as never);
  });
  const painted: string[] = [];
  let retracted = 0;
  const early = startEarlyAnswer({}, new AbortController().signal, run, { show: text => painted.push(text), retract: () => { retracted++; } });
  await Promise.resolve();
  write('Leaves');
  assert.deepEqual(painted, ['Leaves'], 'no plan needed for the first visible words');
  const shown: string[] = [];
  const answer = early.adopt({ onPartial: text => shown.push(text) });
  write('Leaves lose chlorophyll');
  finish();
  await answer;
  early.discard();
  assert.deepEqual(painted, ['Leaves'], 'after adoption the live handlers paint');
  assert.deepEqual(shown, ['Leaves', 'Leaves lose chlorophyll']);
  assert.equal(retracted, 0, 'an adopted answer is never taken away');
});

test('a shown draft is taken away once when the plan makes the turn a build; an unshown one needs nothing', async () => {
  let write!: (text: string) => void;
  const run: RunAnswer = (_body, options) => new Promise((_resolve, reject) => {
    write = text => options.onPartial?.(text);
    options.signal?.addEventListener('abort', () => reject(new Error('aborted')));
  });
  let retracted = 0;
  const early = startEarlyAnswer({}, new AbortController().signal, run, { show: () => undefined, retract: () => { retracted++; } });
  await Promise.resolve();
  write('Here is the code for your app');
  early.discard();
  early.discard();
  write('late text after the drop');
  await early.settled;
  assert.equal(retracted, 1);
  let quiet = 0;
  const unseen = startEarlyAnswer({}, new AbortController().signal, run, { show: () => undefined, retract: () => { quiet++; } });
  await Promise.resolve();
  unseen.discard();
  await unseen.settled;
  assert.equal(quiet, 0);
});

test('a dropped or stopped early answer is cancelled and its failure is contained', async () => {
  for (const cancel of ['discard', 'user'] as const) {
    const user = new AbortController();
    let aborted = false;
    const early = startEarlyAnswer({}, user.signal, (_body, options) => new Promise((_resolve, reject) => {
      options.signal?.addEventListener('abort', () => { aborted = true; reject(new Error('aborted')); });
    }));
    await Promise.resolve();
    if (cancel === 'discard') early.discard();
    else user.abort();
    await early.settled;
    assert.equal(aborted, true, cancel);
  }
  const failed = startEarlyAnswer({}, new AbortController().signal, async () => { throw new Error('provider unavailable'); });
  await failed.settled;
  await assert.rejects(failed.adopt({}), /provider unavailable/);
});

test('a planner that is slow or down leads to a written answer, while refusals about the account stay refusals', () => {
  for (const status of [500, 502, 503, 504]) assert.equal(planningUnavailable({ status }), true, String(status));
  for (const error of [{ status: 401 }, { status: 402 }, { status: 403 }, { status: 429 }, { status: 400 }, new Error('offline'), null]) {
    assert.equal(planningUnavailable(error), false);
  }
  const plan = writtenAnswerPlan(turn.prompt);
  assert.equal(plannedAsPlainAnswer(plan), true);
  assert.deepEqual(goalContractSchema.parse(plan.goalContract).requiredCapabilities, ['conversation.respond']);
});

test('an action that cannot run still gives the written help and says nothing happened', () => {
  const shown = draftInsteadOfRefusal('Subject: Running late\n\nHi, I will be late today.', ["Missing the recipient's address."]);
  assert.match(shown, /^Subject: Running late/);
  assert.match(shown, /\*\*Note:\*\* Nothing was sent or changed\. To do this for you, Xroga still needs: Missing the recipient's address\.$/);
  assert.match(draftInsteadOfRefusal('Draft.', []), /Nothing was sent or changed\. Xroga cannot carry out this action yet\./);
});

test('a failed reply is asked again only when nothing can happen twice', () => {
  const plan = (requiredCapabilities: string[]) => ({ goalContract: { ...provisionalGoal(turn.prompt), requiredCapabilities } }) as never;
  for (const error of [{ status: 502 }, { status: 503 }, new TypeError('Failed to fetch')]) {
    assert.equal(worthAskingAgain(plan(['conversation.respond']), error), true);
    assert.equal(worthAskingAgain(plan(['conversation.respond', 'research.public-web']), error), true);
    assert.equal(worthAskingAgain(plan(['attachment.analyze', 'conversation.respond']), error), true);
    assert.equal(worthAskingAgain(plan(['conversation.respond', 'business.action']), error), false);
    assert.equal(worthAskingAgain(plan([]), error), false);
  }
  for (const error of [{ status: 402 }, { status: 401 }, new Error('stopped')]) assert.equal(worthAskingAgain(plan(['conversation.respond']), error), false);
});

test('a plan asking only for text, a table or steps keeps the answer already being written', () => {
  const plan = (goal: Record<string, unknown>) => ({ dispatch: 'chat', blockers: [],
    goalContract: goalContractSchema.parse({ ...provisionalGoal(turn.prompt), ...goal }) }) as unknown as Parameters<typeof plannedAsPlainAnswer>[0];
  assert.equal(plannedAsPlainAnswer(plan({ presentation: [{ kind: 'table', heading: 'Costs', instruction: 'Compare.', covers: ['costs'] }] })), true);
  assert.equal(plannedAsPlainAnswer(plan({ answerObligations: [{ id: 'steps', description: 'List the steps.', origin: 'requested', formats: ['steps', 'prose'] }] })), true);
});

test('a change to a build already in the chat is planned as something to build, with no model call', async () => {
  const { buildPlan } = await import('./writeWhilePlanning');
  const { onlyBuild, requiresSoftwareExecution } = await import('./semanticExecution');
  const plan = buildPlan('Make this button say Reserve a table');
  assert.equal(requiresSoftwareExecution(plan), true);
  assert.equal(onlyBuild(plan), true);
});

test('a reply that asks for tools is known as soon as it begins', async () => {
  let tell: ((text: string) => void) | undefined, end: (() => void) | undefined;
  const run: RunAnswer = (_body, handlers) => new Promise(resolve => { tell = text => handlers.onPartial?.(text); end = () => resolve({ response: 'An ordinary answer.' } as never); });
  const early = startEarlyAnswer({}, new AbortController().signal, run);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(early.begins('[[make-files]]'), false);
  tell!('[[make-files]]');
  assert.equal(early.begins('[[make-files]]'), true);
  end!(); await early.settled;
  assert.equal(early.begins('[[make-files]]'), false);
});
