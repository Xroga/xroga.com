import { leadIsFree, needsTeam, requiresSoftwareExecution, searchesThenActs } from './semanticExecution';
import { openProjectNote, pressedWebSearch, worthDecidingAgain, workerIn, writtenBuildPlan, writtenPlanFor, writtenSearchPlan, type Worker } from './writeWhilePlanning';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { goalContractSchema } from '../../../backend/src/ai/universal/goalContract';
import { saysScheduled, worthAskingAgain, canWriteWhilePlanning, draftInsteadOfRefusal, plannedAsPlainAnswer, planningUnavailable, provisionalGoal, startEarlyAnswer, wordsAreTheAnswer, writtenAnswerPlan, type RunAnswer } from './writeWhilePlanning';

const turn = { prompt: 'Why do leaves change colour?', isBuildWork: false };

test('only a plain turn starts writing early', () => {
  assert.equal(canWriteWhilePlanning(turn), true);
  for (const change of [{ isBuildWork: true }, { prompt: '  ' }, { prompt: '/build a shop' }]) {
    assert.equal(canWriteWhilePlanning({ ...turn, ...change }), false, JSON.stringify(change));
  }
  // No word holds the first call back: the model says itself when it needs the web. A pressed button is remembered.
  assert.equal(canWriteWhilePlanning({ ...turn, prompt: '@Web search train times' }), true);
  for (let i = 0; i < 2; i += 1) assert.equal(pressedWebSearch('@Web search train times'), true);
  assert.equal((writtenSearchPlan('@Web search train times').goalContract as { publicWebQuery?: string }).publicWebQuery, 'train times');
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
  assert.equal(await run('\u200b[[more:apps]]'), false);
  assert.deepEqual(workerIn('\u200b[[more:apps]]'), { kind: 'apps', search: [] });
  assert.equal(wordsAreTheAnswer('\u200b'), undefined);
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
  assert.deepEqual(await early.worker, { kind: 'build', skills: ['game-design', 'testing'] });
  assert.equal(requiresSoftwareExecution(writtenBuildPlan('a snake game')), true);
});

test('the build marker can say which earlier build a request is about, next to the skills it names', async () => {
  const read = async (marker: string) => {
    const early = startEarlyAnswer({}, new AbortController().signal, async (_body, options) => { options.onPartial?.(marker, true); return { response: marker } as never; });
    const worker = await early.worker as Extract<Worker, { kind: 'build' }>;
    return { skills: worker.skills, target: worker.target };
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

test('the first call names who does the job, and that worker starts with no plan to wait for', async () => {
  const early = startEarlyAnswer({}, new AbortController().signal, async (_body, options) => { options.onPartial?.('[[more:sea', false); return { response: '[[more:search, gold price Dubai]]' } as never; });
  assert.deepEqual([await early.words, await early.worker], [false, { kind: 'search', search: ['gold price Dubai'] }]);
  const cases: Array<[string, Worker | false | undefined]> = [
    ['[[more:search gold price Pakistan December 2026 | 24k gold rate Karachi today]]', { kind: 'search', search: ['gold price Pakistan December 2026', '24k gold rate Karachi today'] }],
    [`[[more:search, ${'long words '.repeat(40)}]]`, { kind: 'search', search: ['long words '.repeat(11) + 'long'] }],
    ['[[more:best phones under 50000 | camera phones]]', { kind: 'search', search: ['best phones under 50000', 'camera phones'] }],
    ['[[more:report, market size | rules]]', { kind: 'report', search: ['market size', 'rules'] }],
    ['[[more:computer]]', { kind: 'computer' }], ['[[more:browser]]', { kind: 'browser' }], ['[[more:schedule]]', { kind: 'schedule' }],
    ['[[more:app read]]', { kind: 'app', act: false }], ['[[more:app do]]', { kind: 'app', act: true }],
    ['[[more:apps]]', { kind: 'apps', search: [] }], ['[[more:apps, gold price]]', { kind: 'apps', search: ['gold price'] }],
    ['[[more:build earlier 2, game]]', { kind: 'build', skills: ['game'], target: { target: 'earlier', ref: 2 } }],
    ['[[more]]', false], ['[[more:sear', undefined], ['Plain words.', undefined],
  ];
  for (const [reply, worker] of cases) assert.deepEqual(workerIn(reply), worker, reply);
});

test('every worker gets a valid contract, and the lead keeps only what is its own', () => {
  const plan = (marker: string, connected = true) => writtenPlanFor('do it', workerIn(marker) as Worker, { connected });
  for (const marker of ['[[more:search, a | b]]', '[[more:search]]', '[[more:report, a]]', '[[more:build new]]', '[[more:computer]]', '[[more:browser]]', '[[more:app read]]', '[[more:app do]]', '[[more:apps]]', '[[more:apps, a | b]]', '[[more:schedule]]']) {
    assert.doesNotThrow(() => goalContractSchema.parse(plan(marker).goalContract), marker);
  }
  const free = (marker: string) => leadIsFree(plan(marker));
  for (const marker of ['[[more:search, a]]', '[[more:build new]]', '[[more:schedule]]', '[[more:app do]]', '[[more:apps]]', '[[more:apps, a]]']) assert.equal(free(marker), true, marker);
  for (const marker of ['[[more:computer]]', '[[more:browser]]', '[[more:team]]']) assert.equal(free(marker), false, marker);
  assert.doesNotThrow(() => goalContractSchema.parse(plan('[[more:team]]').goalContract));
  assert.equal(needsTeam(plan('[[more:team]]')), true);
  // Work in their apps alone goes to the server, with or without a fact from the web.
  for (const marker of ['[[more:apps]]', '[[more:apps, a]]']) { assert.equal(needsTeam(plan(marker)), false); assert.equal(searchesThenActs(plan(marker)), false); }
  // A thing for a program on the person's computer is never built here instead.
  assert.equal(requiresSoftwareExecution(plan('[[more:computer]]')), false);
  assert.deepEqual(plan('[[more:computer]]', false).blockers, ['COMPUTER_NOT_CONNECTED']);
  assert.deepEqual(plan('[[more:browser]]', false).blockers, ['BROWSER_NOT_CONNECTED']);
  assert.equal(plan('[[more:schedule]]').goalContract.scheduledTask, true);
});

test('a message for the connected computer stays with the lead that is already doing it', async () => {
  const early = startEarlyAnswer({ message: 'look at my pictures' }, new AbortController().signal, async (_body, { onPartial }) => {
    onPartial?.('[[use'); onPartial?.('[[use-device]]');
    return { response: '[[use-device]]' } as Awaited<ReturnType<Parameters<typeof startEarlyAnswer>[2]>>;
  });
  assert.equal(await early.words, false);
  const worker = await early.worker;
  assert.deepEqual(worker, { kind: 'computer' });
  assert.equal(leadIsFree(writtenPlanFor('look at my pictures', worker as Worker, { connected: true })), false);
  assert.equal(wordsAreTheAnswer('[[use'), undefined);
});

test('a question about the open project reads that project, and nothing is read when none is open', () => {
  const worker = workerIn('[[more:repo]]') as Worker;
  assert.deepEqual(worker, { kind: 'repo' });
  const plan = writtenPlanFor('Where is the login checked?', worker, { connected: false, project: { repo: 'ali/shop', branch: 'main' } });
  const goal = goalContractSchema.parse(plan.goalContract);
  assert.deepEqual(goal.requiredCapabilities, ['repository.read', 'conversation.respond']);
  assert.deepEqual(goal.projectContext, { repo: 'ali/shop', branch: 'main', projectRoot: '/' });
  assert.equal(plan.dispatch, 'chat');
  assert.equal(plannedAsPlainAnswer(writtenPlanFor('Hi', worker, { connected: false })), true);
  assert.match(openProjectNote({ repo: 'ali/shop', branch: 'main' }), /ali\/shop/);
});

test('a first call that broke off is asked once more, a refusal is not', async () => {
  assert.equal(worthDecidingAgain(undefined), true);
  assert.equal(worthDecidingAgain(new TypeError('network')), true);
  assert.equal(worthDecidingAgain({ status: 503 }), true);
  assert.equal(worthDecidingAgain({ status: 402 }), false);
  const early = startEarlyAnswer({}, new AbortController().signal, () => Promise.reject(Object.assign(new Error('used up'), { status: 402 })));
  assert.equal(await early.worker, false);
  assert.equal(worthDecidingAgain(early.failure()), false);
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

test('the copied mark of an earlier build is never an answer: it means something is to be built', () => {
  const mark = '```xroga-build\n773f0a79-0000-4000-8000-000000000000\n```';
  assert.equal(wordsAreTheAnswer(mark), false);
  assert.equal(wordsAreTheAnswer('```xro'), undefined);
  assert.equal(wordsAreTheAnswer('```js\n1'), true);
  assert.deepEqual(workerIn(mark), { kind: 'build', skills: [] });
});

test('a finished answer is not held for a plan that is slow to arrive', async () => {
  const plan = (scheduledTask: boolean) => Promise.resolve({ goalContract: { scheduledTask } });
  assert.equal(await saysScheduled(plan(true)), true);
  assert.equal(await saysScheduled(plan(false)), false);
  assert.equal(await saysScheduled(undefined), false);
  assert.equal(await saysScheduled(Promise.reject(new Error('planner down'))), false);
  assert.equal(await saysScheduled(new Promise(() => {}), 20), false);
});
