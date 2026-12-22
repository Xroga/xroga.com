import assert from 'node:assert/strict';
import { MODEL_PROVIDER_TIMEOUT_MS } from '../openaiCompat.js';
import { describe, it } from 'node:test';
import { universalCapabilityRegistry } from '../../capabilities/index.js';
import {
  dispatchForGoal,
  executeHedgedPlannerFallback,
  interpreterModelOrder,
  planExplicitProjectBuild,
  plannerContractCoherenceError,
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
    assert.equal(SEMANTIC_PLANNER_MAX_TOTAL_TIMEOUT_MS,MODEL_PROVIDER_TIMEOUT_MS);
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

describe('the model decides, not the words', () => {
  it('no word in the message changes what the model decided', () => {
    for (const [message, decided] of [
      ['Build this video in my Blender app and show me a preview', { requiredCapabilities: ['computer.use'], previewRequirement: 'NONE' }],
      ['Search the web, then email the results to Jane', { requiredCapabilities: ['research.public-web', 'business.action'], previewRequirement: 'NONE' }],
      ['Create a preview of my calendar', { requiredCapabilities: ['business.read'], previewRequirement: 'NONE' }],
    ] as const) {
      const goal = normalizePlannerDecisionCandidate({ semanticIntent: 'ANSWER', freshnessRequirement: 'NONE', ...decided }, { message, history: [], attachments: [], projectContext: null } as never) as { requiredCapabilities: string[]; previewRequirement: string };
      assert.deepEqual(goal.requiredCapabilities, [...decided.requiredCapabilities], message);
      assert.equal(goal.previewRequirement, 'NONE', message);
    }
  });

  it('a plan is not cut off before the provider itself would end it', () => {
    assert.equal(SEMANTIC_PLANNER_DEFAULT_TOTAL_TIMEOUT_MS, MODEL_PROVIDER_TIMEOUT_MS);
  });
});
