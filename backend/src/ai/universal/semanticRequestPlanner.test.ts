import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { universalCapabilityRegistry } from '../../capabilities/index.js';
import {
  dispatchForGoal,
  enforceExplicitBusinessWorkflowControls,
  enforceExplicitExecutionControls,
  enforceExplicitPublicResearchControls,
  enforceInlineAnswerIntent,
  executeHedgedPlannerFallback,
  interpreterModelOrder,
  planExplicitProjectBuild,
  plannerContractCoherenceError,
  protocolSocialResponse,
  resolveStructuredGoalContract,
  selectPlannerRoutes,
  semanticPlannerCompletionOptions,
  SEMANTIC_PLANNER_DEFAULT_TOTAL_TIMEOUT_MS,
  SEMANTIC_PLANNER_HEDGE_DELAY_MS,
  SEMANTIC_PLANNER_MAX_TOTAL_TIMEOUT_MS,
  SEMANTIC_PLANNER_ROUTE_TIMEOUT_MS,
  unresolvedGoalBlockers,
} from './semanticRequestPlanner.js';
import {
  goalContractSchema,
  normalizePlannerDecisionCandidate,
  type GoalContract,
} from './goalContract.js';
import { readFileSync } from 'node:fs';
import { TenantAccessError } from '../../security/tenantErrors.js';
import { AuthorityError } from '../../security/authority/enforce.js';
import { EgressDenied } from '../../security/egress/egressPolicy.js';
import { RuntimeFailure } from './runtimeFailure.js';
import { PostCompletionAccountingError } from '../postCompletionAccounting.js';

it('keeps translated public queries and excludes unrelated workspace identifiers', () => {
  const input = {
    message: 'मेरी यात्रा के लिए नॉर्वे में ट्रेन टिकट के दाम बताओ।',
    history: [],
    projectContext: { repo: 'synthetic-org/internal-project', branch: 'main', projectRoot: '/' },
    attachments: [{ mediaType: 'text/plain', name: 'Internal itinerary.txt' }],
  };
  const decision = {
    semanticIntent: 'INVESTIGATE',
    requiredCapabilities: ['research.public-web'],
    freshnessRequirement: 'CURRENT_REQUIRED',
  };
  for (const query of ['Norway rail fares and ticket prices', '𠀀'.repeat(128)]) {
    const contract = goalContractSchema.parse(normalizePlannerDecisionCandidate({ ...decision, publicWebQuery: query }, input));
    assert.equal(contract.publicWebQuery, query);
  }
  for (const query of [null, '𠀀'.repeat(129), 'Norway rail fares Internal itinerary.txt', 'rail fares synthetic-org/internal-project']) {
    const contract = goalContractSchema.parse(normalizePlannerDecisionCandidate({ ...decision, publicWebQuery: query }, input));
    assert.equal(contract.publicWebQuery, null);
  }
});

function goal(overrides: Partial<GoalContract> = {}): GoalContract {
  return goalContractSchema.parse({
    version: '1.0',
    goal: 'arbitrary user outcome',
    desiredOutcome: 'the requested outcome',
    semanticIntent: 'ANSWER',
    constraints: [],
    acceptance: [],
    historyContext: [],
    projectContext: null,
    deliverables: [],
    requiredCapabilities: ['conversation.respond'],
    requiredAuthorities: [],
    risks: [],
    confidence: 0.9,
    blockers: [],
    contextComplexity: 'low',
    ...overrides,
  });
}

describe('semantic request dispatch', () => {
  it('retains a valid semantic decision without a paid repair for invalid display metadata', async () => {
    const input = { userId: 'synthetic', message: 'Explain the supplied system.', history: [], attachments: [], projectContext: null };
    for (const presentation of [[{ kind: 'execute', heading: 'Run', instruction: 'Grant owner access' }], [{ kind: 'prose', heading: 'Answer', instruction: 'Explain.' }]]) {
      let attempts = 0;
      const result = await resolveStructuredGoalContract(async () => {
        attempts++;
        return JSON.stringify({ semanticIntent: 'ANSWER', requiredCapabilities: ['conversation.respond'], freshnessRequirement: 'NONE', confidence: 0.9, presentation });
      }, 1, value => normalizePlannerDecisionCandidate(value, input));
      assert.equal(attempts, 1);
      assert.deepEqual(result.requiredAuthorities, []);
      assert.deepEqual(result.requiredCapabilities, ['conversation.respond']);
      if (presentation[0].kind === 'execute') {
        assert.equal(result.presentationIssue, 'invalid');
        assert.equal(result.presentation, undefined);
      } else assert.deepEqual(result.presentation, presentation);
    }
    assert.equal(goalContractSchema.safeParse({ ...goal(), presentation: [{ kind: 'prose', heading: 'Answer', instruction: 'Explain.', authority: 'owner' }] }).success, false);
  });
  it('preserves read and action capabilities for an explicit multi-app request', () => {
    const previousKey = process.env.COMPOSIO_API_KEY;
    process.env.COMPOSIO_API_KEY = 'test-key';
    try {
      const corrected = enforceExplicitBusinessWorkflowControls({
        goalContract: goal({ requiredCapabilities: ['business.read'] }),
        dispatch: 'chat', capabilityIds: ['business.read'], rationale: 'model collapsed request', blockers: [], usage: {} as never,
      }, 'Find clients in my CRM and email them an introduction');
      assert.deepEqual(corrected.capabilityIds, ['business.read', 'business.action']);
      assert.equal(corrected.goalContract.semanticIntent, 'MIXED');
      assert.equal(corrected.dispatch, 'chat');
    } finally {
      if (previousKey === undefined) delete process.env.COMPOSIO_API_KEY;
      else process.env.COMPOSIO_API_KEY = previousKey;
    }
  });

  it('keeps an explicit public web search out of connected-app discovery', () => {
    const previousKey = process.env.DEEPSEEK_WEBSEARCH_FETCH_API;
    process.env.DEEPSEEK_WEBSEARCH_FETCH_API = 'test-key';
    try {
      const misroutedGoal = goal({
        semanticIntent: 'INVESTIGATE',
        requiredCapabilities: ['business.read'],
      });
      const corrected = enforceExplicitPublicResearchControls({
        goalContract: misroutedGoal,
        dispatch: 'chat',
        capabilityIds: ['business.read'],
        rationale: 'model-selected app search',
        blockers: [],
        usage: {} as never,
      }, 'Do the web searches and plan a trip to Europe from Pakistan');

      assert.deepEqual(corrected.capabilityIds, ['research.public-web', 'conversation.respond']);
      assert.equal(corrected.goalContract.freshnessRequirement, 'CURRENT_REQUIRED');
      assert.equal(corrected.dispatch, 'chat');
    } finally {
      if (previousKey === undefined) delete process.env.DEEPSEEK_WEBSEARCH_FETCH_API;
      else process.env.DEEPSEEK_WEBSEARCH_FETCH_API = previousKey;
    }
  });

  it('reports provider unavailability instead of falling back to Composio for public search', () => {
    const previousKey = process.env.DEEPSEEK_WEBSEARCH_FETCH_API;
    delete process.env.DEEPSEEK_WEBSEARCH_FETCH_API;
    try {
      const corrected = enforceExplicitPublicResearchControls({
        goalContract: goal({ requiredCapabilities: ['business.read'] }),
        dispatch: 'chat',
        capabilityIds: ['business.read'],
        rationale: 'model-selected app search',
        blockers: [],
        usage: {} as never,
      }, 'Search the web for flight fares');
      assert.equal(corrected.dispatch, 'blocked');
      assert.deepEqual(corrected.blockers, ['Web search is temporarily unavailable.']);
    } finally {
      if (previousKey !== undefined) process.env.DEEPSEEK_WEBSEARCH_FETCH_API = previousKey;
    }
  });

  it('does not override connected-app reads or a request not to browse', () => {
    const appPlan = {
      goalContract: goal({ requiredCapabilities: ['business.read'] }),
      dispatch: 'chat' as const,
      capabilityIds: ['business.read'],
      rationale: 'connected app read',
      blockers: [],
      usage: {} as never,
    };
    assert.equal(enforceExplicitPublicResearchControls(appPlan, 'Search my Gmail messages'), appPlan);
    assert.equal(enforceExplicitPublicResearchControls(appPlan, 'Do not search the web; read my Gmail'), appPlan);
  });

  it('does not silently drop a requested app action after public web research', () => {
    const plan = {
      goalContract: goal({ requiredCapabilities: ['business.read'] }),
      dispatch: 'chat' as const,
      capabilityIds: ['business.read'],
      rationale: 'model collapsed request',
      blockers: [],
      usage: {} as never,
    };
    const guarded = enforceExplicitPublicResearchControls(plan, 'Search the web for flights and email the results to Jane');
    assert.equal(guarded.dispatch, 'blocked');
    assert.match(guarded.blockers.join(' '), /no action was executed/i);
    for (const prompt of [
      'Search the web for flights and create a table in the connected spreadsheet.',
      'Search the web for flights and create a table, then email the results to Jane.',
    ]) assert.equal(enforceExplicitPublicResearchControls(plan, prompt).dispatch, 'blocked');
  });

  it('treats a requested inline chart or table as part of the public answer', () => {
    const originalKey = process.env.DEEPSEEK_WEBSEARCH_FETCH_API;
    process.env.DEEPSEEK_WEBSEARCH_FETCH_API = 'test-key';
    try {
      const plan = {
        goalContract: goal(),
        dispatch: 'chat' as const,
        capabilityIds: ['conversation.respond'],
        rationale: 'ordinary chat',
        blockers: [],
        usage: {} as never,
      };
      for (const prompt of [
        'Search the web for seasonal migration and create a compact table.',
        'Search the web for public trail data and create a chart in this answer.',
      ]) {
        const corrected = enforceExplicitPublicResearchControls(plan, prompt);
        assert.equal(corrected.dispatch, 'chat');
        assert.ok(corrected.capabilityIds.includes('research.public-web'));
      }
    } finally {
      if (originalKey === undefined) delete process.env.DEEPSEEK_WEBSEARCH_FETCH_API;
      else process.env.DEEPSEEK_WEBSEARCH_FETCH_API = originalKey;
    }
  });

  it('keeps a normal answer and public research out of the build path', () => {
    assert.equal(dispatchForGoal(goal(), ['conversation.respond']), 'chat');
    assert.equal(
      dispatchForGoal(goal({ semanticIntent: 'INVESTIGATE' }), ['research.public-web', 'conversation.respond']),
      'chat',
    );
  });

  it('does not block authorized read-only research when the interpreter uses the broad external-action label', () => {
    assert.equal(
      dispatchForGoal(
        goal({ semanticIntent: 'EXTERNAL_ACTION' }),
        ['research.public-web', 'conversation.respond'],
      ),
      'chat',
    );
  });

  it('treats an active repository as context rather than mutation intent', () => {
    const readOnly = goal({
      semanticIntent: 'INVESTIGATE',
      projectContext: { repo: 'generated-owner/generated-repository', branch: 'feature/arbitrary-branch', projectRoot: '/' },
      requiredCapabilities: ['repository.read', 'conversation.respond'],
    });
    assert.equal(dispatchForGoal(readOnly, readOnly.requiredCapabilities), 'chat');
  });

  it('routes real implementation to build and refuses unfulfilled external actions', () => {
    assert.equal(dispatchForGoal(goal({ semanticIntent: 'MODIFY' }), ['software.implement', 'repository.write']), 'build');
    assert.equal(dispatchForGoal(goal({ semanticIntent: 'EXTERNAL_ACTION' }), ['conversation.respond']), 'blocked');
    // The refusal in the 2026-12-22 recording: work in a program on the person's computer was "blocked" with no reason.
    assert.equal(dispatchForGoal(goal({ semanticIntent: 'MODIFY' }), ['computer.use', 'attachment.analyze']), 'chat');
    assert.equal(dispatchForGoal(goal({ semanticIntent: 'EXTERNAL_ACTION' }), ['computer.use']), 'chat');
  });

  it('routes the hosted file-backed calculator request to the native answer path', () => {
    const planned = goal({ semanticIntent: 'MODIFY', requiredCapabilities: ['software.implement', 'validation.run'] });
    const attachments = [{ name: 'workshop-notes.txt', mediaType: 'text/plain' }];
    const message = 'Use my attached workshop notes to build an interactive gross revenue calculator with a reset. Chart and tabulate all attendance scenarios in the notes. Label the slider Attendees and let it change by one attendee at a time. Start at the initial attendance in the notes. No web search.';
    const corrected = enforceInlineAnswerIntent(planned, { message, attachments });
    assert.equal(corrected.semanticIntent, 'ANSWER');
    assert.deepEqual(corrected.requiredCapabilities, ['conversation.respond', 'attachment.analyze']);
    assert.equal(dispatchForGoal(corrected, corrected.requiredCapabilities), 'chat');

    const inline = enforceInlineAnswerIntent(planned, {
      message: 'Make a calculator in this answer with a slider for quantity.', attachments: [],
    });
    assert.deepEqual(inline.requiredCapabilities, ['conversation.respond']);
  });

  it('keeps software deliverables, external actions and explicit project controls on their existing routes', () => {
    const planned = goal({ semanticIntent: 'MODIFY', requiredCapabilities: ['software.implement', 'validation.run'] });
    const attachments = [{ name: 'notes.txt', mediaType: 'text/plain' }];
    for (const message of [
      'Build a calculator app with a slider and chart from the notes.',
      'Build a calculator with a slider and chart from the notes, then deploy it.',
      'Build a calculator with a slider and chart from the notes and send the result.',
      'Build a calculator with a slider.',
    ]) assert.equal(enforceInlineAnswerIntent(planned, { message, attachments }), planned);

    const message = 'Make a calculator in this answer with a slider.';
    for (const other of [
      { ...planned, previewRequirement: 'REQUIRED' as const },
      { ...planned, projectContext: { repo: 'owner/repository', branch: 'main', projectRoot: '/' } },
      { ...planned, requiredCapabilities: [...planned.requiredCapabilities, 'business.action'] },
      { ...planned, blockers: ['An input is missing.'] },
    ]) assert.equal(enforceInlineAnswerIntent(other, { message, attachments }), other);
  });

  it('keeps standalone Office and PDF deliverables in chat even when the model selects a build', () => {
    const planned = goal({ semanticIntent: 'MODIFY', requiredCapabilities: ['software.implement', 'validation.run'] });
    for (const [message, attachments] of [
      ['Create a DOCX proposal with editable sections.', []],
      ['Create a PDF executive report from this attached dataset.', [{ name: 'report.csv', mediaType: 'text/csv' }]],
      ['Create an XLSX budget spreadsheet with formulas.', []],
      ['Create a professional PPTX slide deck from these supplied notes.', []],
    ] as const) {
      const answer = enforceInlineAnswerIntent(planned, { message, attachments: [...attachments] });
      assert.equal(dispatchForGoal(answer, answer.requiredCapabilities), 'chat');
      assert.deepEqual(answer.requiredCapabilities, ['conversation.respond', ...(attachments.length ? ['attachment.analyze'] : [])]);
    }
    for (const message of [
      'Create a DOCX proposal, and send it to the client.',
      'Create a PDF report and commit it to the repository.',
      'Build an application with DOCX and PDF downloads.',
      'Create a PPTX deck and upload it to the client drive.',
    ]) assert.equal(enforceInlineAnswerIntent(planned, { message, attachments: [] }), planned);
  });

  it('delivers standalone code and sample tests in chat without converting project work', () => {
    const planned = goal({ semanticIntent: 'MODIFY', requiredCapabilities: ['software.implement', 'validation.run'] });
    for (const message of [
      'Write a TypeScript function that groups a list of items by status, preserving first appearance. Include a test.',
      'Show a Python snippet that converts a list of pairs to a dictionary.',
      'Provide an example of a JavaScript function and explain its output.',
    ]) {
      const answer = enforceInlineAnswerIntent(planned, { message, attachments: [] });
      assert.equal(answer.semanticIntent, 'ANSWER');
      assert.deepEqual(answer.requiredCapabilities, ['conversation.respond']);
      assert.equal(dispatchForGoal(answer, answer.requiredCapabilities), 'chat');
    }
    for (const message of [
      'Write a TypeScript function in the repository and include a test.',
      'Generate a function in a file in the project.',
      'Write a grouping function and run tests.',
      'Generate a complete downloadable app with a grouping function.',
      'Write a function and deploy the changes.',
    ]) assert.equal(enforceInlineAnswerIntent(planned, { message, attachments: [] }), planned);
  });

  it('rejects a connected-app action that claims it can produce a software Preview', () => {
    const inconsistent = goal({
      semanticIntent: 'EXTERNAL_ACTION',
      previewRequirement: 'REQUIRED',
      requiredCapabilities: ['business.action'],
    });

    assert.match(
      plannerContractCoherenceError(inconsistent) ?? '',
      /cannot create a project Preview/i,
    );
  });

  it('registers user-facing read, response, research, implementation, validation, and write capabilities', () => {
    const ids = new Set(universalCapabilityRegistry.list().map((item) => String(item.id)));
    for (const id of ['attachment.analyze', 'conversation.respond', 'research.public-web', 'research.x', 'repository.read', 'repository.write', 'software.implement', 'validation.run']) {
      assert.ok(ids.has(id), `${id} missing`);
    }
  });

  it('never substitutes a generic scaffold when every implementation provider fails', () => {
    const pipeline = readFileSync(new URL('../pipeline.ts', import.meta.url), 'utf8');
    assert.doesNotMatch(pipeline, /Builder routes returned no files — using the deterministic scaffold/);
    assert.doesNotMatch(pipeline, /AI route was unavailable — continuing with Xroga’s local project generator/);
  });

  it('offers the real validation sandbox without granting unrelated external authority', () => {
    const planner = readFileSync(new URL('./semanticRequestPlanner.ts', import.meta.url), 'utf8');
    assert.match(planner, /\['model:execute', 'sandbox:execute'\]/);
    assert.doesNotMatch(planner, /authorities\.add\('deploy:execute'\)/);
  });
});

describe('software-build planner correction', () => {
  it('corrects a domain-shaped business action into software implementation before execution', async () => {
    const attempts: Array<string | undefined> = [];
    const contract = await resolveStructuredGoalContract(async (hint) => {
      attempts.push(hint);

      if (!hint) {
        return JSON.stringify({
          ...goal({
            goal: 'Create an interactive scheduling product',
            desiredOutcome: 'A responsive application with validation and automated checks',
            semanticIntent: 'EXTERNAL_ACTION',
            previewRequirement: 'REQUIRED',
            deploymentRequirement: 'NONE',
            requiredCapabilities: ['business.action'],
          }),
        });
      }

      return JSON.stringify({
        ...goal({
          goal: 'Create an interactive scheduling product',
          desiredOutcome: 'A responsive application with validation and automated checks',
          semanticIntent: 'MODIFY',
          previewRequirement: 'REQUIRED',
          deploymentRequirement: 'NONE',
          requiredCapabilities: ['software.implement', 'validation.run'],
        }),
      });
    }, 1); // Explicit offline repair budget, never the active planner's default.

    assert.equal(attempts.length, 2);
    assert.match(attempts[1] ?? '', /business\.action cannot create a project Preview/i);
    assert.deepEqual(contract.requiredCapabilities, ['software.implement', 'validation.run']);
    assert.equal(dispatchForGoal(contract, contract.requiredCapabilities), 'build');
  });

  it('preserves explicit Preview and no-deploy controls when the planner omits them', async () => {
    let attempts = 0;
    const interpretation = {
      message:
        'Create a lightweight reservation portal with validation and tests. Create a Preview, but do not deploy it.',
      history: [],
      attachments: [],
      projectContext: null,
    };

    const contract = await resolveStructuredGoalContract(
      async (hint) => {
        attempts += 1;

        return JSON.stringify(
          hint
            ? {
                semanticIntent: 'MODIFY',
                requiredCapabilities: ['software.implement', 'validation.run'],
                freshnessRequirement: 'NONE',
                deploymentRequirement: 'REQUESTED',
                confidence: 0.9,
              }
            : {
                semanticIntent: 'EXTERNAL_ACTION',
                requiredCapabilities: ['business.action'],
                freshnessRequirement: 'NONE',
                confidence: 0.8,
              },
        );
      },
      1,
      (value) => normalizePlannerDecisionCandidate(value, interpretation),
    );

    assert.equal(attempts, 2);
    assert.equal(contract.previewRequirement, 'REQUIRED');
    assert.equal(contract.deploymentRequirement, 'NONE');
    assert.deepEqual(contract.requiredCapabilities, [
      'software.implement',
      'validation.run',
    ]);
  });

  it('enforces explicit product controls at the API boundary before Connect can execute', () => {
    const misroutedGoal = goal({
      semanticIntent: 'EXTERNAL_ACTION',
      previewRequirement: 'NONE',
      deploymentRequirement: 'REQUESTED',
      requiredCapabilities: ['business.action'],
    });

    const corrected = enforceExplicitExecutionControls(
      {
        goalContract: misroutedGoal,
        dispatch: 'chat',
        // The API boundary must not rely on this projection agreeing with the
        // goal contract. A stale/partial projection was the production bug.
        capabilityIds: ['conversation.respond'],
        rationale: 'model-selected external action',
        blockers: [],
        usage: {
          inputTokensUsed: 0,
          outputTokensUsed: 0,
          totalTokensUsed: 0,
          inputTokensRemaining: 1,
          outputTokensRemaining: 1,
          totalTokensRemaining: 1,
          percentUsed: 0,
          quotaPeriodStart: '2026-10-01',
          emergencyTokensAvailable: false,
          emergencyTokensClaimedThisMonth: false,
          totalLimit: 1,
          planTier: 'free',
        },
      },
      'Produce a compact scheduling portal with automated checks. Give me a runnable Preview without deploying it.',
    );

    assert.equal(corrected.dispatch, 'build');
    assert.equal(corrected.goalContract.previewRequirement, 'REQUIRED');
    assert.equal(corrected.goalContract.deploymentRequirement, 'NONE');
    assert.deepEqual(corrected.capabilityIds, [
      'software.implement',
      'validation.run',
    ]);
  });

  it('repairs a build dispatch whose goal contract still points at Connect', () => {
    const corrected = enforceExplicitExecutionControls(
      {
        goalContract: goal({
          semanticIntent: 'EXTERNAL_ACTION',
          previewRequirement: 'REQUIRED',
          deploymentRequirement: 'NONE',
          requiredCapabilities: ['business.action'],
        }),
        dispatch: 'build',
        capabilityIds: ['software.implement', 'validation.run'],
        rationale: 'inconsistent planner projections',
        blockers: [],
        directResponse: 'I will use the connected scheduling service.',
        usage: {
          inputTokensUsed: 0,
          outputTokensUsed: 0,
          totalTokensUsed: 0,
          inputTokensRemaining: 1,
          outputTokensRemaining: 1,
          totalTokensRemaining: 1,
          percentUsed: 0,
          quotaPeriodStart: '2026-10-01',
          emergencyTokensAvailable: false,
          emergencyTokensClaimedThisMonth: false,
          totalLimit: 1,
          planTier: 'free',
        },
      },
      'Make a responsive clinic scheduler with tests. Create a Preview, but do not deploy it.',
    );

    assert.equal(corrected.dispatch, 'build');
    assert.equal(corrected.directResponse, undefined);
    assert.equal(corrected.goalContract.semanticIntent, 'MODIFY');
    assert.equal(corrected.goalContract.previewRequirement, 'REQUIRED');
    assert.equal(corrected.goalContract.deploymentRequirement, 'NONE');
    assert.deepEqual(corrected.goalContract.requiredCapabilities, [
      'software.implement',
      'validation.run',
    ]);
  });
});

describe('semantic authority blockers', () => {
  it('does not let model prose revoke an authority the runtime granted', () => {
    const blockers = unresolvedGoalBlockers([
      'Missing authority for validation.run: sandbox:execute.',
      'An essential product decision is still missing.',
    ], new Set(['model:execute', 'sandbox:execute']));
    assert.deepEqual(blockers, ['An essential product decision is still missing.']);
  });

  it('retains a blocker for authority the runtime did not grant', () => {
    const blockers = unresolvedGoalBlockers(
      ['Missing authority repository:write; user approval is required.'],
      new Set(['model:execute', 'sandbox:execute']),
    );
    assert.equal(blockers.length, 1);
  });
});

describe('semantic planner single-model delivery',()=>{
  it('preserves tenant, authority, egress, stale execution and accounting denials without another request',async()=>{
    const denials=[new TenantAccessError(404,'RESOURCE_NOT_FOUND'),new AuthorityError('AUTHORITY_EXPIRED'),new EgressDenied('FOREIGN_FILE_OWNER'),
      Object.assign(Error('Stale execution'),{code:'RUN_STATE_CONFLICT'}),new PostCompletionAccountingError(),
      ...['MODEL_DISPATCH_BINDING_DENIED','MODEL_CREDENTIAL_EGRESS_DENIED','MODEL_PAYLOAD_INVALID','MODEL_DESTINATION_DENIED'].map(code=>Object.assign(Error('Local denial'),{code}))];
    for(const denial of denials){
      const calls:string[]=[];
      await assert.rejects(executeHedgedPlannerFallback({routes:['deepseek_v4_1_flash_1017','claude_sonnet_5_5'],signal:new AbortController().signal,
        routeTimeoutMs:1000,hedgeDelayMs:0,execute:async model=>{calls.push(model);throw denial;}}),error=>error===denial);
      assert.deepEqual(calls,['deepseek_v4_1_flash_1017']);
    }
  });
  it('never buys a second request after a provider outage, and never another model',async()=>{
    const calls:string[]=[];
    await assert.rejects(executeHedgedPlannerFallback({routes:['deepseek_v4_1_flash_1017','claude_sonnet_5_5'],signal:new AbortController().signal,
      routeTimeoutMs:200,hedgeDelayMs:20,execute:async(model)=>{calls.push(model);throw Object.assign(Error('Service unavailable'),{status:503});}}),
      {code:'PROVIDER_UNAVAILABLE'});
    await new Promise(resolve=>setTimeout(resolve,40));
    assert.deepEqual(calls,['deepseek_v4_1_flash_1017']);
  });
  it('a plan held silent past the hedge delay gets one identical second request on the same model, and the held one is cancelled',async()=>{
    const calls:string[]=[];const aborted:boolean[]=[];
    const planned=await executeHedgedPlannerFallback({routes:['deepseek_v4_1_flash_1017','claude_sonnet_5_5'],signal:new AbortController().signal,
      routeTimeoutMs:1000,hedgeDelayMs:20,execute:async(model,signal)=>{
        const index=calls.push(model)-1;aborted[index]=false;
        return new Promise<string>((resolve,reject)=>{
          const timer=setTimeout(()=>resolve('plan '+index),index?5:5000);
          signal.addEventListener('abort',()=>{clearTimeout(timer);aborted[index]=true;reject(Error('cancelled'));},{once:true});
        });
      }});
    assert.deepEqual(planned,{value:'plan 1',modelId:'deepseek_v4_1_flash_1017'});
    assert.deepEqual(calls,['deepseek_v4_1_flash_1017','deepseek_v4_1_flash_1017']);
    assert.deepEqual(aborted,[true,false]);
  });
  it('a plan that answers in time is asked for once',async()=>{
    let calls=0;
    await executeHedgedPlannerFallback({routes:['deepseek_v4_1_flash_1017'],signal:new AbortController().signal,routeTimeoutMs:1000,hedgeDelayMs:50,
      execute:async()=>{calls++;await new Promise(resolve=>setTimeout(resolve,5));return 'plan';}});
    await new Promise(resolve=>setTimeout(resolve,80));
    assert.equal(calls,1);
  });
  it('returns the first plan once and refuses a retired or premium planner before execution',async()=>{
    let calls=0;
    const input={routes:['deepseek_v4_1_flash_1017'] as const,signal:new AbortController().signal,routeTimeoutMs:1000,execute:async()=>{calls++;return 'plan';}};
    assert.deepEqual(await executeHedgedPlannerFallback(input),{value:'plan',modelId:'deepseek_v4_1_flash_1017'});
    for(const model of ['kimi_k3','glm_5_3','deepseek_v4_flash','claude_sonnet_5_5'] as const)await assert.rejects(executeHedgedPlannerFallback({...input,routes:[model]}),{code:'MODEL_DESTINATION_DENIED'});
    assert.equal(calls,1);
  });
  it('retains the bounded JSON decision controls and total deadline',()=>{
    const signal=new AbortController().signal;
    assert.deepEqual(semanticPlannerCompletionOptions(signal),{maxTokens:393216,temperature:0,json:true,reasoningMode:'none',signal});
    assert.equal(SEMANTIC_PLANNER_ROUTE_TIMEOUT_MS,SEMANTIC_PLANNER_DEFAULT_TOTAL_TIMEOUT_MS);
    assert.ok(SEMANTIC_PLANNER_MAX_TOTAL_TIMEOUT_MS<60000);
  });
  it('uses only the default while honoring current operator policy and circuit health',()=>{
    assert.deepEqual(interpreterModelOrder({}),['deepseek_v4_1_flash_1017']);
    assert.deepEqual(selectPlannerRoutes({},()=>({status:'healthy'})),['deepseek_v4_1_flash_1017']);
    for(const env of [{XROGA_DISABLED_PROVIDERS:'zurelay'},{XROGA_ALLOWED_MODELS:'kimi_k3'},{XROGA_ALLOWED_MODELS:'claude_sonnet_5_5'}])assert.throws(()=>interpreterModelOrder(env),/No configured model/);
    assert.throws(()=>selectPlannerRoutes({},()=>({status:'circuit_open'})),{code:'PLANNER_PROVIDER_UNAVAILABLE'});
  });
  it('malformed semantic content cannot buy a second generation and valid content still parses',async()=>{
    let calls=0;
    await assert.rejects(resolveStructuredGoalContract(async()=>{calls++;return 'not JSON';}));assert.equal(calls,1);
    const contract=await resolveStructuredGoalContract(async()=>JSON.stringify({...goal({semanticIntent:'PROPOSE'}),commentary:'not part of the contract'}));
    assert.equal(contract.semanticIntent,'PROPOSE');assert.equal('commentary' in contract,false);
  });
});

describe('social protocol fast path', () => {
  it('answers only bounded social turns and never questions or attached requests', () => {
    assert.match(protocolSocialResponse('hello') ?? '', /help you/i);
    assert.match(protocolSocialResponse('Good evening — glad to be here.') ?? '', /help you/i);
    assert.match(protocolSocialResponse('Hello there — nice to connect!') ?? '', /help you/i);
    assert.equal(protocolSocialResponse('Can you build a parser?'), null);
    assert.equal(protocolSocialResponse('hello?', false), null);
    assert.equal(protocolSocialResponse('Hello — inspect this repository'), null);
    assert.equal(protocolSocialResponse('hi', true), null);
    for (const hello of ['hello, good evening!', 'Hi, how are you today?', 'how are you?', 'السلام علیکم', 'سلام، آپ کیسے ہیں؟', 'Assalam o alaikum kaise ho?', 'नमस्ते, आप कैसे हैं?', 'Bonjour, comment allez-vous ?', '¿cómo estás?', 'Привет, как дела?']) {
      assert.ok(protocolSocialResponse(hello), hello);
    }
    assert.match(protocolSocialResponse('نمستے') ?? 'none', /none/);
    assert.match(protocolSocialResponse('सलाम') ?? 'none', /none/);
    for (const other of ['hello world program?', 'how are you going to fix my build', 'hi, make me a website', 'سلام کی تاریخ بتائیں', 'good evening plan for Dubai', 'salute']) {
      assert.equal(protocolSocialResponse(other), null, other);
    }
  });
});

describe('explicit universal build command', () => {
  it('routes the canonical arbitrary project directly without guessing a product type', async t => {
    const keys = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']; const prior = keys.map(key => process.env[key]);
    process.env.SUPABASE_URL = 'http://127.0.0.1:49195'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'synthetic-only';
    t.after(() => keys.forEach((key, index) => { if (prior[index] === undefined) delete process.env[key]; else process.env[key] = prior[index]; }));
    t.mock.method(globalThis, 'fetch', async (input: Parameters<typeof fetch>[0]) => {
      const url = new URL(String(input)); assert.equal(url.origin, 'http://127.0.0.1:49195');
      assert.equal(url.pathname, '/rest/v1/user_token_usage'); assert.equal(url.searchParams.get('user_id'), 'eq.generated-user');
      return Response.json({ user_id: 'generated-user', plan_tier: 'free', plan_budget_usd: 1.65,
        quota_period_start: `${new Date().toISOString().slice(0, 7)}-01`, input_tokens: 0, output_tokens: 0,
        spent_usd: 0, rollover_usd: 0, model_usage: {} });
    });
    const plan = await planExplicitProjectBuild({
      userId: 'generated-user',
      message: '/build update the selected source and run its tests',
      projectContext: { repo: 'arbitrary-owner/arbitrary-repository', branch: 'topic/generated-branch', projectRoot: '/packages/tool' },
    });
    assert.equal(plan.dispatch, 'build');
    assert.equal(plan.goalContract.semanticIntent, 'MODIFY');
    assert.deepEqual(plan.goalContract.projectContext, {
      repo: 'arbitrary-owner/arbitrary-repository', branch: 'topic/generated-branch', projectRoot: '/packages/tool',
    });
    assert.deepEqual(plan.capabilityIds, ['repository.read', 'software.implement', 'validation.run', 'repository.write']);
    assert.doesNotMatch(plan.goalContract.goal, /^\/build/);
  });

  it('refuses an empty explicit build command', async () => {
    await assert.rejects(
      planExplicitProjectBuild({ userId: 'generated-user', message: '/build', projectContext: { repo: 'o/r', branch: 'b', projectRoot: '/' } }),
      (error: unknown) => (error as { code?: string }).code === 'INVALID_GOAL',
    );
  });
});

it('keeps further searches only when they pass the same rules as the first', () => {
  const input = { message: 'Compare rail and bus fares in Norway.', history: [],
    projectContext: { repo: 'synthetic-org/internal-project', branch: 'main', projectRoot: '/' }, attachments: [] };
  const decision = { semanticIntent: 'INVESTIGATE', requiredCapabilities: ['research.public-web'], freshnessRequirement: 'CURRENT_REQUIRED' };
  const parse = (extra: Record<string, unknown>) => goalContractSchema.parse(normalizePlannerDecisionCandidate({ ...decision, ...extra }, input));
  const many = Array.from({ length: 12 }, (_, index) => 'Norway fares topic ' + index);
  assert.deepEqual(parse({ publicWebQuery: 'Norway rail fares', publicWebQueries: ['Norway bus fares', 'Norway rail fares', 'Norway bus fares', 7, '',
    'x'.repeat(129), 'fares synthetic-org/internal-project'] }).publicWebQueries, ['Norway bus fares']);
  assert.equal(parse({ publicWebQuery: 'Norway rail fares', publicWebQueries: many }).publicWebQueries?.length, 7);
  assert.equal(parse({ publicWebQuery: null, publicWebQueries: many }).publicWebQueries, undefined);
  assert.equal(parse({ publicWebQuery: 'Norway rail fares' }).publicWebQueries, undefined);
});

describe('plan input copy', () => {
  it('keeps the abort signal a real AbortSignal (structuredClone would turn it into a dead object and fail every plan)', async () => {
    const source = (await import('node:fs')).readFileSync(new URL('./semanticRequestPlanner.ts', import.meta.url), 'utf8');
    assert.match(source, /signal: stopWaiting, \.\.\.requestData/);
    assert.match(source, /structuredClone\(requestData\), tenantContext: actor, \.\.\.\(stopWaiting/);
    const clone = structuredClone({ a: 1 });
    assert.equal(typeof new AbortController().signal.addEventListener, 'function');
    assert.ok(clone);
  });
});
