/** Two executable Zurelay models plus immutable historical accounting records.
 * New model IDs and price versions never relabel past usage. */
export type ModelId =
  | ActiveModelId
  | 'kimi_k3'
  | 'glm_5_3'
  | 'glm_5_3_flash'
  | 'deepseek_v4_flash'
  | BrowserOperatorModelId;

export type ActiveModelId = 'deepseek_v4_1_flash_1017' | 'claude_sonnet_5_5';
export const ACTIVE_MODEL_IDS: readonly ActiveModelId[] = Object.freeze(['deepseek_v4_1_flash_1017', 'claude_sonnet_5_5']);
export const DEFAULT_MODEL_ID: ActiveModelId = 'deepseek_v4_1_flash_1017';
/**
 * The one model the Browser Operator (the Chrome extension and the `/local-browser` routes) runs on.
 *
 * It is executable but deliberately NOT in `ACTIVE_MODEL_IDS`: that list feeds the Workspace routers, capability
 * registry and dashboards, and the Workspace model must not change because the Operator moved. Anything that
 * must be able to SEND a request (policy, reservation, wire checks, pricing) uses `EXECUTABLE_MODEL_IDS`.
 */
export type BrowserOperatorModelId = 'deepseek_v4_1_flash_1214';
export const BROWSER_OPERATOR_MODEL_ID: BrowserOperatorModelId = 'deepseek_v4_1_flash_1214';
export type ExecutableModelId = ActiveModelId | BrowserOperatorModelId;
export const EXECUTABLE_MODEL_IDS: readonly ExecutableModelId[] = Object.freeze([...ACTIVE_MODEL_IDS, BROWSER_OPERATOR_MODEL_ID]);
/** Zurelay models whose completion_tokens already include reasoning and whose cached-input rate is published. */
export function isZurelayInclusiveUsageModel(id: string): boolean {
  return id === 'deepseek_v4_1_flash_1017' || id === 'claude_sonnet_5_5' || id === BROWSER_OPERATOR_MODEL_ID;
}
export const ZURELAY_BASE_URL = 'https://api.zurelay.com/v1';
export type ProviderKind = 'zurelay' | 'openrouter' | 'moonshot' | 'zhipu';
export function isActiveModelId(id: unknown): id is ExecutableModelId {
  return EXECUTABLE_MODEL_IDS.includes(id as ExecutableModelId);
}
export function assertActiveModelId(id: unknown): asserts id is ExecutableModelId {
  if (!isActiveModelId(id)) throw Object.assign(new Error('This historical or unknown model cannot execute.'), { code: 'MODEL_DESTINATION_DENIED', status: 400 });
}

/**
 * The canonical description of one model.
 *
 * This file is the single owner of transport, pricing, context and modality. Other registries
 * derive from it rather than restating it: `modelCapabilityRegistry` reads runtime health and
 * capability *scores*, `providerPolicy` owns the coding/research split, `providerCostTiers`
 * owns tiering, and `black-hole/registry` owns capability-versus-authority. None of them
 * re-declare the facts below, because two hard-coded truths eventually disagree and the
 * disagreement surfaces as a routing bug nobody can localise.
 *
 * Nullable provider facts keep a future, explicitly gated model from being made callable with
 * guessed pricing or context. The active catalog below is fully specified.
 */
export interface ModelDef {
  id: ModelId;
  /** Public Xroga label — never expose raw provider names in UI copy when avoidable */
  label: string;
  role: string;
  /** The provider's identifier, or null when an operator must supply it via `modelIdEnv`. */
  apiModel: string | null;
  /** Environment variable carrying the provider identifier: an override, or a requirement. */
  modelIdEnv: string;
  provider: ProviderKind;
  baseUrl: string;
  secretKey: 'ZURELAY_API_KEY' | 'OPENROUTER_API_KEY' | 'KIMI_API_KEY' | 'GLM_API_KEY';
  /** Monthly USD budget allocation */
  budgetUsd: number;
  /** Monthly token pool (input + output combined target) */
  monthlyTokens: number;
  inputTokens: number;
  outputTokens: number;
  /** Null until verified against the provider's published pricing. Never guessed. */
  inputUsdPer1M: number | null;
  outputUsdPer1M: number | null;
  /** Null until verified. A guessed window silently truncates a customer's repository. */
  contextWindow: number | null;
  /**
   * Modalities the configured endpoint genuinely accepts.
   *
   * Explicit rather than inferred. `modelCapabilityRegistry` previously derived image support
   * from `id.startsWith('grok')`, which is a heuristic masquerading as a fact and disagreed
   * with the Black Hole registry's separate hard-coded claim about K3.
   */
  modalities: { text: true; images: boolean };
  /**
   * Env var an operator sets once they have verified image support with the provider.
   *
   * Present only on models where support is plausible but unconfirmed. Default is off: routing
   * an image to a model that cannot read one returns a confident answer about nothing.
   */
  imagesEnv?: string;
  tagline: string;
}

export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';

/** Engineering-model planning target. This is a soft allocation, not the product ceiling. */
export const MONTHLY_TOTAL_BUDGET_USD = 16.5;
export const MONTHLY_TOTAL_BUDGET_MICRO_USD = 16_500_000;
export const MONTHLY_USER_PRICE_USD = 25;
export const MONTHLY_TOTAL_TOKENS = 6_172_222;

export const MODELS: Record<ModelId, ModelDef> = {
  deepseek_v4_1_flash_1017: {
    id: 'deepseek_v4_1_flash_1017', modelIdEnv: 'ZURELAY_DEEPSEEK_MODEL_ID',
    label: 'Xroga Intelligence', role: 'Default conversation, research synthesis and engineering',
    apiModel: 'deepseek-v4.1-flash-1214', provider: 'zurelay', baseUrl: ZURELAY_BASE_URL, secretKey: 'ZURELAY_API_KEY',
    budgetUsd: 16.5, monthlyTokens: 6_172_222, inputTokens: 3_086_111, outputTokens: 3_086_111,
    inputUsdPer1M: 0.03, outputUsdPer1M: 0.12, contextWindow: 1_000_000,
    modalities: { text: true, images: false }, imagesEnv: 'ZURELAY_DEEPSEEK_VISION_VERIFIED', tagline: 'Everyday intelligence',
  },
  // The Browser Operator model. Same Zurelay key and base URL as every other model; priced from the Zurelay model page (checked 2026-12-18:
  // $0.03 in, $0.12 out, $0.00074 cached per 1M, 1M context, 384K output, image input, tool use, reasoning none/high/max).
  // It has no pool of its own: its usage is booked to the Xroga Intelligence pool (see poolRoleFor), so entitlements do not change.
  deepseek_v4_1_flash_1214: {
    id: 'deepseek_v4_1_flash_1214', modelIdEnv: 'ZURELAY_BROWSER_OPERATOR_MODEL_ID',
    label: 'Xroga Intelligence', role: 'Browser Operator: computer use, parallel tool calls and long browser tasks',
    apiModel: 'deepseek-v4.1-flash-1214', provider: 'zurelay', baseUrl: ZURELAY_BASE_URL, secretKey: 'ZURELAY_API_KEY',
    budgetUsd: 0, monthlyTokens: 0, inputTokens: 0, outputTokens: 0,
    inputUsdPer1M: 0.03, outputUsdPer1M: 0.12, contextWindow: 1_000_000,
    modalities: { text: true, images: true }, tagline: 'Browser Operator',
  },
  claude_sonnet_5_5: {
    id: 'claude_sonnet_5_5', modelIdEnv: 'ZURELAY_SONNET_MODEL_ID',
    label: 'Xroga Engineering', role: 'Explicitly authorized complex engineering only',
    apiModel: 'claude-sonnet-5-5', provider: 'zurelay', baseUrl: ZURELAY_BASE_URL, secretKey: 'ZURELAY_API_KEY',
    // A task authorization is mandatory. This is not a second monthly entitlement.
    budgetUsd: 0, monthlyTokens: 0, inputTokens: 0, outputTokens: 0,
    // Published model-page rate, verified 2026-11-03. Discounts are not assumed.
    inputUsdPer1M: 0.79, outputUsdPer1M: 3.95, contextWindow: 1_000_000,
    modalities: { text: true, images: false }, imagesEnv: 'ZURELAY_SONNET_VISION_VERIFIED', tagline: 'Bounded complex engineering',
  },
  // Immutable historical identities and prices. Never dispatch these records.
  kimi_k3: {
    id: 'kimi_k3',
    modelIdEnv: 'KIMI_MODEL_ID',
    label: 'Xroga Apex',
    role: 'Flagship — complex reasoning, full-stack, crypto, long-horizon coding',
    apiModel: 'kimi-k3',
    provider: 'moonshot',
    baseUrl: 'https://api.moonshot.ai/v1',
    secretKey: 'KIMI_API_KEY',
    budgetUsd: 0.75,
    monthlyTokens: 272_222,
    inputTokens: 136_111,
    outputTokens: 136_111,
    inputUsdPer1M: 3.0,
    outputUsdPer1M: 15.0,
    contextWindow: 1_000_000,
    modalities: { text: true, images: false },
    imagesEnv: 'KIMI_VISION_ENABLED',
    tagline: 'Chief Architect',
  },
  glm_5_3: {
    id: 'glm_5_3',
    modelIdEnv: 'GLM_5_3_MODEL_ID',
    label: 'Xroga Horizon',
    role:
      'Senior engineering — serious development, debugging, architecture and long-horizon repository work',
    apiModel: 'glm-5.3',
    provider: 'zhipu',

    // Keep the already-working GLM transport during this migration.
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',

    secretKey: 'GLM_API_KEY',

    budgetUsd: 6,
    monthlyTokens: 1_500_000,
    inputTokens: 750_000,
    outputTokens: 750_000,

    inputUsdPer1M: 1.4,
    outputUsdPer1M: 4.4,
    contextWindow: 1_000_000,

    modalities: {
      text: true,
      images: false,
    },

    tagline: 'Senior Engineer',
  },

  glm_5_3_flash: {
    id: 'glm_5_3_flash',
    modelIdEnv: 'GLM_5_3_FLASH_MODEL_ID',
    label: 'Xroga Horizon Flash',
    role:
      'Primary development and synthesis — fast coding, documents, multimodal analysis and high-volume implementation',
    apiModel: 'glm-5.3-flash',
    provider: 'zhipu',

    // Same transport as the existing GLM route.
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',

    secretKey: 'GLM_API_KEY',

    // Majority of the GLM family envelope goes to the normal route.
    budgetUsd: 8.5,
    monthlyTokens: 3_500_000,
    inputTokens: 1_750_000,
    outputTokens: 1_750_000,

    // Conservative accounting rates.
    inputUsdPer1M: 0.15,
    outputUsdPer1M: 0.50,
    contextWindow: 1_000_000,

    modalities: {
      text: true,
      images: true,
    },

    tagline: 'Primary Engineer',
  },
  deepseek_v4_flash: {
    id: 'deepseek_v4_flash',
    modelIdEnv: 'DEEPSEEK_FLASH_MODEL_ID',
    label: 'Xroga Pulse',
    role: 'Fast converter + high-volume chat and simple tasks',
    apiModel: 'deepseek/deepseek-v4-flash',
    provider: 'openrouter',
    baseUrl: OPENROUTER_BASE_URL,
    secretKey: 'OPENROUTER_API_KEY',
    budgetUsd: 1.25,
    monthlyTokens: 900_000,
    inputTokens: 450_000,
    outputTokens: 450_000,
    // Conservative routing ceilings across the current OpenRouter endpoints.
    // The compatible transport enforces these same ceilings. Actual usage.cost,
    // when supplied, settles the real charge rather than this upper bound.
    inputUsdPer1M: 0.60,
    outputUsdPer1M: 1.32,
    contextWindow: 1_000_000,
    modalities: { text: true, images: false },
    tagline: 'Converter & Volume',
  },
};

export const MODEL_LIST = ACTIVE_MODEL_IDS.map(id => MODELS[id]);

/** Real provider cost for a single call from token counts. */
export function costUsdForTokens(
  modelId: ModelId,
  inputTokens: number,
  outputTokens: number,
): number {
  const def = MODELS[modelId];
  const inTok = Math.max(0, inputTokens || 0);
  const outTok = Math.max(0, outputTokens || 0);
  const price = requirePricing(def.id);
  const usd =
    (inTok / 1_000_000) * price.inputUsdPer1M + (outTok / 1_000_000) * price.outputUsdPer1M;
  return Math.round(usd * 1_000_000) / 1_000_000;
}

/** Scale base Spark pool limits by plan API budget. */
export function scaleFactorForBudget(apiBudgetUsd: number): number {
  if (!apiBudgetUsd || apiBudgetUsd <= 0) return 0;
  return apiBudgetUsd / MONTHLY_TOTAL_BUDGET_USD;
}

/** Dashboard-friendly capability rollup. */
/**
 * Public capability tiers for the usage dashboard.
 *
 * Part 2 §30/§31: the dashboard previously published both the raw model ids (`kimi_k3`,
 * `grok`) as `role` and the model personas ("Xroga Apex", "Xroga Live / Lens") as `label`.
 * Both are forbidden on a public surface — the ids name the vendor's model directly and the
 * personas map one-to-one onto it.
 *
 * They are replaced by capability tiers rather than by a single "Black Hole ∞" repeated four
 * times. A dashboard of four identical rows satisfies the privacy rule and destroys the
 * feature: the reason a user looks at this screen is to see *which kind of work* consumed
 * their budget. "Long-Context Engineering" answers that; "Black Hole ∞" four times does not.
 *
 * `role` stays on the internal object because it is the key usage is accumulated under.
 * `publicId` is what leaves the process.
 */
/**
 * Internal pool role → the public capability-tier key published in its place.
 *
 * Exported so the few internal lookups that still need to find a pool by model can translate,
 * rather than each re-deriving the mapping and drifting from this one.
 */
export const POOL_PUBLIC_ID_BY_ROLE: Record<string, string> = {
  deepseek_v4_1_flash_1017:'everyday_intelligence',
  claude_sonnet_5_5:'complex_engineering',
  kimi_k3: 'flagship',
  glm_5_2: 'long_context',
  deepseek_v4: 'high_volume',
  grok: 'live_research',
};

/**
 * The resolved, callable specification of a model — or null when it is not yet configured.
 *
 * This is the single function that answers "can this model actually be used, and with what
 * facts". Everything downstream — transport, routing, cost, context planning — goes through it
 * rather than reading `MODELS[id]` fields directly and each inventing its own handling of the
 * nullable ones.
 *
 * An environment override always wins for the identifier, because a provider renaming a model
 * must not require a code change. Pricing and context are read from env only for models whose
 * shipped values are null; a verified constant is never silently overridable, since that would
 * let a typo in an env var quietly change what customers are charged.
 */
export interface ResolvedModelSpec {
  readonly id: ModelId;
  readonly apiModel: string;
  readonly provider: ProviderKind;
  readonly baseUrl: string;
  readonly secretKey: ModelDef['secretKey'];
  readonly inputUsdPer1M: number;
  readonly outputUsdPer1M: number;
  readonly contextWindow: number;
  readonly supportsImages: boolean;
}

export type ModelConfigurationIssue =
  | 'missing_provider_identifier'
  | 'missing_pricing'
  | 'missing_context_window';

function positiveNumber(raw: string | undefined): number | null {
  if (!raw?.trim()) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** Env vars an operator uses to supply facts for a model shipped without them. */
export function operatorConfigKeys(def: ModelDef): {
  modelId: string;
  inputPrice: string;
  outputPrice: string;
  contextWindow: string;
} {
  const base = def.modelIdEnv.replace(/_MODEL_ID$/, '');
  return {
    modelId: def.modelIdEnv,
    inputPrice: `${base}_INPUT_USD_PER_1M`,
    outputPrice: `${base}_OUTPUT_USD_PER_1M`,
    contextWindow: `${base}_CONTEXT_WINDOW`,
  };
}

/**
 * Everything preventing a model from being callable. Empty when it is ready.
 *
 * Returned as a list rather than a boolean so an operator is told all of what is missing at
 * once. Discovering three required variables one deploy at a time is its own kind of outage.
 */
export function modelConfigurationIssues(
  id: ModelId,
  env: NodeJS.ProcessEnv = process.env,
): ModelConfigurationIssue[] {
  const def = MODELS[id];
  const keys = operatorConfigKeys(def);
  const issues: ModelConfigurationIssue[] = [];
  if (isActiveModelId(id) && env[keys.modelId]?.trim() && env[keys.modelId]?.trim() !== def.apiModel) {
    issues.push('missing_provider_identifier');
  }
  if (!(env[keys.modelId]?.trim() || def.apiModel)) issues.push('missing_provider_identifier');
  const input = def.inputUsdPer1M ?? positiveNumber(env[keys.inputPrice]);
  const output = def.outputUsdPer1M ?? positiveNumber(env[keys.outputPrice]);
  if (input === null || output === null) issues.push('missing_pricing');
  if ((def.contextWindow ?? positiveNumber(env[keys.contextWindow])) === null) {
    issues.push('missing_context_window');
  }
  return issues;
}

/** Whether the operator has verified image support for a model that ships with it off. */
function imagesEnabled(def: ModelDef, env: NodeJS.ProcessEnv): boolean {
  if (def.modalities.images) return true;
  if (!def.imagesEnv) return false;
  const raw = (env[def.imagesEnv] ?? '').trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'enabled' || raw === 'on';
}

export function resolveModelSpec(
  id: ModelId,
  env: NodeJS.ProcessEnv = process.env,
): ResolvedModelSpec | null {
  const def = MODELS[id];
  if (!def) return null;
  if (modelConfigurationIssues(id, env).length) return null;

  const keys = operatorConfigKeys(def);
  return {
    id,
    apiModel: (env[keys.modelId]?.trim() || def.apiModel)!,
    provider: def.provider,
    baseUrl: def.baseUrl,
    secretKey: def.secretKey,
    inputUsdPer1M: (def.inputUsdPer1M ?? positiveNumber(env[keys.inputPrice]))!,
    outputUsdPer1M: (def.outputUsdPer1M ?? positiveNumber(env[keys.outputPrice]))!,
    contextWindow: (def.contextWindow ?? positiveNumber(env[keys.contextWindow]))!,
    supportsImages: imagesEnabled(def, env),
  };
}

export class ModelPricingUnavailableError extends Error {
  readonly code = 'MODEL_PRICING_UNAVAILABLE' as const;
  constructor(message: string) {
    super(message);
    this.name = 'ModelPricingUnavailableError';
  }
}

/**
 * Verified pricing, or a refusal.
 *
 * Throwing beats returning zero. A model priced at zero is the cheapest model on the platform,
 * so every cost-aware routing decision would select it and every budget reservation would
 * approve it — an unpriced model would quietly become the default and bill nothing until the
 * invoice arrived. Refusing keeps an unconfigured model out of the cost system entirely.
 */
export function requirePricing(
  id: ModelId,
  env: NodeJS.ProcessEnv = process.env,
): { inputUsdPer1M: number; outputUsdPer1M: number } {
  const spec = resolveModelSpec(id, env);
  if (!spec) {
    throw new ModelPricingUnavailableError(
      `${id} has no verified pricing (${modelConfigurationIssues(id, env).join(', ')}). ` +
        'Refusing to price it: a model treated as free would win every cost comparison.',
    );
  }
  return { inputUsdPer1M: spec.inputUsdPer1M, outputUsdPer1M: spec.outputUsdPer1M };
}

/** Models that are fully specified and therefore callable right now. */
export function callableModelIds(env: NodeJS.ProcessEnv = process.env): ModelId[] {
  return ACTIVE_MODEL_IDS.filter((id) => resolveModelSpec(id, env) !== null);
}

export function dashboardModelPools(apiBudgetUsd: number = MONTHLY_TOTAL_BUDGET_USD) {
  const scale = scaleFactorForBudget(apiBudgetUsd);
  return [
    ...ACTIVE_MODEL_IDS.map(id => ({ role:id,publicId:id === DEFAULT_MODEL_ID ? 'everyday_intelligence' : 'complex_engineering',
      label:id === DEFAULT_MODEL_ID ? 'Everyday Intelligence' : 'Authorized Complex Engineering',tagline:MODELS[id].tagline,
      totalLimit:Math.round(MODELS[id].monthlyTokens * scale),budgetUsd:MODELS[id].budgetUsd * scale })),
    ...[{role:'kimi_k3',publicId:'flagship'}, {role:'glm_5_2',publicId:'long_context'}, {role:'deepseek_v4',publicId:'high_volume'}]
      .map(pool=>({...pool,label:pool.role==='kimi_k3'?'Historical flagship usage':pool.role==='glm_5_2'?'Historical long-context usage':'Historical high-volume usage',tagline:'Retained accounting only',totalLimit:0,budgetUsd:0})),
  ];
}
