import { requiresSoftwareExecution } from './semanticExecution';
import { writtenBuildPlan, writtenSchedulePlan, writtenSearchPlan } from './writeWhilePlanning';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { goalContractSchema } from '../../../backend/src/ai/universal/goalContract';
import { worthAskingAgain, canWriteWhilePlanning, draftInsteadOfRefusal, plannedAsPlainAnswer, planningUnavailable, provisionalGoal, startEarlyAnswer, wordsAreTheAnswer, writtenAnswerPlan, type RunAnswer } from './writeWhilePlanning';

const turn = { prompt: 'Why do leaves change colour?', hasAttachments: false, hasProject: false, isBuildWork: false };

test('only a plain turn starts writing early', () => {
  assert.equal(canWriteWhilePlanning(turn), true);
  for (const change of [{ hasAttachments: true }, { hasProject: true }, { isBuildWork: true }, { prompt: '  ' }, { prompt: '/build a shop' },
    { prompt: '@Web search train times' }]) {
    assert.equal(canWriteWhilePlanning({ ...turn, ...change }), false, JSON.stringify(change));
  }
  // No other word holds the quick answer back: the model says itself when it needs the web.
  for (const prompt of ['Search the web for train times', 'Summarise https://example.com', 'Is my shop online?']) assert.equal(canWriteWhilePlanning({ ...turn, prompt }), true, prompt);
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

test('the early answer says whether its words are the whole answer', async () => {
  const run = (reply: string) => startEarlyAnswer({}, new AbortController().signal, async (body, handlers) => {
    assert.equal(body.mayHandOn, true);
    handlers.onPartial?.(reply.slice(0, 1));
    handlers.onPartial?.(reply);
    return { response: reply } as never;
  }).words;
  assert.equal(await run('A process has its own memory.'), true);
  assert.equal(await run('[[more]]'), false);
  assert.equal(await run('[1] is the first item.'), true);
  assert.equal(wordsAreTheAnswer('[['), undefined);
  assert.equal(await startEarlyAnswer({}, new AbortController().signal, async () => { throw new Error('down'); }).words, false);
});

test('the marker never reaches the screen, however early the answer is adopted', async () => {
  const shown: string[] = [];
  const early = startEarlyAnswer({}, new AbortController().signal, async (_body, handlers) => {
    await Promise.resolve();
    for (const text of ['[[', '[[mor', '[[more]]']) handlers.onPartial?.(text);
    return { response: '[[more]]' } as never;
  });
  await early.adopt({ onPartial: text => { shown.push(text); } });
  assert.deepEqual(shown, []);
  assert.equal(await early.words, false);
});

test('a reply that says the job is a build starts it without a plan, and is never shown as words', async () => {
  const early = startEarlyAnswer({}, new AbortController().signal, async (_body, options) => {
    options.onPartial?.('[[more:', false);
    options.onPartial?.('[[more:build game-design, testing]]', true);
    return { response: '[[more:build game-design, testing]]' } as never;
  });
  assert.equal(await early.words, false);
  assert.deepEqual(await early.build, ['game-design', 'testing']);
  assert.equal(requiresSoftwareExecution(writtenBuildPlan('a snake game')), true);
});

test('the build marker can say which earlier build a request is about, next to the skills it names', async () => {
  const read = async (marker: string) => {
    const early = startEarlyAnswer({}, new AbortController().signal, async (_body, options) => { options.onPartial?.(marker, true); return { response: marker } as never; });
    return { skills: await early.build, target: early.buildTarget() };
  };
  assert.deepEqual(await read('[[more:build earlier 2, testing]]'), { skills: ['testing'], target: { target: 'earlier', ref: 2 } });
  assert.deepEqual(await read('[[more:build new]]'), { skills: [], target: { target: 'new' } });
  assert.deepEqual(await read('[[more:build earlier]]'), { skills: [], target: { target: 'earlier' } });
  assert.deepEqual(await read('[[more:build game-design]]'), { skills: ['game-design'], target: undefined });
  const plan = writtenBuildPlan('go back to the site', { target: 'earlier', ref: 1 });
  assert.equal((plan.goalContract as { buildTarget?: string }).buildTarget, 'earlier');
  assert.equal((plan.goalContract as { buildRef?: number }).buildRef, 1);
  assert.equal((writtenBuildPlan('x', { target: 'new', ref: 3 }).goalContract as { buildRef?: number }).buildRef, undefined);
});

test('a blocked plan says what to do when the only thing missing is a connected computer', async () => {
  const { blockedReply } = await import('./writeWhilePlanning');
  assert.match(blockedReply(['COMPUTER_NOT_CONNECTED']), /Connect computer/);
  assert.match(blockedReply(['AUTH_REQUIRED', 'x']), /AUTH_REQUIRED · x/);
  assert.doesNotMatch(blockedReply([]), /capabilit|authorized/);
});

test('the model can start a web search or a scheduled task itself, with no plan to wait for', async () => {
  const read = async (reply: string) => {
    const early = startEarlyAnswer({}, new AbortController().signal, async (_body, options) => { options.onPartial?.(reply.slice(0, 9), false); options.onPartial?.(reply, true); return { response: reply } as never; });
    return { words: await early.words, build: await early.build, direct: await early.direct };
  };
  const found = await read('[[more:search gold price Pakistan December 2026 | 24k gold rate Karachi today]]');
  assert.deepEqual(found, { words: false, build: false, direct: { search: ['gold price Pakistan December 2026', '24k gold rate Karachi today'] } });
  assert.deepEqual((await read(`[[more:search ${'long words '.repeat(40)}]]`)).direct, { search: ['long words '.repeat(11) + 'long'] });
  assert.equal((await read('[[more:schedule]]')).direct, 'schedule');
  assert.deepEqual(await read('[[more]]'), { words: false, build: false, direct: false });
  const plan = writtenSearchPlan('gold price', ['a', 'b']).goalContract as unknown as Record<string, unknown>;
  assert.deepEqual([plan.publicWebQuery, plan.publicWebQueries, plan.freshnessRequirement], ['a', ['b'], 'PREFERRED']);
  assert.equal(writtenSchedulePlan('remind me').goalContract.scheduledTask, true);
});
