import { runawayGuard } from './runaway.js';
import { partialReporter } from './progressChannel.js';
import { currentStopSignal } from './stopSignal.js';
import { traceMark } from './turnTrace.js';
import OpenAI, {type ClientOptions} from 'openai';
import { isDeepStrictEqual } from 'node:util';
import { getSecret } from '../config/envSecrets.js';
import {
  MODELS,
  ACTIVE_MODEL_IDS,
  EXECUTABLE_MODEL_IDS,
  assertActiveModelId,
  modelConfigurationIssues,
  resolveModelSpec,
  type ModelId,
} from './models.js';
import { recordModelExecution } from './providerRuntime.js';
import { ProviderPolicyError, requiredCodingTransport, assertModelProviderDestination, assertModelEnabled } from './providerPolicy.js';
import {containsCredentialSecretText} from '../security/egress/dataClassification.js';
import {publicHttpsUrl} from '../security/egress/urlPolicy.js';
import {requireModelSdkAdmission,modelAdmissionDenied,MODEL_REDIRECT_AFTER_DISPATCH,admittedModelReservation} from './modelSdkAdmission.js';
import {noteProviderSuccess,noteProviderThrottle,waitForProviderCapacity} from './providerPacing.js';
import {DEFAULT_BUILDER_BUDGET} from './builderAttempt.js';
import { CompletionDiagnostics, requirePublicCompletion } from './completionDiagnostics.js';
import { PostCompletionAccountingError } from './postCompletionAccounting.js';
import type { PresentationResponseFormat } from './responsePresentation.js';
import { validateZurelayRequest, verifyZurelayResponse, zurelayStreamUsageVerified } from './zurelayWire.js';

/** Our own mark between this file's reader and its transport: late words are put in order here. It never leaves the server. */
export const PUTS_IN_ORDER = 'x-xroga-puts-in-order';

// No compatibility retry can replay a possibly charged request.
const withProviderTemperature = <T>(temperature: number | undefined, execute: (value: number | undefined) => Promise<T>) => execute(temperature);

// The canonical attempt owns the generation deadline. Neither SDK nor fetch
// should cancel a buffered answer before that deadline has elapsed.
export const MODEL_PROVIDER_TIMEOUT_MS = 310_000;

export type ContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string; detail?: 'auto' | 'low' | 'high' } };

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | ContentPart[];
}

export interface ChatResult {
  providerCostMicroUsd?: number;
  text: string;
  /**
   * Why the model stopped. `length` means the reply was cut at the token ceiling.
   *
   * Discarded until now, and its absence was actively misleading: a truncated reply and a
   * malformed one both parse to nothing, so a JSON payload cut mid-string was reported as
   * the model producing unusable output. Observed in production — two DeepSeek models were
   * recorded as returning "no parsable files" for a whole-project generation that had
   * almost certainly hit the ceiling. Those two failures need opposite responses: raise the
   * budget or split the work, versus fix the prompt.
   */
  finishReason?: string | null;
  modelId: ModelId;
  apiModel: string;
  provider: string;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens?: number;
  reasoningTokens?: number;
  totalTokens: number;
  providerRequestId?: string;
}

interface ResolvedEndpoint {
  apiKey: string;
  baseUrl: string;
  apiModel: string;
  provider: string;
  defaultHeaders?: Record<string, string>;
}
const transportReceipts = new WeakMap<object, {requestId:string;model:string}>();
export function modelTransportReceipt(endpoint: ResolvedEndpoint): {requestId:string;model:string} {
  const receipt=transportReceipts.get(endpoint);
  if (!receipt || receipt.model !== endpoint.apiModel) throw Object.assign(new Error('Provider receipt is unavailable.'), {code:'POST_COMPLETION_ACCOUNTING_UNCERTAIN',retryable:false});
  return {...receipt};
}

export type ReasoningMode = 'default' | 'none' | 'high' | 'max';

/** A request that names no mode is an ordinary task: it thinks at `none`, never at the provider's own default (which is high).
 * `'default'` stays available to a caller that really means the provider default. See reasoningPolicy.ts for how a task moves up. */
export function taskReasoningMode(mode?: ReasoningMode): ReasoningMode { return mode ?? 'none'; }

/** Documented Zurelay DeepSeek modes: `none` for compact output, `high` written explicitly for building so a
 * changed provider default cannot lower it. Sonnet cannot disable thinking with `none`, so neither is sent for it. */
export function providerReasoningControls(
  provider: string,
  mode: ReasoningMode = 'default',
  modelId?: ModelId,
): Record<string, unknown> {
  // `reasoning_effort: 'none'` makes Zurelay hold the request for 40 s or more (measured 2026-12-11, repeatedly), while turning
  // thinking off with `thinking: {type: 'disabled'}` answers normally with no reasoning tokens. Same meaning, so that is what is sent.
  const operatorModel=modelId==='deepseek_v4_1_flash_1017'||modelId==='deepseek_v4_1_flash_1214';
  if(provider==='zurelay' && mode==='none' && operatorModel)return {thinking:{type:'disabled'}};
  // Zurelay documents none, high and max; `max` is for work that genuinely needs the most thinking.
  if(provider==='zurelay' && (mode==='high'||mode==='max') && operatorModel)return {reasoning_effort:mode};
  return {};
}

export function providerPriceControls(modelId: ModelId, provider: string): Record<string, unknown> {
  return {};
}

/** Verify controls on the serialized request before any provider bytes leave. */
export function assertProviderControls(wireBody: string, modelId: ModelId, provider: string, mode?: ReasoningMode): void {
  const wire = JSON.parse(wireBody) as Record<string, unknown>;
  const expected = { ...providerPriceControls(modelId, provider), ...providerReasoningControls(provider, mode,modelId) };
  for (const [key, value] of Object.entries(expected)) if (!isDeepStrictEqual(wire[key], value)) modelAdmissionDenied();
}

/**
 * On some days the provider starts replies with a character nobody sees, a zero-width space, which trim() keeps. The hand-on marker
 * was then no longer at the start of the reply, so the person was shown "[[more:apps]]" and nothing was done (live, 2026-12-24).
 */
const UNSEEN_START = /^[\s\u200B\u2060\uFEFF]+/;
export const cleanReply = (text: string): string => text.replace(UNSEEN_START, '').trimEnd();

export function requireNonEmptyModelText(text: string, modelId: ModelId): string {
  const normalized = cleanReply(text);
  if (normalized) return normalized;
  const error = new Error(`${modelId} returned an empty completion`) as Error & {
    code?: string;
  };
  error.code = 'EMPTY_PROVIDER_RESPONSE';
  throw error;
}

/**
 * The provider identifier to send.
 *
 * The env-var table that used to live here is gone: `models.ts` now owns `modelIdEnv` per
 * model, so the mapping cannot drift from the catalogue it describes. A model that is not
 * fully configured has no identifier to return, and saying so is the honest answer —
 * `resolveEndpoint` below turns it into a refusal rather than a call to an empty model name.
 */
export function configuredApiModel(modelId: ModelId): string | null {
  return resolveModelSpec(modelId)?.apiModel ?? null;
}

export class ModelNotConfiguredError extends Error {
  readonly code = 'MODEL_NOT_CONFIGURED' as const;
  constructor(message: string) {
    super(message);
    this.name = 'ModelNotConfiguredError';
  }
}

export function resolveEndpoint(modelId: ModelId, credentialOverride?: string): ResolvedEndpoint {
  assertActiveModelId(modelId);
  assertModelEnabled(modelId);
  const def = MODELS[modelId];

  // §7's transport binding, enforced rather than described.
  //
  // `providerPolicy` has always named the transport each coding model must use, and until
  // now nothing consulted it: `requiredCodingTransport` had no caller outside its own test,
  // so the binding held only because `MODELS` happened to agree with it. Editing one
  // `provider` field in the registry was enough to send a coding model's prompts — a user's
  // proprietary source — to a different vendor under a different key, silently and with no
  // test failing.
  //
  // Checked here because this is the single point where a model id becomes a destination
  // and a credential. A check at any routing site above would leave this one reachable.
  const requiredTransport = requiredCodingTransport(modelId);
  if (requiredTransport && def.provider !== requiredTransport) {
    throw new ProviderPolicyError(
      `${modelId} must reach its provider over ${requiredTransport}, but the model registry ` +
        `resolves it to ${def.provider}. Refusing the call: routing a coding model through an ` +
        'unapproved transport would send prompts and source code to a vendor the policy does ' +
        'not permit for that model.',
    );
  }

  assertModelProviderDestination(def.provider,def.baseUrl,def.secretKey);

  // Configuration is checked *after* the transport policy, deliberately.
  //
  // A model can be both misconfigured and mis-transported. If the configuration guard ran
  // first, that model would report "not configured" and the transport violation would never
  // be reached — a security invariant silently skipped because of an unrelated operational
  // gap. The policy check needs only the registry's `provider` field, so it can and should
  // run unconditionally.
  const spec = resolveModelSpec(modelId);
  if (!spec) {
    const issues = modelConfigurationIssues(modelId).join(', ');
    throw new ModelNotConfiguredError(
      `${modelId} is registered but not configured (${issues}). ` +
        'Supply the operator configuration for it, or route to a configured model.',
    );
  }
  const apiModel = spec.apiModel;

  const apiKey = credentialOverride?.trim() || getSecret(def.secretKey);
  if (!apiKey) {
    throw new Error(`${def.secretKey} is not configured on the server`);
  }
  return {
    apiKey,
    baseUrl: def.baseUrl,
    apiModel,
    provider: def.provider,
  };
}

/**
 * Numbers and field names only (no prompt, no reasoning text): shows whether the provider's prefix cache is being hit and how a
 * call ended. DeepSeek reports cache use as `prompt_cache_hit_tokens`; OpenAI-style gateways as `prompt_tokens_details.cached_tokens`.
 * Both are logged, with the names of every usage field the provider returned, so a field Xroga does not read cannot hide.
 */
function logModelUsage(result: ChatResult, usage: unknown): void {
  const raw = (usage && typeof usage === 'object' ? usage : {}) as Record<string, unknown>;
  const details = raw.prompt_tokens_details && typeof raw.prompt_tokens_details === 'object' ? raw.prompt_tokens_details as Record<string, unknown> : {};
  const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);
  console.info('[model-usage]', JSON.stringify({
    requestId: result.providerRequestId, model: result.apiModel, inputTokens: result.inputTokens, cachedInputTokens: result.cachedInputTokens,
    outputTokens: result.outputTokens, reasoningTokens: result.reasoningTokens, finish: result.finishReason,
    deepseekCacheHit: count(raw.prompt_cache_hit_tokens), deepseekCacheMiss: count(raw.prompt_cache_miss_tokens),
    usageFields: Object.keys(raw).sort(), promptDetailFields: Object.keys(details).sort(),
  }));
}
/**
 * A request that left and was then stopped, dropped or timed out before the provider answered at all (the wait for the first
 * byte is 10 to 20 seconds) has no receipt. Without one the whole reservation, sized for the longest possible answer, was held
 * for ever as "unknown". It is charged like a cut reply instead (owner decision 2026-12-15): for what was sent, with nothing
 * received. A refusal the provider itself answered (it has an HTTP status) is classified and handled as before. A request that
 * never left is marked, and costs nothing.
 */
export function withSentEstimate<E>(error: E, sent: boolean, modelId: ModelId, messages: unknown, generatedFor?: { sinceMs: number; maxTokens: number }): E {
  if (!(error instanceof Error) || (error as { xrogaStreamed?: unknown }).xrogaStreamed) return error;
  if (!sent) return Object.assign(error, { xrogaUnsent: true as const });
  if ((error as { status?: unknown }).status !== undefined) return error;
  // A reply that arrives whole shows nothing until it is finished, so none seen does not mean none written: what the provider
  // may have generated while the request was out is estimated at the speed measured for it (about 100 tokens a second), up
  // to the most the call could write. A streamed reply shows its pieces as they come, so nothing arriving means nothing written.
  const outputTokens = generatedFor ? Math.min(generatedFor.maxTokens, Math.max(0, Math.floor(generatedFor.sinceMs / 1000 * GENERATION_TOKENS_PER_SECOND))) : 0;
  return Object.assign(error, { xrogaStreamed: { modelId, inputTokens: Math.ceil(JSON.stringify(messages).length / 4), outputTokens, requestId: null } });
}

const GENERATION_TOKENS_PER_SECOND = 100;

/**
 * Restarts the silence timer on every chunk of the provider's body and stops it when the body ends or is cancelled.
 * Status and headers are kept. A response without a body has nothing left to wait for.
 */
export function watchSilence(response: Response, alive: () => void, done: () => void): Response {
  if (!response.body || [101, 204, 205, 304].includes(response.status)) { done(); return response; }
  alive();
  const transformer = {
    transform(chunk: Uint8Array, controller: TransformStreamDefaultController<Uint8Array>) { alive(); controller.enqueue(chunk); },
    flush() { done(); },
    cancel() { done(); },
  };
  const body = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>(transformer));
  return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
}

/**
 * The longest any one model call may run. No real reply comes near it (the longest task limit is 55 minutes); it ends a
 * connection that only sends keep-alives, and keeps every live call well inside STALE_HOLD_MS.
 */
export const LONGEST_MODEL_CALL_MS = 60 * 60_000;

/**
 * Ends a call after `silentMs` without a byte, or after `longestMs` in all. The silence limit restarts with every
 * `arm`, so a reply still being written is not cut off part way; the overall one never restarts.
 */
export function callWatchdog(silentMs: number, longestMs = LONGEST_MODEL_CALL_MS): { signal: AbortSignal; arm(): void; disarm(): void } {
  const control = new AbortController();
  const end = (message: string) => control.abort(new DOMException(message, 'TimeoutError'));
  let silence: ReturnType<typeof setTimeout> | undefined;
  const longest = setTimeout(() => end(`Model provider was still sending after ${Math.round(longestMs / 60_000)} minutes`), longestMs);
  longest.unref?.();
  return {
    signal: control.signal,
    arm() {
      clearTimeout(silence);
      if (silentMs <= 0) return;
      silence = setTimeout(() => end(`Model provider sent nothing for ${Math.round(silentMs / 1000)}s`), silentMs);
      silence.unref?.();
    },
    disarm() { clearTimeout(silence); clearTimeout(longest); },
  };
}

export function createModelProviderClient(endpoint: ResolvedEndpoint,beforeDispatch?:(wireBody:string)=>Promise<void>,reservationGuard=beforeDispatch,
  onTiming?: (phase: 'queue' | 'provider_headers', elapsedMs: number) => void, totalTimeoutMs = MODEL_PROVIDER_TIMEOUT_MS): OpenAI {
  publicHttpsUrl(endpoint.baseUrl);
  assertModelProviderDestination(endpoint.provider,endpoint.baseUrl);
  // The SDK wraps thrown fetch errors as retryable connection failures. Return
  // its normal nonretryable error protocol for a local transport denial.
  const deniedResponse=(code:'MODEL_DESTINATION_DENIED'|'MODEL_DISPATCH_BINDING_DENIED',dispatched=false)=>Response.json(
    {error:{message:'Local model transport denied before provider continuation.',code,...(dispatched?{type:MODEL_REDIRECT_AFTER_DISPATCH}:{})}},
    {status:400,headers:{'x-should-retry':'false'}}) as unknown as Awaited<ReturnType<NonNullable<ClientOptions['fetch']>>>;
  return new OpenAI({
    apiKey: endpoint.apiKey,
    baseURL: endpoint.baseUrl,
    timeout: MODEL_PROVIDER_TIMEOUT_MS,
    maxRetries: 0,
    defaultHeaders: { ...endpoint.defaultHeaders, 'x-zurelay-fallback': 'off' },
    fetch:async (input,init)=>{
      const url=new URL(typeof input==='string'?input:'url' in input?input.url:input.href);
      if(url.href!==endpoint.baseUrl+'/chat/completions'||init?.method?.toUpperCase()!=='POST'||typeof init.body!=='string')return deniedResponse('MODEL_DESTINATION_DENIED');
      // Recheck at every wire attempt, including SDK retries and clients created
      // before an operator disabled the provider. Never send those bytes first.
      try { assertModelProviderDestination(endpoint.provider,endpoint.baseUrl); }
      catch { return deniedResponse('MODEL_DESTINATION_DENIED'); }
      // The person pressed Stop: no new call leaves (answered as a local refusal, so nothing is counted as sent),
      // and one already on the wire is ended below.
      const stopped=currentStopSignal();
      if(stopped?.aborted)return deniedResponse('MODEL_DISPATCH_BINDING_DENIED');
      const queuedAt = performance.now();
      traceMark('model_queued');
      // No spacing and no per-user cap. The only wait is a pause the provider itself asked for with a 429.
      await waitForProviderCapacity(stopped&&init.signal?AbortSignal.any([init.signal as AbortSignal,stopped]):(init.signal as AbortSignal|undefined)??stopped);
      onTiming?.('queue', performance.now() - queuedAt);
      try {
        if (!beforeDispatch) modelAdmissionDenied();
        validateZurelayRequest(JSON.parse(init.body), endpoint.apiModel);
        await beforeDispatch(init.body);
        if(stopped?.aborted)throw Error('Stopped before dispatch');
      }
      catch {
        // Let the SDK preserve the local policy code, rather than wrapping a
        // thrown fetch error as a retryable/uncertain provider connection error.
        return deniedResponse('MODEL_DISPATCH_BINDING_DENIED');
      }
      const headers = new Headers(init.headers as Record<string, string>);
      headers.set('x-zurelay-fallback', 'off');
      const putsInOrder = headers.has(PUTS_IN_ORDER);
      headers.delete(PUTS_IN_ORDER);
      let response:Response;
      const providerStarted = performance.now();
      traceMark('model_sent');
      // The limit counts silence, not total time: it restarts whenever the provider sends a byte. 0: the caller watches itself.
      const {signal:watchdog,arm,disarm}=callWatchdog(totalTimeoutMs);
      arm();
      const signal=AbortSignal.any([...(init.signal?[init.signal as AbortSignal]:[]),watchdog,...(stopped?[stopped]:[])]);
      // A 429 is the provider declining before it does any work, so it is safe to ask again once it says when. The request
      // keeps waiting for the provider's own signal until it succeeds, the caller cancels, or nothing was heard for the whole limit.
      try{for(;;){
        response=await globalThis.fetch(url,{method:'POST',body:init.body,headers,signal,redirect:'manual'});
        if(response.status!==429)break;
        noteProviderThrottle(response.headers.get('retry-after'));
        await response.body?.cancel().catch(()=>undefined);
        await waitForProviderCapacity(signal);
      }}catch(error){disarm();throw error;}
      response=watchSilence(response,arm,disarm);
      onTiming?.('provider_headers', performance.now() - providerStarted);
      traceMark('model_headers');
      if(response.ok)noteProviderSuccess();
      if(response.redirected||(response.status>=300&&response.status<400)){
        await response.body?.cancel().catch(()=>undefined);
        return deniedResponse('MODEL_DESTINATION_DENIED',true);
      }
      // SDK v4's Node typings require node-fetch-only convenience methods, but
      // its chat JSON/SSE parser consumes the standard Response surface. Keep
      // this Node22 interoperability cast at the transport boundary and test
      // both actual SDK parsers, rather than invent those methods or metadata.
      try {
        const verified = await verifyZurelayResponse(response, endpoint.apiModel, JSON.parse(init.body).stream === true, putsInOrder);
        if (verified.ok) {
          const requestId=verified.headers.get('x-request-id')!;
          if (containsCredentialSecretText(requestId) || (endpoint.apiKey.length >= 8 && requestId.includes(endpoint.apiKey))) throw Error('Invalid trace');
          transportReceipts.set(endpoint,{requestId,model:endpoint.apiModel});
          // Safe evidence per provider call: no key, no prompt, no reasoning. `model` is the response header that verifyZurelayResponse already required to equal the pinned model.
          console.info('[model-timing]',JSON.stringify({requestId,model:verified.headers.get('x-zurelay-model'),provider:endpoint.provider,waitMs:Math.round(providerStarted-queuedAt),headersMs:Math.round(performance.now()-providerStarted)}));
        }
        return verified as unknown as Awaited<ReturnType<NonNullable<ClientOptions['fetch']>>>;
      } catch {
        await response.body?.cancel().catch(() => undefined);
        return deniedResponse('MODEL_DESTINATION_DENIED', true);
      }
    },
  });
}

/** Shared by ordinary completion and the canonical SoftwareAgent SDK boundary.
 * Tool arguments/descriptions are data too. This issues no authority or budget. */
export function snapshotModelEgressPayload<T>(value:T,credential:string):T{
  const invalid=()=>Object.assign(Error('Model payload structure limit exceeded.'),{status:400,code:'MODEL_PAYLOAD_INVALID'});
  let snapshot:T;try{snapshot=structuredClone(value);}catch{throw invalid();}
  const pending:Array<{value:unknown;exit:boolean}>=[{value:snapshot,exit:false}],active=new Set<object>();let nodes=0;
  while(pending.length){
    const step=pending.pop()!,item=step.value;
    if(step.exit){active.delete(item as object);continue;}
    if(++nodes>100_000)throw invalid();
    if(typeof item==='string'){
      if(containsCredentialSecretText(item)||(credential.length>=8&&item.includes(credential)))throw Object.assign(Error('Model payload denied by credential egress policy.'),{status:400,code:'MODEL_CREDENTIAL_EGRESS_DENIED'});
    }else if(item&&typeof item==='object'){
      if(active.has(item))throw invalid();active.add(item);pending.push({value:item,exit:true});
      for(const [key,child] of Object.entries(item)){
        if(pending.length>=99_999)throw invalid();
        pending.push({value:key,exit:false},{value:child,exit:false});
      }
    }
  }
  return snapshot;
}

function contentTokenEstimate(content: string | ContentPart[]): number {
  if (typeof content === 'string') return estimateTokens(content);
  let n = 0;
  for (const part of content) {
    if (part.type === 'text') n += estimateTokens(part.text);
    // Rough vision token budget per image
    if (part.type === 'image_url') n += 1200;
  }
  return Math.max(1, n);
}

export async function chatCompletion(
  modelId: ModelId,
  messages: ChatMessage[],
  opts: {
    maxTokens?: number;
    temperature?: number;
    json?: boolean;
    responseFormat?: PresentationResponseFormat;
    /** Provider-specific reasoning control for compact structured workloads. */
    reasoningMode?: ReasoningMode;
    signal?: AbortSignal;
    /** Single-response transport only: visible text is released through the admission gate after the receipt is verified. */
    publishAfterVerification?: (text: string) => void;
    credentialOverride?: string;
    beforeDispatch?: (wireBody:string)=>Promise<void>;
  } = {},
): Promise<ChatResult> {
  const started = Date.now();
  opts={...opts,...(opts.responseFormat ? {responseFormat:structuredClone(opts.responseFormat)} : {})};
  try {
    const admission=requireModelSdkAdmission(opts.beforeDispatch,modelId,opts.credentialOverride);
    const checkCancellation=()=>{if(opts.signal?.aborted)throw Object.assign(Error('Build cancelled'),{name:'AbortError',code:'BUILD_CANCELLED'});};
    checkCancellation();
    const endpoint = resolveEndpoint(modelId, opts.credentialOverride);
    const responseFormat = opts.responseFormat
      ? process.env.ZURELAY_JSON_SCHEMA_VERIFIED === '1' ? opts.responseFormat : { type: 'json_object' as const }
      : opts.json ? { type: 'json_object' as const } : undefined;
    messages=snapshotModelEgressPayload(messages,endpoint.apiKey);
    let requestSent=false;
    let sentAt=0;
    const client = createModelProviderClient(endpoint,async wire=>{
      checkCancellation();
      const current=resolveEndpoint(modelId,opts.credentialOverride);
      if(current.apiKey!==endpoint.apiKey||current.baseUrl!==endpoint.baseUrl||current.apiModel!==endpoint.apiModel||current.provider!==endpoint.provider)modelAdmissionDenied();
      assertProviderControls(wire,modelId,endpoint.provider,taskReasoningMode(opts.reasoningMode));
      if(!isDeepStrictEqual(JSON.parse(wire).response_format,responseFormat))modelAdmissionDenied();
      await opts.beforeDispatch!(wire);checkCancellation();
      requestSent=true;
      sentAt=Date.now();
    },opts.beforeDispatch,undefined,opts.signal?0:undefined);
    let completion;
    try {
    completion = await withProviderTemperature(modelId === 'claude_sonnet_5_5' ? undefined : opts.temperature ?? 0.4, (temperature) =>
      client.chat.completions.create(
        {
          model: endpoint.apiModel,
          messages: messages as OpenAI.Chat.ChatCompletionMessageParam[],
          max_tokens: opts.maxTokens ?? 393_216,
          ...(temperature === undefined ? {} : { temperature }),
          ...providerReasoningControls(endpoint.provider, taskReasoningMode(opts.reasoningMode),modelId),
          ...providerPriceControls(modelId, endpoint.provider),
          ...(responseFormat ? { response_format: responseFormat } : {}),
        },
        opts.signal ? { signal: opts.signal } : undefined,
      ),
    );
    } catch (error) { throw withSentEstimate(error, requestSent, modelId, messages, { sinceMs: Date.now() - sentAt, maxTokens: opts.maxTokens ?? 393_216 }); }
    const diagnostics = new CompletionDiagnostics();
    diagnostics.observe(completion, false);
    const usage = completion.usage;
    if (!usage) throw new PostCompletionAccountingError();
    const text = cleanReply(completion.choices[0]?.message?.content ?? '');
    const result:ChatResult = {
      text,
      finishReason: completion.choices[0]?.finish_reason ?? null,
      modelId,
      apiModel: endpoint.apiModel,
      provider: endpoint.provider,
      inputTokens: usage.prompt_tokens,
      outputTokens: usage.completion_tokens,
      totalTokens: usage.prompt_tokens + usage.completion_tokens,
      cachedInputTokens: usage.prompt_tokens_details?.cached_tokens ?? 0,
      reasoningTokens: usage.completion_tokens_details?.reasoning_tokens ?? 0,
      providerRequestId: modelTransportReceipt(endpoint).requestId,
    };
    logModelUsage(result, usage);
    // A verified receipt can carry reasoning usage without any publishable text.
    requirePublicCompletion(text, modelId, diagnostics, error => admission.recordEmptyCompletion(result, error, checkCancellation));
    admission.complete(result,()=>opts.publishAfterVerification?.(text),checkCancellation);
    recordModelExecution(modelId, { ok: true, latencyMs: Date.now() - started });
    return Object.freeze(result);
  } catch (error) {
    recordModelExecution(modelId, { ok: false, latencyMs: Date.now() - started, error });
    throw error;
  }
}

/** The deadline must reflect the same transport selected for the request. */
export function completionResponseMode(modelId: ModelId): 'stream' | 'buffered' {
  return MODELS[modelId].provider === 'zurelay' && !zurelayStreamUsageVerified() ? 'buffered' : 'stream';
}

/**
 * The words of one streamed reply, in their right order. A short reply that the provider sends in one burst sometimes comes with its
 * end first: the last words, the stop mark, then the beginning (measured 2026-12-23: 9 of 254 short replies, none of the long ones).
 * Words after the stop mark were always the beginning, so they go in front. The first words are shown once the burst is through, a
 * moment later, so nobody sees the end of a sentence before its start.
 */
export function orderedReply(show?: (piece: string) => void) {
  let written = '', beginning = '', stopped = false, opened = false;
  let opening: ReturnType<typeof setImmediate> | undefined;
  const text = () => beginning + written;
  const open = () => { if (opened) return; opened = true; if (opening) clearImmediate(opening); if (text()) show?.(text()); };
  return {
    text,
    add(piece: string) {
      if (stopped) beginning += piece; else written += piece;
      if (!opened) opening ??= setImmediate(open);
      else if (!stopped) show?.(piece);
    },
    stop() { stopped = true; },
    /** No more words come: what is still waiting is shown. */
    end: open,
  };
}

export async function chatCompletionStream(
  modelId: ModelId,
  messages: ChatMessage[],
  opts: {
    maxTokens?: number;
    temperature?: number;
    onDelta?: (delta: string) => void;
    /** Display only: each provider piece as it arrives, for a draft shown while the answer is written. */
    onProviderDelta?: (delta: string) => void;
    /** Provider stream activity, including private reasoning chunks. */
    onActivity?: (answerCharacters?:number, reasoningCharacters?:number) => void;
    /** Called when a streamed request is about to leave: after any wait in the queue and after the guard allowed it. */
    onDispatch?: () => void;
    /** The longest the whole streamed reply may take, for a caller that also stops a silent one. */
    totalTimeoutMs?: number;
    /** Provider-specific reasoning control. Used only by direct-output workloads. */
    reasoningMode?: ReasoningMode;
    /** Ask the compatible endpoint to constrain the response to one JSON object. */
    json?: boolean;
    responseFormat?: PresentationResponseFormat;
    signal?: AbortSignal;
    credentialOverride?: string;
    beforeDispatch?: (wireBody:string)=>Promise<void>;
  } = {},
): Promise<ChatResult> {
  // Zurelay streams are not verified to carry a usage receipt (live finding 2026-11-05). Until ZURELAY_STREAM_USAGE_VERIFIED=1 the
  // answer is requested as one verified response; callers keep this contract, text arrives once after verification.
  if (completionResponseMode(modelId) === 'buffered') return chatCompletionSingleResponse(modelId, messages, opts);
  const started = Date.now();
  opts={...opts,...(opts.responseFormat ? {responseFormat:structuredClone(opts.responseFormat)} : {})};
  try {
    const admission=requireModelSdkAdmission(opts.beforeDispatch,modelId,opts.credentialOverride);
    const checkCancellation=()=>{if(opts.signal?.aborted)throw Object.assign(Error('Build cancelled'),{name:'AbortError',code:'BUILD_CANCELLED'});};
    checkCancellation();
    const endpoint = resolveEndpoint(modelId, opts.credentialOverride);
    const responseFormat = opts.responseFormat
      ? process.env.ZURELAY_JSON_SCHEMA_VERIFIED === '1' ? opts.responseFormat : { type: 'json_object' as const }
      : opts.json ? { type: 'json_object' as const } : undefined;
    messages=snapshotModelEgressPayload(messages,endpoint.apiKey);
    let requestSent=false;
    const client = createModelProviderClient(endpoint,async wire=>{
      checkCancellation();
      const current=resolveEndpoint(modelId,opts.credentialOverride);
      if(current.apiKey!==endpoint.apiKey||current.baseUrl!==endpoint.baseUrl||current.apiModel!==endpoint.apiModel||current.provider!==endpoint.provider)modelAdmissionDenied();
      assertProviderControls(wire,modelId,endpoint.provider,taskReasoningMode(opts.reasoningMode));
      if(!isDeepStrictEqual(JSON.parse(wire).response_format,responseFormat))modelAdmissionDenied();
      await opts.beforeDispatch!(wire);checkCancellation();
      requestSent=true;
      opts.onDispatch?.();
    },opts.beforeDispatch,undefined,opts.totalTimeoutMs);
    if (opts.signal?.aborted) {
      const err = new Error('Build cancelled') as Error & { code?: string };
      err.code = 'BUILD_CANCELLED';
      throw err;
    }
    // Sonnet accepts only its default temperature. Never retry a charged request.
    let stream;
    try {
    stream = await withProviderTemperature(modelId === 'claude_sonnet_5_5' ? undefined : opts.temperature ?? 0.4, (temperature) =>
      client.chat.completions.create(
        {
          model: endpoint.apiModel,
          messages: messages as OpenAI.Chat.ChatCompletionMessageParam[],
          max_tokens: opts.maxTokens ?? 393_216,
          ...(temperature === undefined ? {} : { temperature }),
          ...providerReasoningControls(endpoint.provider, taskReasoningMode(opts.reasoningMode),modelId),
          ...providerPriceControls(modelId, endpoint.provider),
          stream_options: { include_usage: true },
          ...(responseFormat ? { response_format: responseFormat } : {}),
          stream: true,
        } as OpenAI.Chat.ChatCompletionCreateParamsStreaming,
        { headers: { [PUTS_IN_ORDER]: '1' }, ...(opts.signal ? { signal: opts.signal } : {}) },
      ),
    );
    } catch (error) { throw withSentEstimate(error, requestSent, modelId, messages); }

    let text = '';
    // Readable answers only: a JSON-constrained reply is not something a person reads while it arrives.
    const showPartial = responseFormat ? undefined : partialReporter();
    let begun = false;
    const reply = orderedReply((given) => {
      const piece = begun ? given : given.replace(UNSEEN_START, '');
      if (!piece) return;
      begun = true;
      showPartial?.(piece);
      try { opts.onProviderDelta?.(piece); } catch { /* Display only. */ }
    });
    const diagnostics = new CompletionDiagnostics();
    const endless = runawayGuard(), circling = runawayGuard();
    let thought = '';
    let finishReason: string | null = null;
    let usage: OpenAI.Chat.Completions.ChatCompletionChunk['usage'];

    try {
    for await (const chunk of stream) {
      diagnostics.observe(chunk, true);
      if (opts.signal?.aborted) {
        const err = new Error('Build cancelled') as Error & { code?: string };
        err.code = 'BUILD_CANCELLED';
        throw err;
      }
      const choice = chunk.choices[0];
      const delta = choice?.delta?.content ?? '';
      const reasoningDelta = (choice?.delta as { reasoning_content?: unknown } | undefined)?.reasoning_content;
      // Reasoning-capable providers can spend tens of seconds streaming private
      // reasoning before answer content. That is live transport activity, so it must
      // cancel the silence deadline without becoming answer text or telemetry output.
      if (
        delta ||
        (typeof reasoningDelta === 'string' && reasoningDelta.length > 0) ||
        choice?.finish_reason ||
        chunk.usage
      ) {
        opts.onActivity?.(delta.length||undefined, typeof reasoningDelta === 'string' ? reasoningDelta.length || undefined : undefined);
        checkCancellation();
      }
      // Thinking that only goes in circles ends the same way: it is paid for and nothing comes of it.
      if (typeof reasoningDelta === 'string' && reasoningDelta) circling(thought += reasoningDelta);
      if (delta) {
        if(reply.text().length+delta.length>DEFAULT_BUILDER_BUDGET.maxOutputChars)throw Object.assign(Error('Provider exceeded the bounded output buffer'),{code:'BUILDER_OUTPUT_LIMIT'});
        if (!reply.text()) traceMark('model_first_text');
        reply.add(delta);
        endless(reply.text());
      }

      if (choice?.finish_reason) { finishReason = choice.finish_reason; reply.stop(); }
      if (chunk.usage) usage = chunk.usage;
    }
    reply.end();
    text = reply.text();
    // The SDK ends an aborted stream quietly instead of throwing, so a stopped reply looked like a finished one without its
    // receipt and its whole hold was kept. It is a cancelled call and is settled as one.
    if (opts.signal?.aborted && !finishReason && !usage) throw Object.assign(new Error('Build cancelled'), { code: 'BUILD_CANCELLED' });
    } catch (error) {
      console.warn('[model-stream-interrupted]', { modelId, ...diagnostics.receipt(), aborted: opts.signal?.aborted === true });
      // About four characters a token, for what was sent and what arrived.
      // Only a reply cut before it finished. A finished one without its receipt stays held, as before.
      if (diagnostics.chunks && !diagnostics.finishReason && error instanceof Error) Object.assign(error, { xrogaStreamed: { modelId,
        inputTokens: Math.ceil(JSON.stringify(messages).length / 4),
        outputTokens: Math.ceil((diagnostics.answerCharacters + diagnostics.reasoningCharacters) / 4),
        requestId: diagnostics.providerRequestId } });
      // Headers came and then nothing at all (seen 2026-12-22: silent for 55 s until we stopped it). It is the same case as no
      // answer at all, but fell between the two and held the longest possible answer for good. A refusal keeps its own handling.
      else if (!diagnostics.chunks) withSentEstimate(error, requestSent, modelId, messages);
      throw error;
    }

    if (!usage) throw new PostCompletionAccountingError();
    text = cleanReply(text);
    const result:ChatResult = {
      text,
      finishReason,
      modelId,
      apiModel: endpoint.apiModel,
      provider: endpoint.provider,
      inputTokens: usage.prompt_tokens,
      outputTokens: usage.completion_tokens,
      totalTokens: usage.prompt_tokens + usage.completion_tokens,
      cachedInputTokens: usage.prompt_tokens_details?.cached_tokens ?? 0,
      reasoningTokens: usage.completion_tokens_details?.reasoning_tokens ?? 0,
      providerRequestId: modelTransportReceipt(endpoint).requestId,
    };
    logModelUsage(result, usage);
    // Fewer characters than tokens written: part of the reply was lost on the way (seen 2026-12-24, twice, on replies held back
    // and sent in one burst). Counts and field names only, to find where the missing part went.
    if (text && text.length < result.outputTokens - (result.reasoningTokens ?? 0)) console.warn('[reply-shorter-than-billed]', JSON.stringify({ requestId: result.providerRequestId, characters: text.length, ...diagnostics.receipt() }));
    requirePublicCompletion(text, modelId, diagnostics, error => admission.recordEmptyCompletion(result, error, checkCancellation));
    admission.complete(result,()=>opts.onDelta?.(text),checkCancellation);
    recordModelExecution(modelId, { ok: true, latencyMs: Date.now() - started });
    return Object.freeze(result);
  } catch (error) {
    recordModelExecution(modelId, { ok: false, latencyMs: Date.now() - started, error });
    throw error;
  }
}

/**
 * Same contract as chatCompletionStream, but one request/one response. Usage is read and validated from the response
 * body by the Zurelay wire verifier BEFORE text is returned, so a missing or inconsistent receipt fails closed exactly as
 * before: the answer is not published, nothing is settled from an estimate, and the existing reservation hold stays for
 * reconciliation. Visible text is delivered once, after verification, mirroring the stream path's post-admission publish.
 */
export async function chatCompletionSingleResponse(
  modelId: ModelId,
  messages: ChatMessage[],
  opts: Parameters<typeof chatCompletionStream>[2] = {},
): Promise<ChatResult> {
  const { onActivity, onDelta, ...single } = opts;
  const result = await chatCompletion(modelId, messages, { ...single, publishAfterVerification: onDelta });
  onActivity?.(result.text.length || undefined);
  return result;
}

/** Build OpenAI-compatible multimodal user content (text + images). */
export function buildVisionUserContent(
  text: string,
  imageUrls: string[],
  detail: 'auto' | 'low' | 'high' = 'high',
): ContentPart[] {
  const parts: ContentPart[] = [{ type: 'text', text }];
  for (const url of imageUrls.slice(0, 25)) {
    parts.push({ type: 'image_url', image_url: { url, detail } });
  }
  return parts;
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export function estimateMessageTokens(messages: ChatMessage[]): number {
  return messages.reduce((sum, message) => sum + contentTokenEstimate(message.content), 0);
}

export function modelKeyStatus(): Record<string, boolean> {
  return {
    ZURELAY_API_KEY: Boolean(getSecret('ZURELAY_API_KEY')),
  };
}

/** Which transport each model will use with current env */
export function modelTransportStatus(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const id of EXECUTABLE_MODEL_IDS) {
    try {
      const ep = resolveEndpoint(id);
      out[id] = `${ep.provider}:${ep.apiModel}`;
    } catch {
      out[id] = 'unconfigured';
    }
  }
  return out;
}
