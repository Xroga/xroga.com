import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';
import { generateStructured } from '../../ai/black-hole/structuredOutput.js';
import { recordCompletedProviderUsage } from '../../ai/postCompletionAccounting.js';
import { isTerminalModelFailure } from '../../ai/providerRuntime.js';
import type { BoundModelDispatch, ModelPayload } from '../../ai/tenantModelDispatch.js';
import { createTenantContext } from '../../security/tenantContext.js';
import { argumentGate } from './toolArguments.js';
import { actingNotes, playbooksFor } from './appPlaybooks.js';
import { schemaWithFiles } from './appFiles.js';
import { readsBeside } from './businessRead.js';
import { SHORT_CALL_STALL_MS, stallRace } from '../../workers/stallRace.js';

// Execute the actual private selector source with synthetic boundary adapters.
// This avoids adding production injection hooks or calling a paid provider.
for (const [file, name] of [['businessRead.ts', 'selectToolAndArguments'], ['businessAction.ts', 'selectActionToolAndArguments']]) {
  test(`${file} accounting failure does not trigger repair or another provider`, async t => {
    const prior = process.env.SUPABASE_SERVICE_ROLE_KEY; delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    t.after(() => { if (prior === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = prior; });
    t.mock.method(globalThis, 'fetch', async () => { throw new Error('No network permitted'); });
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    const selector = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
    assert.ok(selector);
    assert.match(selector.getText(ast), /withTenantModelReservation\(/);
    assert.doesNotMatch(selector.getText(ast), /\brecordUsage\(/,'The canonical issuer owns accounting, selectors must not charge twice');
    const code = ts.transpileModule(selector.getText(ast), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
    let providerCalls = 0, accountingCalls = 0, failAccounting = true, malformed = false, replies: string[] | undefined;
    const asked: string[] = [];
    const valid = JSON.stringify({ toolSlug: 'FIXTURE_TOOL', arguments: {}, summary: 'Synthetic action' });
    const adapters = {
      buildCandidatePayload: () => [{ toolSlug: 'FIXTURE_TOOL' }], selectPlannerRoutes: () => ['kimi_k3', 'glm_5_3'],
      generateStructured, isPlainRecord: (value: unknown) => !!value && typeof value === 'object', validateArguments: () => true,
      estimateMessageTokens: () => 1,
      withTenantModelReservation: async (input: { scope:{userId:string};modelId:Parameters<typeof recordCompletedProviderUsage>[1];payload: ModelPayload; execute: (dispatch: BoundModelDispatch) => Promise<{inputTokens:number;outputTokens:number}> }) => {
        const result=await input.execute({ payload: input.payload, credentialOverride: undefined, beforeDispatch: async () => {} });
        accountingCalls++;
        if(failAccounting)await recordCompletedProviderUsage(input.scope.userId,input.modelId,result.inputTokens,result.outputTokens);
        return result;
      },
      chatCompletion: async (modelId: string, ...rest: unknown[]) => { providerCalls++; asked.push(JSON.stringify(rest)); if (replies) return { modelId, inputTokens: 2, outputTokens: 1, text: replies[providerCalls - 1]! }; return { modelId, inputTokens: 2, outputTokens: 1, text: malformed && providerCalls === 1 ? 'invalid JSON' : valid }; },
      isTerminalModelFailure, ComposioClientError: Error, argumentGate, playbooksFor, actingNotes, describeFiles: async () => [], schemaWithFiles, stallRace, SHORT_CALL_STALL_MS, readsBeside,
    };
    const run = new Function(...Object.keys(adapters), `${code}; return ${name};`)(...Object.values(adapters));
    const userId='11111111-1111-4111-8111-111111111111';
    const tenantContext=createTenantContext({userId,via:'remote_getuser'});
    for (malformed of [false, true]) {
      providerCalls = 0; accountingCalls = 0;
      await assert.rejects(run({ userId, tenantContext, useCase: 'Synthetic selection', tools: [] }), {
        code: 'POST_COMPLETION_ACCOUNTING_UNCERTAIN', providerCompleted: true, accountingUncertain: true, retryable: false,
      });
      assert.equal(providerCalls, 1); assert.equal(accountingCalls, 1);
    }
    failAccounting = false; malformed = true; providerCalls = 0; accountingCalls = 0;
    const result = await run({ userId, tenantContext, useCase: 'Synthetic selection', tools: [] });
    assert.equal(result.toolSlug, 'FIXTURE_TOOL'); assert.equal(providerCalls, 2); assert.equal(accountingCalls, 2, 'malformed completed attempt still accounted');

    // A field the tool does not have is told to the model by name, once, and the corrected arguments are what goes on.
    malformed = false; providerCalls = 0; accountingCalls = 0; asked.length = 0;
    const reply = (args: object) => JSON.stringify({ toolSlug: 'FIXTURE_TOOL', arguments: args, summary: 'Synthetic action' });
    replies = [reply({ page_titel: 'Plan' }), reply({ page_title: 'Plan', count: '3' })];
    const tools = [{ slug: 'FIXTURE_TOOL', toolkit: 'fixture', inputSchema: { type: 'object', required: ['page_title'], properties: { page_title: { type: 'string' }, count: { type: 'integer' } }, additionalProperties: false } }];
    const checked = await run({ userId, tenantContext, useCase: 'Synthetic selection', tools });
    assert.deepEqual(checked.arguments, { page_title: 'Plan', count: 3 });
    assert.equal(providerCalls, 2); assert.equal(accountingCalls, 2, 'the corrected attempt is accounted like any other');
    assert.match(asked[1]!, /page_title/);
  });
}
