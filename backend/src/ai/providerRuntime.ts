import { assertActiveModelId, type ModelId } from './models.js';
import { isPostCompletionAccountingError } from './postCompletionAccounting.js';
import { TenantAccessError } from '../security/tenantErrors.js';
import { AuthorityError } from '../security/authority/enforce.js';
import { EgressDenied } from '../security/egress/egressPolicy.js';
import {
  providerHealthStore,
  stillConstraining,
  worthPersisting,
  type ProviderHealthStore,
} from './providerHealthStore.js';
import { RuntimeFailure } from './universal/runtimeFailure.js';

export type ProviderFailureKind =
  | 'authentication'
  | 'capacity'
  | 'rate_limit'
  | 'timeout'
  | 'context_limit'
  | 'invalid_model'
  | 'invalid_request'
  | 'unsupported'
  | 'cancelled'
  | 'transient'
  | 'unknown';

export interface NormalizedProviderError {
  kind: ProviderFailureKind;
  retryable: boolean;
  status?: number;
  code?: string;
  safeMessage: string;
}

export interface ModelRuntimeHealth {
  modelId: ModelId;
  status: 'unknown' | 'healthy' | 'degraded' | 'unavailable' | 'circuit_open';
  successes: number;
  failures: number;
  consecutiveFailures: number;
  recentFailureRate: number;
  validationSuccesses: number;
  validationFailures: number;
  validationSuccessRate: number;
  averageLatencyMs: number;
  lastCheckedAt?: string;
  lastSuccessAt?: string;
  lastFailureAt?: string;
  circuitOpenUntil?: string;
  lastFailureKind?: ProviderFailureKind;
}

interface MutableHealth extends ModelRuntimeHealth {
  totalLatencyMs: number;
}

const health = new Map<ModelId, MutableHealth>();

function initial(modelId: ModelId): MutableHealth {
  return {
    modelId,
    status: 'unknown',
    successes: 0,
    failures: 0,
    consecutiveFailures: 0,
    recentFailureRate: 0,
    validationSuccesses: 0,
    validationFailures: 0,
    validationSuccessRate: 0,
    averageLatencyMs: 0,
    totalLatencyMs: 0,
  };
}

function numberField(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function normalizeProviderError(error: unknown): NormalizedProviderError {
  const value = error as {
    message?: unknown;
    code?: unknown;
    status?: unknown;
    name?: unknown;
  };
  const message = typeof value?.message === 'string' ? value.message : 'Provider request failed';
  const lower = message.toLowerCase();
  const status = numberField(value?.status);
  const code = typeof value?.code === 'string' ? value.code : undefined;
  const namedAbort = value?.name === 'AbortError' || code === 'BUILD_CANCELLED';

  let kind: ProviderFailureKind = 'unknown';
  if (namedAbort) kind = 'cancelled';
  else if (
    code === 'PAID_PROVIDER_CAPACITY_UNAVAILABLE' ||
    code === 'OUT_OF_TOKENS' ||
    /monthly ai credit exhausted|unlocked ai capacity|ai capacity could not be reserved/.test(lower)
  ) kind = 'capacity';
  else if (status === 401 || status === 403 || /invalid (?:api )?key|unauthori[sz]ed|authentication/.test(lower)) kind = 'authentication';
  else if (status === 429 || /rate.?limit|too many requests/.test(lower)) kind = 'rate_limit';
  else if (/timeout|timed out|etimedout/.test(lower)) kind = 'timeout';
  else if (/context.{0,20}(?:length|window|limit)|maximum context|too many tokens/.test(lower)) kind = 'context_limit';
  else if (/model.{0,30}(?:not found|invalid|does not exist)|unknown model/.test(lower)) kind = 'invalid_model';
  else if (status === 400 || /malformed|invalid request|validation error/.test(lower)) kind = 'invalid_request';
  else if (status === 404 || /unsupported|not supported/.test(lower)) kind = 'unsupported';
  else if ((status && status >= 500) || /econnreset|econnrefused|temporar|overloaded|service unavailable/.test(lower)) kind = 'transient';

  const retryable = ['rate_limit', 'timeout', 'transient', 'unknown'].includes(kind);
  return {
    kind,
    retryable,
    status,
    code,
    safeMessage: `${kind.replace('_', ' ')} provider failure`,
  };
}

/** A different provider cannot authorize the same locally rejected request. */
export function isModelSecurityDenial(error:unknown):boolean{
  return error instanceof TenantAccessError || error instanceof AuthorityError || error instanceof EgressDenied
    || ['MODEL_DISPATCH_BINDING_DENIED','MODEL_CREDENTIAL_EGRESS_DENIED','MODEL_PAYLOAD_INVALID','MODEL_DESTINATION_DENIED','RUN_STATE_CONFLICT','PROVIDER_RESERVATION_DENIED',
      'SAFETY_BLOCKED','CAPABILITY_AUTH_REQUIRED','PROJECT_CONTEXT_MISMATCH']
    .includes((error as {code?:string})?.code??'');
}

/** Local admission and uncertain accounting cannot be repaired by another model. */
export function isTerminalModelFailure(error: unknown): boolean {
  return isModelSecurityDenial(error) || isPostCompletionAccountingError(error)
    || (error as {code?:string})?.code === 'MODEL_PUBLICATION_FAILED'
    || (error as {name?:string})?.name === 'AbortError'
    || (error as {code?:string})?.code === 'BUILD_CANCELLED'
    || (error as { code?: string })?.code === 'PAID_PROVIDER_CAPACITY_UNAVAILABLE'
    || (error instanceof RuntimeFailure && error.code === 'CAPABILITY_TEMPORARILY_UNAVAILABLE');
}

function recompute(entry: MutableHealth): void {
  const executions = entry.successes + entry.failures;
  const validations = entry.validationSuccesses + entry.validationFailures;
  entry.recentFailureRate = executions ? entry.failures / executions : 0;
  entry.validationSuccessRate = validations ? entry.validationSuccesses / validations : 0;
  entry.averageLatencyMs = entry.successes ? Math.round(entry.totalLatencyMs / entry.successes) : 0;
}

export function recordModelExecution(
  modelId: ModelId,
  result: { ok: boolean; latencyMs: number; error?: unknown },
  now = Date.now(),
): ModelRuntimeHealth {
  // A deterministic pre-dispatch rejection says nothing about provider health.
  // Untrusted prompt content must not open a shared provider circuit.
  if(!result.ok&&isModelSecurityDenial(result.error))return {...(health.get(modelId)??initial(modelId))};
  // Health is shared by every user. A failure that belongs to one request says nothing about the provider: a user pressing
  // Stop, one account out of credit, one prompt too long or one malformed request must not close the route for everybody.
  if(!result.ok){
    const own=normalizeProviderError(result.error).kind;
    if(own==='cancelled'||own==='capacity'||own==='context_limit'||own==='invalid_request')return {...(health.get(modelId)??initial(modelId))};
  }
  const entry = health.get(modelId) ?? initial(modelId);
  // Captured before mutation so `worthPersisting` can compare states rather than guess.
  const before: ModelRuntimeHealth | undefined = health.has(modelId) ? { ...entry } : undefined;
  entry.lastCheckedAt = new Date(now).toISOString();
  if (result.ok) {
    entry.successes += 1;
    entry.consecutiveFailures = 0;
    entry.totalLatencyMs += Math.max(0, result.latencyMs);
    entry.lastSuccessAt = entry.lastCheckedAt;
    entry.status = 'healthy';
    entry.circuitOpenUntil = undefined;
    entry.lastFailureKind = undefined;
  } else {
    const normalized = normalizeProviderError(result.error);
    entry.failures += 1;
    entry.consecutiveFailures += 1;
    entry.lastFailureAt = entry.lastCheckedAt;
    entry.lastFailureKind = normalized.kind;
    const threshold = Math.max(1, Number(process.env.XROGA_CIRCUIT_FAILURE_THRESHOLD) || 3);
    if (!normalized.retryable || entry.consecutiveFailures >= threshold) {
      const recoveryMs = Number(process.env.MODEL_CIRCUIT_RECOVERY_MS) || 60_000;
      entry.status = 'circuit_open';
      entry.circuitOpenUntil = new Date(now + recoveryMs).toISOString();
    } else {
      entry.status = 'degraded';
    }
  }
  recompute(entry);
  health.set(modelId, entry);
  // Fire-and-forget: a persistence failure must never fail a provider call that succeeded.
  // The in-memory map is the runtime source of truth; storage only carries state across a
  // restart, so losing a write costs durability, not correctness.
  if (worthPersisting(before, entry)) void persistHealth({ ...entry });
  return { ...entry };
}

export function recordModelValidation(modelId: ModelId, ok: boolean): ModelRuntimeHealth {
  const entry = health.get(modelId) ?? initial(modelId);
  if (ok) entry.validationSuccesses += 1;
  else entry.validationFailures += 1;
  recompute(entry);
  health.set(modelId, entry);
  return { ...entry };
}

export function getModelRuntimeHealth(
  modelId: ModelId,
  now = Date.now(),
): ModelRuntimeHealth {
  const entry = health.get(modelId) ?? initial(modelId);
  if (
    entry.status === 'circuit_open' &&
    entry.circuitOpenUntil &&
    new Date(entry.circuitOpenUntil).getTime() <= now
  ) {
    entry.status = 'degraded';
    entry.consecutiveFailures = 0;
    entry.circuitOpenUntil = undefined;
    health.set(modelId, entry);
  }
  return { ...entry };
}

export function resetModelRuntimeHealth(): void {
  health.clear();
  hydrated = false;
}

/**
 * Durable health, §15.
 *
 * The `Map` above is the runtime source of truth and stays synchronous, because
 * `getModelRuntimeHealth` is consulted before every provider call. These two functions
 * carry it across a process boundary and nothing more.
 */
let hydrated = false;
let store: ProviderHealthStore | null = null;

function activeStore(): ProviderHealthStore {
  store ??= providerHealthStore();
  return store;
}

/** Overrides the store, for tests and for callers that own their own persistence. */
export function setProviderHealthStore(next: ProviderHealthStore | null): void {
  store = next;
}

async function persistHealth(entry: ModelRuntimeHealth): Promise<void> {
  try {
    await activeStore().save(entry);
  } catch (error) {
    console.warn('[providerRuntime] health persist skipped:', (error as Error).message);
  }
}

/**
 * Restores health recorded before the process restarted.
 *
 * Call once at startup, before traffic. Records are merged only where nothing has been
 * observed live: an entry already present in this process reflects the current provider,
 * and a stored row from before the restart must never overwrite it.
 *
 * An expired circuit is dropped rather than restored. Reinstating a breaker whose cooling
 * period elapsed while the process was down would hold a recovered model out of rotation
 * for a second full period — durability doing harm.
 */
export async function hydrateProviderHealth(now = Date.now()): Promise<number> {
  if (hydrated) return 0;
  hydrated = true;
  let restored = 0;
  try {
    for (const record of await activeStore().load()) {
      if (health.has(record.modelId)) continue;
      if (!stillConstraining(record, now)) continue;
      const { restoredAt: _ignored, ...live } = record;
      health.set(record.modelId, {
        ...live,
        // Not persisted: it exists only to derive `averageLatencyMs`, which is. Rebuilding
        // it from the stored average keeps the mean stable as new samples arrive instead of
        // letting the first post-restart call define it.
        totalLatencyMs: live.averageLatencyMs * live.successes,
      });
      restored += 1;
    }
  } catch (error) {
    console.warn('[providerRuntime] health hydration skipped:', (error as Error).message);
  }
  return restored;
}

export async function executeWithProviderFallback<T>(input: {
  routes: ModelId[];
  execute: (modelId: ModelId, signal: AbortSignal) => Promise<T>;
  timeoutMs?: number;
  maximumAttemptsPerRoute?: number;
  /** Set false when `execute` already records the underlying provider request. */
  recordHealth?: boolean;
  signal?: AbortSignal;
  sleep?: (ms: number) => Promise<void>;
}): Promise<{ value: T; modelId: ModelId; failures: NormalizedProviderError[] }> {
  const failures: NormalizedProviderError[] = [];
  const sleep = input.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  // Another model or an unbounded replay cannot repair an uncertain request.
  for (const modelId of [...new Set(input.routes)].slice(0, 1)) {
    assertActiveModelId(modelId);
    if (getModelRuntimeHealth(modelId).status === 'circuit_open') continue;
    const attempts = 1;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      if (input.signal?.aborted) throw Object.assign(new Error('Provider request cancelled'), { name: 'AbortError' });
      const controller = new AbortController();
      const abort = () => controller.abort();
      input.signal?.addEventListener('abort', abort, { once: true });
      const timeout = setTimeout(() => controller.abort(), input.timeoutMs ?? 60_000);
      const started = Date.now();
      try {
        const value = await input.execute(modelId, controller.signal);
        if (input.recordHealth !== false) {
          recordModelExecution(modelId, { ok: true, latencyMs: Date.now() - started });
        }
        return { value, modelId, failures };
      } catch (error) {
        if((error as {code?:string})?.code==='MODEL_PUBLICATION_FAILED')throw error;
        if(((error as {name?:string})?.name==='AbortError'||(error as {code?:string})?.code==='BUILD_CANCELLED')
          &&!(controller.signal.aborted&&!input.signal?.aborted))throw error;
        if (isPostCompletionAccountingError(error)) throw error;
        if (error instanceof RuntimeFailure && error.code === 'CAPABILITY_TEMPORARILY_UNAVAILABLE') throw error;
        const normalized = controller.signal.aborted && !input.signal?.aborted
          ? normalizeProviderError(Object.assign(new Error('Provider request timed out'), { code: 'ETIMEDOUT' }))
          : normalizeProviderError(error);
        failures.push(normalized);
        // Local security denials apply to the request/account, not the health of
        // one provider. Another route must never launder a rejected credential
        // or payload through a different transport.
        if(isModelSecurityDenial(error)) {
          // Preserve the denial across outer planners and fallback wrappers.
          // Reclassifying it as provider availability authorizes another route.
          throw error;
        }

        /* Account capacity is shared by every model route. Walking fallbacks cannot
         * make capacity appear and only hides the actionable reason. */
        if (normalized.kind === 'capacity') {
          const value = error as { message?: unknown; nextUnlockAt?: unknown };
          const message =
            typeof value?.message === 'string' && value.message.trim()
              ? value.message.trim()
              : 'AI capacity is unavailable for this build right now.';

          throw new RuntimeFailure(
            'CAPABILITY_TEMPORARILY_UNAVAILABLE',
            message,
            {
              retryable: true,
              cause: error,
              details: {
                ...(typeof value?.nextUnlockAt === 'string'
                  ? { nextUnlockAt: value.nextUnlockAt }
                  : {}),
              },
            },
          );
        }

        if (input.recordHealth !== false) {
          recordModelExecution(modelId, { ok: false, latencyMs: Date.now() - started, error });
        }
        if (!normalized.retryable || normalized.kind === 'authentication' || normalized.kind === 'invalid_model' || normalized.kind === 'invalid_request' || attempt === attempts - 1) break;
        const delay = Math.min(5_000, 200 * 2 ** attempt) + Math.floor(Math.random() * 100);
        await sleep(delay);
      } finally {
        clearTimeout(timeout);
        input.signal?.removeEventListener('abort', abort);
      }
    }
  }
  const onlyTimeouts = failures.length > 0 && failures.every((failure) => failure.kind === 'timeout');
  throw new RuntimeFailure(
    'PROVIDER_UNAVAILABLE',
    onlyTimeouts ? 'Every compatible provider route timed out.' : 'Every compatible provider route failed.',
    {
      details: { failures: failures.map(({ kind, retryable, status, code }) => ({ kind, retryable, status, code })) },
    },
  );
}
