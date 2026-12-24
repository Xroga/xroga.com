import { z } from 'zod';

export const CAPABILITY_ID_PATTERN = /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/;
export type CapabilityId = string & { readonly __capabilityId: unique symbol };
export type AuthorityId = string & { readonly __authorityId: unique symbol };
export type CapabilityReadinessState =
  | 'READY'
  | 'AUTH_REQUIRED'
  | 'TEMPORARILY_UNAVAILABLE'
  | 'PROVIDER_UNAVAILABLE'
  | 'UNSUPPORTED';

export interface CapabilityReadiness {
  readonly id: string;
  readonly state: CapabilityReadinessState;
  readonly reason?: string;
}

export function capabilityId(value: string): CapabilityId {
  const normalized = value.trim().toLowerCase();
  if (!CAPABILITY_ID_PATTERN.test(normalized)) {
    throw new Error(`Invalid namespaced capability id: ${value}`);
  }
  return normalized as CapabilityId;
}

export interface CapabilityCostModel {
  readonly meterId: string;
  readonly estimateMicroUsd: (input: unknown) => number;
}

export interface CapabilityDescriptor {
  readonly id: CapabilityId;
  readonly version: string;
  readonly title: string;
  readonly description: string;
  readonly inputMediaTypes: readonly string[];
  readonly outputMediaTypes: readonly string[];
  readonly effects: readonly ('read' | 'compute' | 'write' | 'external')[];
  readonly requiredAuthorities: readonly AuthorityId[];
  readonly risk: 'low' | 'medium' | 'high';
  readonly health: () => 'available' | 'degraded' | 'unavailable';
  readonly cost: CapabilityCostModel;
  readonly validateInput: (input: unknown) => boolean;
  readonly validateOutput: (output: unknown) => boolean;
  readonly execute: (input: unknown, context: CapabilityExecutionContext) => Promise<unknown>;
  /**
   * Light discovery metadata. All optional, so existing descriptors keep working. None of it is sent
   * to a model unless discovery selects the capability for the current request.
   */
  readonly discovery?: CapabilityDiscoveryMetadata;
}

export interface CapabilityDiscoveryMetadata {
  /** Always offered to the planner, whatever the request says (for example conversation.respond). */
  readonly core?: boolean;
  /** Extra words people use for this capability, in any language. Matched with the title and description. */
  readonly keywords?: readonly string[];
  /** What the capability can do, such as "query parquet" or "deploy worker". */
  readonly operations?: readonly string[];
  /** Tool names it brings. */
  readonly tools?: readonly string[];
  /** Packages or services it needs at run time. */
  readonly dependencies?: readonly string[];
  /** Where it can run: browser, user-device, server, worker. */
  readonly environments?: readonly string[];
  /** Compatibility notes, such as supported platforms or versions. */
  readonly compatibility?: readonly string[];
  /**
   * Loads the heavy implementation on first use only. A capability whose code is large (an analytics
   * engine, a renderer) keeps it out of process start-up and out of every ordinary request.
   */
  readonly load?: () => Promise<unknown>;
}

/** Timing of a capability's recent runs in this process. Display and selection aid only, not durable truth. */
export interface CapabilityPerformance {
  readonly runs: number;
  readonly failures: number;
  readonly p50Ms: number | null;
  readonly p90Ms: number | null;
  readonly p95Ms: number | null;
}

const DISCOVERY_WORD = /[\p{L}\p{N}][\p{L}\p{N}.+#-]*/gu;
const DISCOVERY_COMMON = new Set(('the a an my is are it to of and or on in for me i you this that with what how why please can do does was be ' +
  'when where which who them their there here some any more most other about into from over such only also than then ' +
  'make want need use using get new add help').split(' '));
const PERFORMANCE_SAMPLES = 256;

/** Words of a text for discovery: lower case, a plural s dropped, common words left out. */
export function discoveryWords(text: string): string[] {
  return [...new Set((text.toLowerCase().match(DISCOVERY_WORD) ?? [])
    .map((word) => (word.length > 3 ? word.replace(/s$/u, '') : word))
    .filter((word) => word.length > 1 && !DISCOVERY_COMMON.has(word)))];
}

function percentile(sorted: readonly number[], fraction: number): number | null {
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.ceil(fraction * sorted.length) - 1)]!;
}

export interface CapabilityExecutionContext {
  readonly authorities: ReadonlySet<string>;
  readonly signal?: AbortSignal;
}

export class CapabilityRegistry {
  readonly #items = new Map<CapabilityId, CapabilityDescriptor>();
  /** Precomputed when a capability is registered, so a request never rescans every descriptor's text. */
  readonly #wordsOf = new Map<CapabilityId, ReadonlySet<string>>();
  /** word -> capabilities that contain it. A request only touches the capabilities that share its words. */
  readonly #postings = new Map<string, Set<CapabilityId>>();
  readonly #loaded = new Map<CapabilityId, Promise<unknown>>();
  readonly #samples = new Map<CapabilityId, { durations: number[]; next: number; runs: number; failures: number }>();

  register(descriptor: CapabilityDescriptor): void {
    if (this.#items.has(descriptor.id)) throw new Error(`Duplicate capability: ${descriptor.id}`);
    if (!descriptor.version.trim() || !descriptor.outputMediaTypes.length) {
      throw new Error(`Capability ${descriptor.id} is missing version or output descriptors.`);
    }
    this.#items.set(descriptor.id, descriptor);
    const meta = descriptor.discovery;
    const words = new Set(discoveryWords([
      descriptor.id.replace(/[.-]/g, ' '), descriptor.title, descriptor.description,
      ...(meta?.keywords ?? []), ...(meta?.operations ?? []), ...(meta?.tools ?? []),
    ].join(' ')));
    this.#wordsOf.set(descriptor.id, words);
    for (const word of words) {
      let ids = this.#postings.get(word);
      if (!ids) this.#postings.set(word, (ids = new Set()));
      ids.add(descriptor.id);
    }
  }

  get size(): number {
    return this.#items.size;
  }

  /**
   * The capabilities that bear on a request, best first. Each shared word counts by how rare it is among
   * registered capabilities, and one shared word is never enough on its own. A greeting or small talk
   * shares nothing and returns nothing. Cost grows with the request's words, not with the registry's size.
   */
  discover(request: string, options: { limit?: number; minimumShared?: number } = {}): readonly CapabilityDescriptor[] {
    const limit = options.limit ?? 8;
    const minimumShared = options.minimumShared ?? 2;
    const total = this.#items.size;
    if (!total || limit <= 0) return [];
    const scores = new Map<CapabilityId, { shared: number; score: number }>();
    for (const word of discoveryWords(request.slice(0, 4_000))) {
      const ids = this.#postings.get(word);
      if (!ids) continue;
      const rarity = Math.log(1 + total / (1 + ids.size));
      for (const id of ids) {
        const entry = scores.get(id) ?? { shared: 0, score: 0 };
        entry.shared += 1;
        entry.score += rarity;
        scores.set(id, entry);
      }
    }
    return [...scores.entries()]
      .filter(([, entry]) => entry.shared >= minimumShared)
      .sort((a, b) => b[1].score - a[1].score || a[0].localeCompare(b[0]))
      .slice(0, limit)
      .map(([id]) => this.#items.get(id)!);
  }

  /**
   * What the planner is shown for one request. While the registry is small every capability is shown, as
   * before. Once it grows past `fullCatalogUpTo`, only core capabilities and the ones discovery finds for
   * this request are shown, so a simple prompt stays as small and fast with 5,000 capabilities as with ten.
   */
  forPlanner(request: string, options: { fullCatalogUpTo?: number; limit?: number } = {}): readonly CapabilityDescriptor[] {
    const fullCatalogUpTo = options.fullCatalogUpTo ?? 40;
    if (this.#items.size <= fullCatalogUpTo) return this.list();
    const chosen = new Map<CapabilityId, CapabilityDescriptor>();
    for (const descriptor of this.#items.values()) if (descriptor.discovery?.core) chosen.set(descriptor.id, descriptor);
    for (const descriptor of this.discover(request, { limit: options.limit ?? 12 })) chosen.set(descriptor.id, descriptor);
    return [...chosen.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  /** Loads a capability's heavy implementation once, on first use. Concurrent callers share one load. */
  load(id: string): Promise<unknown> {
    const descriptor = this.get(id);
    if (!descriptor) return Promise.reject(new Error(`Unknown capability: ${id}`));
    const loader = descriptor.discovery?.load;
    if (!loader) return Promise.resolve(undefined);
    let loading = this.#loaded.get(descriptor.id);
    if (!loading) {
      loading = loader().catch((error: unknown) => {
        this.#loaded.delete(descriptor.id); // A failed load is tried again next time, not cached.
        throw error;
      });
      this.#loaded.set(descriptor.id, loading);
    }
    return loading;
  }

  isLoaded(id: string): boolean {
    return this.#loaded.has(id as CapabilityId);
  }

  /** Records one finished run. Kept in this process only, over the most recent runs. */
  recordRun(id: string, durationMs: number, ok: boolean): void {
    const descriptor = this.get(id);
    if (!descriptor || !Number.isFinite(durationMs) || durationMs < 0) return;
    let sample = this.#samples.get(descriptor.id);
    if (!sample) this.#samples.set(descriptor.id, (sample = { durations: [], next: 0, runs: 0, failures: 0 }));
    sample.runs += 1;
    if (!ok) sample.failures += 1;
    if (sample.durations.length < PERFORMANCE_SAMPLES) sample.durations.push(durationMs);
    else sample.durations[sample.next] = durationMs;
    sample.next = (sample.next + 1) % PERFORMANCE_SAMPLES;
  }

  performance(id: string): CapabilityPerformance {
    const sample = this.#samples.get(id as CapabilityId);
    if (!sample) return { runs: 0, failures: 0, p50Ms: null, p90Ms: null, p95Ms: null };
    const sorted = [...sample.durations].sort((a, b) => a - b);
    return { runs: sample.runs, failures: sample.failures, p50Ms: percentile(sorted, 0.5), p90Ms: percentile(sorted, 0.9), p95Ms: percentile(sorted, 0.95) };
  }

  /** Runs a capability with its input and output checks, loading it first if needed, and records the timing. */
  async run(id: string, input: unknown, context: CapabilityExecutionContext): Promise<unknown> {
    const { eligible, rejected } = this.resolve([id], context.authorities);
    const descriptor = eligible[0];
    if (!descriptor) throw new Error(`Capability ${id} is not ready: ${rejected[0]?.reason ?? 'unknown'}`);
    if (!descriptor.validateInput(input)) throw new Error(`Capability ${id} rejected its input.`);
    const started = performance.now();
    let ok = false;
    try {
      await this.load(id);
      const output = await descriptor.execute(input, context);
      if (!descriptor.validateOutput(output)) throw new Error(`Capability ${id} produced an invalid output.`);
      ok = true;
      return output;
    } finally {
      this.recordRun(id, performance.now() - started, ok);
    }
  }

  get(id: string): CapabilityDescriptor | null {
    if (!CAPABILITY_ID_PATTERN.test(id)) return null;
    return this.#items.get(id as CapabilityId) ?? null;
  }

  list(): readonly CapabilityDescriptor[] {
    return [...this.#items.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  readiness(id: string, authorities: ReadonlySet<string>): CapabilityReadiness {
    const descriptor = this.get(id);
    if (!descriptor) return { id, state: 'UNSUPPORTED', reason: 'not_registered' };
    const health = descriptor.health();
    if (health === 'unavailable') {
      return {
        id,
        state: descriptor.effects.includes('external') ? 'PROVIDER_UNAVAILABLE' : 'TEMPORARILY_UNAVAILABLE',
        reason: 'runtime_unavailable',
      };
    }
    if (health === 'degraded') {
      return { id, state: 'TEMPORARILY_UNAVAILABLE', reason: 'runtime_degraded' };
    }
    const missing = descriptor.requiredAuthorities.find((authority) => !authorities.has(authority));
    if (missing) return { id, state: 'AUTH_REQUIRED', reason: `missing_authority:${missing}` };
    return { id, state: 'READY' };
  }

  snapshot(authorities: ReadonlySet<string>): readonly CapabilityReadiness[] {
    return this.list().map((descriptor) => this.readiness(descriptor.id, authorities));
  }

  resolve(requested: readonly string[], authorities: ReadonlySet<string>): {
    eligible: readonly CapabilityDescriptor[];
    rejected: readonly { id: string; reason: string }[];
  } {
    const eligible: CapabilityDescriptor[] = [];
    const rejected: Array<{ id: string; reason: string }> = [];
    for (const id of [...new Set(requested)]) {
      const descriptor = this.get(id);
      if (!descriptor) { rejected.push({ id, reason: 'UNSUPPORTED:not_registered' }); continue; }
      const readiness = this.readiness(id, authorities);
      if (readiness.state !== 'READY') {
        rejected.push({ id, reason: `${readiness.state}:${readiness.reason ?? 'not_ready'}` });
        continue;
      }
      eligible.push(descriptor);
    }
    return { eligible, rejected };
  }
}

export const capabilitySelectionSchema = z.object({
  capabilityIds: z.array(z.string().regex(CAPABILITY_ID_PATTERN)),
  rationale: z.string().min(1),
}).strict();
