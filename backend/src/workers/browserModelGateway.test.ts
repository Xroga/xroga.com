import assert from 'node:assert/strict';
import { beforeEach, describe, it, type TestContext } from 'node:test';
import { browserModelFixture, ownedBrowserJob } from './browserModelFixture.test.js';
import { estimateProviderReservationMicroUsd } from '../ai/providerBudget.js';
import { parseBrowserJob } from './browserJob.js';
import { BrowserModelError, createBrowserModelGateway } from './browserModelGateway.js';

const job=ownedBrowserJob;
let fixture:ReturnType<typeof browserModelFixture>;
beforeEach(t=>{fixture=browserModelFixture(t as TestContext);});
function harness(reply:(body:any)=>any,modelId:'deepseek_v4_1_flash_1017'='deepseek_v4_1_flash_1017'){
  fixture.reply=reply;
  return{gw:createBrowserModelGateway({modelId}),ledger:fixture.ledger,bodies:fixture.bodies};
}
const ok = (content: string, extra: any = {}) => ({ id: 'cmpl-1', choices: [{ message: { content, ...extra }, finish_reason: 'stop' }], usage: { prompt_tokens: 1_000, completion_tokens: 200 } });
const signal = new AbortController().signal;

describe('browser model gateway (Stagehand ClientLLM through the canonical ledger and route)', () => {
  it('sends under the canonical browser reservation with no capacity gate and settles once', async () => {
    const { gw, ledger, bodies } = harness(() => ok('Verified'));
    const prior = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      await gw.generate({ messages: [{ role: 'user', content: { type: 'text', text: 'read the catalog' } }] },
        { job: job(), remainingMicros: 2_000_000, signal, authority: fixture.authority });
    } finally {
      process.env.NODE_ENV = prior;
    }
    assert.equal(ledger.pacing, 0, 'no request-start gate is claimed');
    assert.equal(ledger.pacingRelease, 0);
    assert.equal(ledger.settled.length, 1);
    assert.equal(bodies.length, 1);
  });

  it('reserves, calls the canonical route, settles the measured usage, and returns Stagehand structured output', async () => {
    const { gw, ledger, bodies } = harness(() => ok('{"elements":[{"selector":"a.next"}]}'));
    const r = await gw.generate({ systemPrompt: 'sys', messages: [{ role: 'user', content: [{ type: 'text', text: 'find next' }] }], responseFormat: { type: 'json_schema', name: 'Observe result', schema: { type: 'object' } } }, { job: job(), remainingMicros: 2_000_000, signal, authority:fixture.authority });
    assert.equal(ledger.reserved.length, 1); assert.equal(ledger.settled.length, 1); assert.equal(ledger.released.length, 0);
    assert.equal(ledger.settled[0].result.inputTokens, 1_000); assert.equal(ledger.settled[0].result.outputTokens, 200);
    assert.equal(bodies[0].response_format.type,'json_object');assert.match(bodies[0].messages[0].content,/JSON Schema/);
    assert.equal(bodies[0].messages[0].role, 'system');
    assert.deepEqual((r.result as any).structuredContent, { elements: [{ selector: 'a.next' }] });
    assert.ok(r.costMicros > 0); assert.equal(r.inputTokens, 1_000);
  });

  it('uses a deterministic idempotency key per job attempt and call number; a new attempt is a new spend', async () => {
    const a = harness(() => ok('x')); const b = harness(() => ok('x'));
    const params = { messages: [{ role: 'user', content: { type: 'text', text: 'hi' } }] };
    await a.gw.generate(params, { job: job(1), remainingMicros: 2_000_000, signal, authority:fixture.authority });
    await a.gw.generate(params, { job: job(1), remainingMicros: 2_000_000, signal, authority:fixture.authority });
    await b.gw.generate(params, { job: job(1), remainingMicros: 2_000_000, signal, authority:fixture.authority });
    await b.gw.generate(params, { job: job(2), remainingMicros: 2_000_000, signal, authority:fixture.authority });
    assert.notEqual(a.ledger.reserved[0].idempotencyKey, a.ledger.reserved[1].idempotencyKey);
    assert.equal(a.ledger.reserved[0].idempotencyKey, b.ledger.reserved[2].idempotencyKey, 'a replay after a restart reuses the same reservation');
    assert.notEqual(b.ledger.reserved[2].idempotencyKey, b.ledger.reserved[3].idempotencyKey);
    assert.match(a.ledger.reserved[0].idempotencyKey, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('caps the answer to what the remaining allowance covers, and refuses before reserving when nothing fits', async () => {
    const { gw, ledger, bodies } = harness(() => ok('x'));
    const text = 'x'.repeat(600_000); // a large accessibility snapshot, as Stagehand sends
    const input = Math.ceil(JSON.stringify([{ role: 'user', content: [{ type: 'text', text }] }]).length / 3);
    const small = estimateProviderReservationMicroUsd({ modelId: 'deepseek_v4_1_flash_1017', estimatedInputTokens: input, maximumOutputTokens: 256 });
    const full = estimateProviderReservationMicroUsd({ modelId: 'deepseek_v4_1_flash_1017', estimatedInputTokens: input, maximumOutputTokens: 4_096 });
    assert.ok(full > small, 'the fixture must make output size matter');
    await gw.generate({ messages: [{ role: 'user', content: { type: 'text', text } }] }, { job: job(), remainingMicros: small, signal, authority:fixture.authority });
    assert.ok(bodies[0].max_tokens <= 256 && bodies[0].max_tokens >= 64, String(bodies[0].max_tokens));
    assert.equal(ledger.reserved[0].maximumOutputTokens, bodies[0].max_tokens);
    await assert.rejects(gw.generate({ messages: [{ role: 'user', content: { type: 'text', text } }] }, { job: job(), remainingMicros: Math.floor(small / 4), signal, authority:fixture.authority }), (e) => e instanceof BrowserModelError && e.code === 'MODEL_BUDGET_EXHAUSTED');
    assert.equal(ledger.reserved.length, 1, 'refused before reserving');
  });

  it('releases the reservation when the provider fails or does not report usage, and never answers unmeasured', async () => {
    const failing = harness(() => Response.json({error:{message:'synthetic unavailable'}},{status:503}));
    await assert.rejects(failing.gw.generate({ messages: [{ role: 'user', content: { type: 'text', text: 'x' } }] }, { job: job(), remainingMicros: 2_000_000, signal, authority:fixture.authority }), (e:any) => e.status===503);
    assert.equal(failing.ledger.released.length, 1); assert.equal(failing.ledger.settled.length, 0);
    const unmeasured = harness(() => ({ choices: [{ message: { content: 'x' } }] }));
    await assert.rejects(unmeasured.gw.generate({ messages: [{ role: 'user', content: { type: 'text', text: 'x' } }] }, { job: job(), remainingMicros: 2_000_000, signal, authority:fixture.authority }), (e:any) => e.code==='MODEL_DESTINATION_DENIED');
    assert.equal(unmeasured.ledger.released.length, 2); assert.equal(unmeasured.ledger.settled.length, 0);
  });

  it('uses JSON mode plus the schema in the prompt until exact Zurelay schema enforcement is verified', async () => {
    const {gw,bodies}=harness(()=>ok('```json\n{"elements":[]}\n```'),'deepseek_v4_1_flash_1017');
    const r = await gw.generate({ messages: [{ role: 'user', content: { type: 'text', text: 'observe' } }], responseFormat: { type: 'json_schema', name: 'Observe', schema: { type: 'object', required: ['elements'] } } }, { job: job(), remainingMicros: 2_000_000, signal, authority:fixture.authority });
    assert.deepEqual(bodies[0].response_format, { type: 'json_object' });
    assert.match(bodies[0].messages[0].content, /JSON Schema/);
    assert.deepEqual((r.result as any).structuredContent, { elements: [] });
  });

  it('maps tools, tool calls and tool results both ways (Stagehand act)', async () => {
    const { gw, bodies } = harness(() => ok('', { tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'click', arguments: '{"selector":"#go"}' } }] }));
    const r = await gw.generate({
      messages: [
        { role: 'user', content: { type: 'text', text: 'click go' } },
        { role: 'assistant', content: [{ type: 'tool_use', id: 'call_0', name: 'look', input: {} }] },
        { role: 'user', content: [{ type: 'tool_result', toolUseId: 'call_0', content: [{ type: 'text', text: 'tree' }] }] },
      ],
      tools: [{ name: 'click', description: 'click', inputSchema: { type: 'object', properties: { selector: { type: 'string' } } } }], toolChoice: { mode: 'required' },
    }, { job: job(), remainingMicros: 2_000_000, signal, authority:fixture.authority });
    assert.equal(bodies[0].tools[0].function.name, 'click'); assert.equal(bodies[0].tool_choice, 'required');
    assert.equal(bodies[0].messages[1].tool_calls[0].id, 'call_0'); assert.equal(bodies[0].messages[2].role, 'tool');
    assert.deepEqual((r.result as any).content, [{ type: 'tool_use', id: 'call_1', name: 'click', input: { selector: '#go' } }]);
  });
  it('reports the same inclusive reasoning and cache-read price as the canonical settlement',async()=>{
    const {gw,ledger}=harness(()=>({...ok('result'),usage:{prompt_tokens:1000,completion_tokens:200,prompt_tokens_details:{cached_tokens:500},completion_tokens_details:{reasoning_tokens:80}}}));
    const result=await gw.generate({messages:[{role:'user',content:{type:'text',text:'owned fixture'}}]},{job:job(),remainingMicros:2000000,signal,authority:fixture.authority});
    assert.equal(result.costMicros,40);assert.equal(result.outputTokens,200);assert.equal(ledger.atomic,1);
  });

});
