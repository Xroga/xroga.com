/**
 * How much time Xroga itself adds to a chat answer: the real chat route, handler, prompt building, budget and model
 * transport, with stand-ins for the AI provider and the database that answer after known waits. Database trips one after
 * another before the model is asked are the usual hidden delay, so they are counted and named.
 * It is NOT a live speed test: no network, sign-in, real database or real model is in it.
 *
 *   npx tsx scripts/xroga/measure-chat-delay.mts [turns]
 */
import { once } from 'node:events';
import { performance } from 'node:perf_hooks';

process.env.NODE_ENV = 'test';
process.env.SUPABASE_URL = 'http://127.0.0.1:49196';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'offline-measurement-only';
process.env.ZURELAY_API_KEY = 'offline-measurement-key';
process.env.ZURELAY_STREAM_USAGE_VERIFIED = '1';

const HEADERS_MS = 20, FIRST_MS = 30, PIECES = 40, BETWEEN_MS = 5, DATABASE_MS = 25;
const turns = Number(process.argv[2] ?? 40);
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const real = globalThis.fetch;
const provider = { calls: 0, asked: 0, first: 0, last: 0, other: new Set<string>() };
globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  if (url.port === '49196') return database(url, init);
  if (url.hostname === '127.0.0.1') return real(input, init);
  if (!url.pathname.endsWith('/chat/completions')) { provider.other.add(url.hostname); throw new TypeError('offline'); }
  provider.calls += 1;
  provider.asked = performance.now();
  const model = (JSON.parse(String(init?.body)) as { model: string }).model;
  await wait(HEADERS_MS);
  const line = (choice: object, usage?: object) => new TextEncoder().encode(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 1, model, choices: usage ? [] : [{ index: 0, finish_reason: null, delta: {}, ...choice }], ...(usage ? { usage } : {}) })}\n\n`);
  return new Response(new ReadableStream<Uint8Array>({
    async start(stream) {
      await wait(FIRST_MS);
      provider.first = performance.now();
      for (let piece = 0; piece < PIECES; piece += 1) {
        stream.enqueue(line({ delta: { role: 'assistant', content: `Interest is paid on interest, part ${piece}. ` } }));
        await wait(BETWEEN_MS);
      }
      stream.enqueue(line({ finish_reason: 'stop' }));
      stream.enqueue(line({}, { prompt_tokens: 100, completion_tokens: 400, total_tokens: 500 }));
      stream.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
      provider.last = performance.now();
      stream.close();
    },
  }), { headers: { 'content-type': 'text/event-stream', 'x-request-id': 'offline-measurement', 'x-zurelay-model': model } });
}) as typeof fetch;

const trips: Array<{ name: string; from: number; to: number }> = [];
const holds = new Map<string, Record<string, unknown>>();
async function database(url: URL, init?: RequestInit) {
  const name = url.pathname.replace('/rest/v1/', ''), trip = { name, from: performance.now(), to: Infinity };
  trips.push(trip);
  const args = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
  await wait(DATABASE_MS);
  trip.to = performance.now();
  if (name === 'user_token_usage') return Response.json({ user_id: userId, plan_tier: 'free', plan_budget_usd: 1.65, quota_period_start: `${new Date().toISOString().slice(0, 7)}-01`, input_tokens: 0, output_tokens: 0, spent_usd: 0, rollover_usd: 0, model_usage: {} });
  if (name === 'rpc/reserve_xroga_provider_budget') {
    const id = crypto.randomUUID();
    holds.set(id, { id, user_id: args.p_user_id, idempotency_key: args.p_idempotency_key, internal_route: args.p_internal_route, purpose: args.p_purpose, status: 'reserved', price_version: args.p_price_version,
      estimated_input_tokens: args.p_estimated_input_tokens, maximum_output_tokens: args.p_maximum_output_tokens, reserved_micro_usd: args.p_reservation_micro_usd });
    return Response.json(holds.get(id));
  }
  if (name === 'rpc/settle_xroga_provider_budget') return Response.json({ ...holds.get(String(args.p_reservation_id)), status: 'settled', settled_micro_usd: args.p_actual_micro_usd, provider_request_id: String(args.p_provider_request_id).trim() || null,
    actual_input_tokens: args.p_actual_input_tokens, cached_input_tokens: args.p_cached_input_tokens, output_tokens: args.p_output_tokens, reasoning_tokens: args.p_reasoning_tokens, tool_calls: args.p_tool_calls, search_calls: args.p_search_calls });
  if (name === 'rpc/record_ai_usage_atomic') return Response.json({ userId: args.p_user_id, receiptId: args.p_receipt_id, modelId: args.p_model_id, poolRole: args.p_pool_role, inputTokens: args.p_input, outputTokens: args.p_output,
    costUsd: args.p_cost_usd, replayed: false, ledgerId: '1', period: `${new Date().toISOString().slice(0, 7)}-01`, usage: { user_id: args.p_user_id } });
  if (name === 'rpc/xroga_beat_chat_turn') return Response.json(false);
  return Response.json(String(new Headers(init?.headers).get('accept')).includes('vnd.pgrst.object') ? null : []);
}
/** Trips the answer waited for one after another: a trip that starts while another is under way costs nothing extra. */
function chain(from: number, to: number): string[] {
  const names: string[] = [];
  let until = 0;
  for (const trip of trips.filter((one) => one.from >= from && one.to <= to && !one.name.includes('chat_turn')).sort((a, b) => a.from - b.from)) {
    if (trip.from >= until - 2) { names.push(trip.name); until = trip.to; } else names[names.length - 1] += ` + ${trip.name}`;
  }
  return names;
}

const { default: express } = await import('express');
const { default: progress } = await import('../../backend/src/routes/phase1ChatProgress.js');
const { default: chat } = await import('../../backend/src/routes/phase1.js');
const { createTenantContext } = await import('../../backend/src/security/tenantContext.js');
const { goalContractSchema } = await import('../../backend/src/ai/universal/goalContract.js');
const userId = '11111111-1111-4111-8111-111111111111';
const app = express();
app.use(express.json({ limit: '24mb' }));
app.use((req, _res, next) => { Object.assign(req, { userId, tenantContext: createTenantContext({ userId, via: 'local_jwt' }) }); next(); });
app.use(progress, chat);
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const { port } = server.address() as { port: number };
const goalContract = goalContractSchema.parse({ version: '1.0', goal: 'Explain compound interest', desiredOutcome: 'A clear explanation', semanticIntent: 'ANSWER', requiredCapabilities: ['conversation.respond'], confidence: 0.95 });

const info = console.info;
console.info = () => {};
let before: string[] = [], after: string[] = [];
const took = { beforeModel: [] as number[], firstWords: [] as number[], afterLast: [] as number[] };
for (let turn = -3; turn < turns; turn += 1) {
  provider.calls = 0;
  trips.length = 0;
  const started = performance.now();
  const res = await real(`http://127.0.0.1:${port}/chat`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'text/event-stream', 'x-xroga-turn': `measure-${turn + 100}` }, body: JSON.stringify({ message: 'Explain compound interest', goalContract }) });
  let text = '', first = 0;
  const decoder = new TextDecoder();
  for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) { text += decoder.decode(part, { stream: true }); if (!first && text.includes('event: partial')) first = performance.now(); }
  const ended = performance.now();
  if (!/event: result\ndata: \{"status":200/.test(text) || !first) { console.error(text.slice(-1_500), trips.map((trip) => trip.name)); throw new Error('The measured turn did not answer.'); }
  // The first turns load code and are not counted.
  if (turn < 0) continue;
  if (provider.calls !== 1) throw new Error(`Expected one model call, saw ${provider.calls}.`);
  before = chain(started, provider.asked);
  after = chain(provider.last, ended);
  took.beforeModel.push(provider.asked - started);
  took.firstWords.push(first - provider.first);
  took.afterLast.push(ended - provider.last);
}
console.info = info;
const at = (values: number[], part: number) => Number([...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * part))]!.toFixed(1));
const row = (values: number[]) => ({ median_ms: at(values, 0.5), p95_ms: at(values, 0.95) });
console.log(JSON.stringify({ kind: 'OFFLINE_XROGA_OVERHEAD_NOT_LIVE_SPEED', turns, request_to_model_call: row(took.beforeModel), model_first_word_to_reader: row(took.firstWords), model_last_word_to_finished_reply: row(took.afterLast), database_ms_each: DATABASE_MS, database_trips_before_model: before, database_trips_after_model: after, otherHostsTried: [...provider.other] }, null, 2));
server.closeAllConnections();
server.close();
process.exit(0);
