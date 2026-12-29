import { EgressDenied } from '../security/egress/egressPolicy.js';
import freeVoice from './voiceFree.js';
import { createHash, randomUUID } from 'node:crypto';
import { Router, type Response } from 'express';
import { z } from 'zod';
import { createCanonicalExecutionState, type ExecutableTaskNode } from '../ai/executionRuntime.js';
import { actualProviderCostMicroUsd, estimateProviderReservationMicroUsd } from '../ai/providerBudget.js';
import { BROWSER_OPERATOR_MODEL_ID, resolveModelSpec } from '../ai/models.js';
import { DIRECT_READ_MAX_AGE_MS, isPlainOpenAndRead, namesSite } from './localBrowserDirectRead.js';
import { browserDeviceExtension, localBrowserAccountAllowed, type BrowserDeviceRequest } from './localBrowserDevice.js';
import { boundedPublicGet, publicHttpsUrl } from '../security/boundedPublicGet.js';
import { decodePublicBody, pageOfBody } from '../security/publicBodyText.js';
import { RepoRunError, runRepository } from '../sandbox/repoRun.js';
import { getUserPluginPermissionMode, getUserToolPermission, type PluginPermissionMode, type ToolPermission } from '../services/integrations/pluginPermissionPolicy.js';
import { touchesMoney } from '../services/integrations/standingConsent.js';
import { classifyOutboundData } from '../security/egress/dataClassification.js';
import { requireTenantContext } from '../security/tenantContext.js';
import { createPool } from '../storage/runtime.js';
import { PostgresOperationStore, type OperationStore } from '../browserOps/operationStore.js';
import { ContentError, PostgresContentStore, type ContentStore } from '../browserOps/contentStore.js';
import { OperationExecutor, OperationFailure, type FailureClass } from '../browserOps/operationExecutor.js';
import { BROWSER_RUN_DEFAULTS } from '../workers/browserCapability.js';
import { parseBrowserJob } from '../workers/browserJob.js';
import type { Lease, LeaseStore } from '../workers/leaseStore.js';
import { dispatchBrowserModel } from '../workers/browserModelDispatch.js';
import { stallRace } from '../workers/stallRace.js';
import { isTerminalRunStatus, PostgresBrowserRunStore, type BrowserRunRecord, type BrowserRunStore } from '../workers/browserRunStore.js';
import { PostgresLeaseStore } from '../workers/postgresLeaseStore.js';
import { DocumentError, readBrowserDocument } from './browserDocuments.js';
import { defaultBrowserSearch, type BrowserSearch } from './localBrowserSearch.js';
import { createLocalBrowserPluginCatalog } from './localBrowserPlugins.js';
import { canUserAccessComposioToolkit, createComposioConnectionLink, executeComposioReadTool, getComposioToolDetails, listPinnedCustomReadTools, listPinnedCustomWriteTools, isComposioConfigured, searchComposioActionTools, searchComposioTools } from '../services/integrations/composioClient.js';
import type { XrogaConnectSearchResult } from '../services/integrations/composioClient.js';
import { cancelBusinessActionConfirmation, confirmBusinessAction } from '../services/integrations/businessActionConfirmations.js';
import { preparedActionDigest } from '../security/authority/digest.js';
import { isFinancialAction, prepareBusinessAction } from '../services/integrations/businessAction.js';
import { createBusinessActionConfirmation } from '../services/integrations/businessActionConfirmations.js';
import { drawingCatalogue, readingShapeRule } from '../ai/nativeOpenUiPrompt.js';

// The Browser Operator runs on exactly one model: DeepSeek V4.1 Flash 1214 through Zurelay. There is no second model, no alias and no fallback:
// a failed turn is classified and asked again on this same model (the extension retries temporary codes), never sent anywhere else.
const MODEL = BROWSER_OPERATOR_MODEL_ID;
const MAX_TURNS = 2_000;
/**
 * What one model request may carry. Advertised to the extension with every run (`limits` in the allowance), which fits its requests to exactly these numbers, so the two cannot
 * drift: raise a number here and a new extension uses it at once, while an older server (no `limits`) keeps the extension on the earlier numbers.
 */
// Counts of tool calls and message parts are not limited: a response may carry any number of parallel calls and a message any number of parts.
export const REQUEST_LIMITS = { tools: 128, textChars: 200_000, descriptionChars: 20_000, argumentChars: 64_000 } as const;
// A run is admitted in segments: when it reaches the end of one, `extend` grants the next, so a task is bounded by its outcome, not by a
// turn or time count. Money is bounded where it is spent: every model turn reserves and settles against the owner's canonical
// entitlement ledger, and a refused reservation stops the run with its progress saved (BROWSER_ALLOWANCE_EXHAUSTED).
const SEGMENT_TURNS = 96;
/**
 * A connected-app search phrase or action request. The owner asked for no character limits a person would meet (be4b18b0a), so this is far above
 * any real phrase (it was 120 and 200), but still bounded: the search phrase leaves for the connected-app service.
 */
export const PLUGIN_TEXT_CHARS = 4_000;
/** What an approval card shows of the agent's request: the platform's own bound for an action summary (businessAction, 240), so a long request cannot crowd out what is approved. */
export const PLUGIN_SUMMARY_CHARS = 240;
/** The summary on an approval card, in the same shape as before ("request (app)"): the agent-written request is cut to fit so the app name always shows. */
export function pluginActionSummary(request: string, toolkit: string): string {
  const room = Math.max(20, PLUGIN_SUMMARY_CHARS - toolkit.length - 3);
  const text = request.replace(/\s+/g, ' ').trim();
  return `${text.length > room ? `${text.slice(0, room - 1).trimEnd()}…` : text} (${toolkit})`;
}
const TURN_CEILING_MICROS = 3_000;
/** The text of one model request, images apart: about 2,000,000 tokens of text, twice the model's window, under the 10 MB body parser: it is never what stops a task. */
const MAX_TURN_REQUEST_BYTES = 8_000_000;
/**
 * The reasoning a browser turn asks the model for. Zurelay takes exactly `none`, `high` or `max` for this model (probed 2026-11-21: any other word is a
 * 400 naming those three; `low` and `medium` are accepted but answered as `high`, so they are not offered). The server decides: the extension may ask,
 * but only for a value in this list, and `XROGA_BROWSER_REASONING_DEFAULT` (none, high, max) is the rollback switch for what an unspecified turn gets.
 * More reasoning needs more output room (reasoning tokens are part of completion_tokens) and a higher spend ceiling for the turn; both come from here.
 */
export type BrowserEffort = 'none' | 'high' | 'max';
const EFFORTS: readonly BrowserEffort[] = ['none', 'high', 'max'];
const TURN_POLICY: Record<BrowserEffort, { maxTokens: number; ceilingMicros: number; timeoutMs: number }> = {
  // The same output room the extension asks for. It was 2,048, so any longer action (a table, a document, a long batch) was cut off, its calls were dropped and the model
  // had to try again: slow turns, loops and failed tasks. A turn is charged what it wrote, not this ceiling.
  // The ceiling is a floor: browserTurnCeiling raises it to the request's own reservation (48,000 output tokens reserve about 7,000), so it is held at what
  // it may cost, not padded. It was raised to 10,000 by a speed change (abd21e961) with no spending decision behind it; 3,000 is restored (security re-review 2026-12-24).
  none: { maxTokens: 48_000, ceilingMicros: TURN_CEILING_MICROS, timeoutMs: 300_000 },
  // The model reads a million tokens at about three cents per million (cached input far less), so a turn is bounded by room to think and a cost ceiling that a
  // 200,000-token request fits under, not by a small window. A long task (many pages read, many items handled) must not stop for a limit the model does not have.
  high: { maxTokens: 128_000, ceilingMicros: 120_000, timeoutMs: 600_000 },
  max: { maxTokens: 256_000, ceilingMicros: 150_000, timeoutMs: 800_000 },
};
/** The spend ceiling of one turn: the effort's own ceiling, raised to what this request's reservation costs when its history is long, never above the high ceiling. A turn without reasoning has a small ceiling meant for short requests; a long task must not be refused for it. */
export function browserTurnCeiling(policyCeilingMicros: number, requestBytes: number, maxTokens: number): number {
  const reservation = estimateProviderReservationMicroUsd({ modelId: MODEL, estimatedInputTokens: Math.ceil(requestBytes / 3), maximumOutputTokens: maxTokens });
  return Math.max(policyCeilingMicros, Math.min(TURN_POLICY.high.ceilingMicros, reservation));
}

export function defaultBrowserEffort(env: NodeJS.ProcessEnv = process.env): BrowserEffort {
  const value = env.XROGA_BROWSER_REASONING_DEFAULT;
  return EFFORTS.includes(value as BrowserEffort) ? (value as BrowserEffort) : 'none';
}
export function browserTurnPolicy(requested: BrowserEffort | undefined, env: NodeJS.ProcessEnv = process.env) {
  const effort = requested ?? defaultBrowserEffort(env);
  return { effort, ...TURN_POLICY[effort] };
}
const MINUTE = 60_000;
const SEGMENT_MS = 90 * MINUTE;
/** A run's wall-clock segment is renewed when less than this is left. */
const RENEW_BEFORE_MS = 10 * MINUTE;
const MAX_GOAL = 200_000;
// These bound the size of one run's saved state, not what a person may do: a long task makes many searches, reads and changes.

/**
 * Whether a connected-app call runs without a card. Reading never needs one, and neither does a change that only touches the owner's own
 * data in their own connected app (create, update, run, add, draft...). A card is kept for what reaches other people or the public
 * (send, post, publish, invite, share, reply, forward, call, notify...). Destructive and financial calls are refused outright, before this.
 * An operator can turn automatic approval off for a deployment with XROGA_LOCAL_BROWSER_AUTO_APPROVE=off.
 */
const OUTBOUND_TOKENS = new Set(['SEND', 'POST', 'PUBLISH', 'TWEET', 'TWEETS', 'INVITE', 'SHARE', 'REPLY', 'FORWARD', 'CALL', 'NOTIFY', 'BROADCAST', 'SMS', 'DM', 'TEXT', 'EMAIL', 'EMAILS', 'MESSAGE', 'MESSAGES', 'COMMENT', 'ANNOUNCE', 'SCHEDULE', 'GRANT', 'PERMISSION', 'COLLABORATOR', 'TRANSFER', 'DISPATCH', 'DELIVER', 'TRIGGER', 'WEBHOOK', 'PUBLIC', 'SUBSCRIBE', 'MENTION', 'ASSIGN', 'INVOICE', 'PAYOUT', 'PAYMENT', 'SUBSCRIPTION', 'ORDER', 'CHARGE', 'REFUND', 'MERGE', 'DEPLOY', 'ATTENDEE', 'ATTENDEES', 'RECIPIENT', 'RECIPIENTS']);
/** Tool names that run code, queries or commands: a name with such a word is never a plain read, whatever else it says. */
const EXECUTES_TOKENS = new Set(['EXECUTE', 'EXEC', 'SQL', 'MUTATION', 'MUTATE', 'INVOKE', 'EVAL', 'SHELL', 'COMMAND', 'SCRIPT', 'RAW']);
/** Outbound words that a draft may carry without becoming a send: the draft stays on the owner's side. */
const DRAFT_SAFE_TOKENS = new Set(['EMAIL', 'EMAILS', 'MESSAGE', 'MESSAGES', 'TEXT', 'COMMENT']);
/** An outbound word in any form: SEND, SENDS, SENDING, SENT, POSTED, REPLIES, SHARING. */
function isOutboundToken(token: string): boolean {
  if (OUTBOUND_TOKENS.has(token) || token === 'SENT') return true;
  const stems = [token.replace(/(?:ING|ED|ES|S)$/, ''), token.replace(/IES$/, 'Y'), token.replace(/(?:ING|ED)$/, 'E'), token.replace(/ING$/, '')];
  return stems.some(stem => stem.length >= 2 && OUTBOUND_TOKENS.has(stem));
}
export function autoApprovesCall(kind: 'read' | 'change', slug: string, env: NodeJS.ProcessEnv = process.env, mode: PluginPermissionMode = 'low_risk',
  tool?: { permission?: ToolPermission; toolkit: string }): boolean {
  if (env.XROGA_LOCAL_BROWSER_AUTO_APPROVE === 'off') return false;
  // The person's own setting for this one tool (the app's Permissions tab) comes before the app's: "ask" always asks and "block" never
  // runs (the routes refuse it before any approval exists). "Allow" is "Never ask" for this tool alone, as in runsWithoutAsking: it runs
  // without a card, except money, which asks in every mode. Xroga's own paid steps and custom APIs (whose class is not known here) still ask.
  if (tool?.permission === 'ask' || tool?.permission === 'block') return false;
  if (tool?.permission === 'allow') {
    return !touchesMoney(tool.toolkit, slug) && !/^(?:xroga|zurelay|parallel|customapi_)/i.test(tool.toolkit);
  }
  // The owner's own choice for the app wins: "always ask" asks for everything, and "read only" never lets a change through (it is refused
  // before this point). "Low risk" and "full access" run reads and changes inside the owner's own app; sending, publishing, deleting and
  // paying keep their card in every mode.
  if (mode === 'always_ask') return false;
  const tokens = slug.toUpperCase().split(/[^A-Z0-9]+/);
  if (tokens.some(token => EXECUTES_TOKENS.has(token)) && !/^MONID_/.test(slug.toUpperCase())) return false;
  if (kind === 'read') return true;
  // "Draft" and "create draft" stay on the owner's side; any outbound word makes it a card.
  const outbound = tokens.filter(isOutboundToken);
  return outbound.length === 0 || tokens.includes('DRAFT') && outbound.every(token => DRAFT_SAFE_TOKENS.has(token));
}
// The job is built for each model turn, so this bounds ONE request (a safety bound, many times its reservation), not the run.
const PER_TURN_JOB_COST_MICROS = 400_000;
const limits = { ...BROWSER_RUN_DEFAULTS, maxModelCostMicros: PER_TURN_JOB_COST_MICROS };
const id = z.string().uuid();
const clip = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : undefined);

/** A tool's parameters as the model needs them: names, types, which are required, allowed values, a short description. */
export function compactSchema(schema: unknown): Record<string, unknown> | undefined {
  const s = schema as { properties?: Record<string, unknown>; required?: unknown } | null;
  if (!s || typeof s !== 'object' || !s.properties || typeof s.properties !== 'object') return undefined;
  const properties: Record<string, unknown> = {};
  for (const [name, raw] of Object.entries(s.properties).slice(0, 40)) {
    const d = (raw ?? {}) as { type?: unknown; description?: unknown; enum?: unknown; default?: unknown; items?: { type?: unknown } };
    const small = d.default !== undefined && JSON.stringify(d.default).length < 80;
    properties[name] = {
      ...(typeof d.type === 'string' || Array.isArray(d.type) ? { type: d.type } : {}),
      ...(clip(d.description, 180) ? { description: clip(d.description, 180) } : {}),
      ...(Array.isArray(d.enum) ? { enum: d.enum.slice(0, 12) } : {}),
      ...(small ? { default: d.default } : {}),
      ...(d.items && typeof d.items.type === 'string' ? { items: { type: d.items.type } } : {}),
    };
  }
  const required = Array.isArray(s.required) ? s.required.filter((name): name is string => typeof name === 'string').slice(0, 40) : [];
  return { type: 'object', properties, required };
}

const hasProperties = (schema: unknown) => !!schema && typeof schema === 'object' && !!(schema as { properties?: unknown }).properties && typeof (schema as { properties?: unknown }).properties === 'object';

/**
 * Search can return a reference instead of a full definition. A tool without a parameter list makes the model guess
 * argument names, so the full definition is fetched for it (bounded, in parallel); a failed lookup leaves the tool as it was.
 */
export async function withFullSchemas<T extends { slug: string; inputSchema?: Record<string, unknown> }>(
  tools: T[], details: ((slug: string, actor?: Parameters<typeof getComposioToolDetails>[1]) => Promise<{ inputSchema?: Record<string, unknown> }>) | undefined,
  actor: Parameters<typeof getComposioToolDetails>[1],
): Promise<T[]> {
  if (!details) return tools;
  return Promise.all(tools.map(async tool => {
    if (hasProperties(tool.inputSchema)) return tool;
    try {
      const full = await details(tool.slug, actor);
      return hasProperties(full.inputSchema) ? { ...tool, inputSchema: full.inputSchema } : tool;
    } catch {
      return tool;
    }
  }));
}

/** What the provider says about doing this task well: its plan, known pitfalls, notes, and which apps are connected. */
export function searchGuidance(result: Pick<XrogaConnectSearchResult, 'skill' | 'guidance' | 'toolkits'>) {
  const list = (items: unknown, count: number, max: number) =>
    (Array.isArray(items) ? items : []).map(item => clip(item, max)).filter((item): item is string => !!item).slice(0, count);
  const plan = list(result.skill?.recommendedPlanSteps, 8, 240);
  const pitfalls = list(result.skill?.knownPitfalls, 6, 240);
  const guidance = clip(result.guidance, 400);
  const apps = result.toolkits.slice(0, 6).map(app => ({ app: app.toolkit, connected: app.connected, ...(clip(app.statusMessage, 160) ? { note: clip(app.statusMessage, 160) } : {}) }));
  return { ...(plan.length ? { plan } : {}), ...(pitfalls.length ? { pitfalls } : {}), ...(guidance ? { guidance } : {}), ...(apps.length ? { apps } : {}) };
}

/**
 * Orders an owner's pinned tools by how well their names match the search words, so the few that fit (a stored discovery holds six)
 * are the ones about the task rather than the first six pinned.
 */
export function rankPinnedByQuery<T extends { slug: string }>(query: string, tools: T[]): T[] {
  const words = [...new Set(query.toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length >= 3))];
  const score = (slug: string) => words.filter(word => slug.toLowerCase().includes(word)).length;
  return tools.map((tool, index) => ({ tool, index, score: score(tool.slug) })).sort((a, b) => b.score - a.score || a.index - b.index).map(item => item.tool);
}

/**
 * The connected apps a request names ("create a page in Notion", "read my Google Sheets"). When it names one, the search is about that app
 * and only its tools are offered: tools of other connected apps do not crowd the answer, and the agent is not led to call them. A request
 * that names no connected app (a general data question) is not narrowed.
 */
export function namedToolkits(query: string, toolkits: Array<{ toolkit: string; name?: string; connected?: boolean; noAuth?: boolean }>): Set<string> {
  const flat = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const asked = flat(query);
  const found = new Set<string>();
  for (const item of toolkits) {
    if (!item.connected || item.noAuth) continue;
    const names = [item.toolkit, item.name ?? ''].map(flat).filter(name => name.length >= 4);
    if (names.some(name => asked.includes(name))) found.add(item.toolkit.toLowerCase());
  }
  return found;
}

/** Names of an owner's pinned change tools for a note to the agent (slugs only, never definitions). */
export function changeToolsNote(tools: Array<{ slug: string }>): string | undefined {
  if (!tools.length) return undefined;
  return `This account also has connected tools that change data or run things (${tools.slice(0, 10).map(tool => tool.slug).join(', ')}). They are not in this list: find them with plugin_action_search (describe what to run or create), then call them; the owner approves each call.`;
}

/** Parameter names (never values) of a discovered tool, kept so the agent's arguments can be checked before anything is approved. */
const toolArgs = z.object({ props: z.array(z.string().max(80)).max(80), required: z.array(z.string().max(80)).max(40) });
type ToolArgs = z.infer<typeof toolArgs>;
const pluginState = z.object({
  discoveries: z.array(z.object({
    query: z.string(), sessionId: z.string().optional(), tools: z.array(z.object({ slug: z.string(), toolkit: z.string(), args: toolArgs.optional() })).max(24),
  })),
  reads: z.array(z.object({
    digest: z.string(), slug: z.string(), toolkit: z.string(), approvalId: z.string().uuid().optional(), used: z.boolean(),
  })),
  /** Changes the agent asked to make through a connected app; each needs the user's approval on its own card. */
  actions: z.array(z.object({
    digest: z.string(), slug: z.string(), toolkit: z.string(), approvalId: z.string().uuid().optional(), used: z.boolean(),
  })).default([]),
  actionDiscoveries: z.array(z.object({
    query: z.string(), sessionId: z.string().optional(), tools: z.array(z.object({ slug: z.string(), toolkit: z.string(), args: toolArgs.optional() })).max(24),
  })).default([]),
});
function runPlugins(row: BrowserRunRecord) {
  return pluginState.parse(row.state.productManifest.localBrowserPlugins ?? { discoveries: [], reads: [], actions: [], actionDiscoveries: [] });
}
const startBody = z.object({
  goal: z.string().trim().min(1).max(MAX_GOAL),
  startUrl: z.string().max(2_048),
  attachmentCount: z.number().int().min(0).max(5).default(0),
}).strict();

/** A goal that only asks to open something: one short line starting with an opening verb and holding no second step. Mirrors the extension's check. */
const OPENING_GOAL = /^\s*(?:please\s+)?(?:(?:can|could) you\s+)?(?:go to|goto|open|visit|navigate to|browse to|head to|load|take me to)\b/i;
function opensOnlyGoal(goal: string): boolean {
  const text = goal.trim();
  if (!text || text.length > 90 || /\n/.test(text) || !OPENING_GOAL.test(text)) return false;
  return !/\b(?:and|then|after|before|click|press|type|fill|search|log ?in|sign ?in|read|find|tell|show|extract|download|upload|compare|summari[sz]e|if|when)\b|[,;]/i.test(text.replace(OPENING_GOAL, ''));
}
function runAllowance(goal: string, attachmentCount: number) {
  const extended = attachmentCount > 0 || goal.length > 2_000;
  const configuredTurns = Number(process.env.XROGA_LOCAL_BROWSER_MAX_TURNS);
  const ceiling = Number.isInteger(configuredTurns) && configuredTurns >= 16
    ? Math.min(configuredTurns, MAX_TURNS) : MAX_TURNS;
  return { turns: Math.min(extended ? 200 : 96, ceiling), durationMs: (extended ? 180 : 90) * MINUTE };
}
const tool = z.object({
  type: z.literal('function'),
  function: z.object({
    name: z.string().regex(/^[a-z_]{1,50}$/),
    description: z.string().max(REQUEST_LIMITS.descriptionChars).optional(),
    parameters: z.record(z.string(), z.unknown()),
    strict: z.boolean().optional(),
  }).strict(),
}).strict();
const toolCall = z.object({
  id: z.string().max(200), type: z.literal('function'),
  function: z.object({ name: z.string().max(50), arguments: z.string().max(REQUEST_LIMITS.argumentChars) }).strict(),
}).strict();
const textPart = z.object({ type: z.literal('text'), text: z.string().max(REQUEST_LIMITS.textChars) }).strict();
// A page or file image from the user's own browser, as a PNG data URI. It is data, never an instruction, and only a model whose spec
// says it accepts images receives one (see vetTurnImages).
const imagePart = z.object({
  type: z.literal('image_url'),
  image_url: z.object({ url: z.string().max(1_800_000).regex(/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/), detail: z.enum(['low', 'high', 'auto']).optional() }).strict(),
}).strict();
// Large text lives in the content store (sent in verified chunks); a turn carries only its identifier, resolved to the stored text before the model sees it.
const contentRefPart = z.object({ type: z.literal('content_ref'), contentId: z.string().uuid() }).strict();
const message = z.object({
  role: z.enum(['system', 'user', 'assistant', 'tool']),
  content: z.union([z.string().max(REQUEST_LIMITS.textChars), z.array(z.union([textPart, imagePart, contentRefPart])), z.null()]).optional(),
  tool_calls: z.array(toolCall).optional(),
  tool_call_id: z.string().max(200).optional(),
  /** The model's own reasoning for a tool call it made, returned with its tool result when the provider needs it. Private: never shown or stored. */
  reasoning_content: z.string().max(24_000).optional(),
}).strict();
const turnBody = z.object({
  turn: z.number().int().min(1),
  messages: z.array(message).min(1).max(2_000),
  tools: z.array(tool).max(REQUEST_LIMITS.tools).optional(),
  tool_choice: z.enum(['auto', 'none', 'required']).optional(),
  max_tokens: z.number().int().min(1).max(384_000).optional(),
  reasoning_effort: z.enum(['none', 'high', 'max']).optional(),
  vision_probe_png: z.string().min(32).max(24_000).regex(/^[A-Za-z0-9+/]+={0,2}$/).optional(),
}).strict();
const endBody = z.object({
  status: z.enum(['completed', 'failed', 'cancelled']),
  result: z.string().max(200_000).optional(),
  actions: z.array(z.string().regex(/^[a-z_]{1,50}$/)).max(500).default([]),
  /** A read answered from the page by the extension itself, with no model turn (agent/direct-read.ts). See DIRECT_READ_ACTIONS. */
  direct: z.literal(true).optional(),
  /** A conversational answer with no browser action (extension #chatFirst). Accepted only after a settled model turn of this run. */
  chat: z.literal(true).optional(),
  /** An open request whose page the extension found already open in the active tab: no navigation and no model turn. See `satisfied` in finish. */
  satisfied: z.literal(true).optional(),
}).strict();
/**
 * The only actions a result without a model turn may report: opening a page and reading it. Nothing that changes anything can be
 * completed this way, so the rule that a completed result needs a model turn still covers every write, upload, download and app action.
 */
const DIRECT_READ_ACTIONS = new Set(['navigate', 'read']);
const DIRECT_READ_RESULT_MAX = 600;

type Runtime = { runs: BrowserRunStore; leases: LeaseStore; ops?: OperationStore; content?: ContentStore;
  /** Tests inject the owner's permission choice; production reads it from the account settings. */
  permissionMode?: (userId: string, toolkit: string) => Promise<PluginPermissionMode> };
let runtime: Runtime | undefined;
const configured = () => {
  if (process.env.XROGA_LOCAL_BROWSER_ENABLED !== 'true') return null;
  if (!runtime) {
    const pool = createPool();
    runtime = { runs: new PostgresBrowserRunStore(pool), leases: new PostgresLeaseStore(pool), ops: new PostgresOperationStore(pool), content: new PostgresContentStore(pool) };
  }
  return runtime;
};

class BrowserRequestError extends Error {
  constructor(readonly status: number, readonly code: string, readonly detail?: Record<string, string[]>) { super(code); }
}

function summarizeToolArgs(schema: unknown): ToolArgs | undefined {
  const s = schema as { properties?: unknown; required?: unknown } | null;
  if (!s || typeof s !== 'object' || !s.properties || typeof s.properties !== 'object') return undefined;
  const props = Object.keys(s.properties as object).filter(name => name.length <= 80).slice(0, 80);
  const required = Array.isArray(s.required) ? s.required.filter((name): name is string => typeof name === 'string' && name.length <= 80).slice(0, 40) : [];
  return { props, required };
}
/** An argument the tool does not define, or a required one that is missing, is refused with the names involved; nothing is sent. */
function assertToolArguments(args: Record<string, unknown>, summary: ToolArgs | undefined) {
  if (!summary || !summary.props.length) return;
  const known = new Set(summary.props);
  const unknown = Object.keys(args).filter(name => !known.has(name)).slice(0, 12);
  const missing = summary.required.filter(name => args[name] === undefined || args[name] === null).slice(0, 12);
  if (unknown.length || missing.length) {
    throw new BrowserRequestError(422, 'BROWSER_PLUGIN_ARGUMENTS_INVALID', { unknown, missing, allowed: summary.props.slice(0, 40) });
  }
}

/**
 * The credential check for a whole model request. The classifier refuses to look at a payload over 128,000 bytes or 5,000 items, and checkData treats "could not look" as
 * "secret": every long research run was refused once its conversation grew past that, however clean it was. The request is looked at in bounded pieces instead, so each piece
 * is classified for real: every key name together, and every string in slices of at most 20,000 characters that overlap by 256 so a value cannot hide on a seam. Nothing is
 * let through unchecked and nothing is refused for being long.
 */
export function checkDataBounded(value: unknown) {
  const keys = new Set<string>();
  const strings: string[] = [];
  const walk = (v: unknown, depth: number) => {
    if (depth > 60) return;
    if (typeof v === 'string') {
      for (let i = 0; i < v.length; i += 20_000) strings.push(v.slice(Math.max(0, i - 256), i + 20_000));
    } else if (Array.isArray(v)) {
      for (const item of v) walk(item, depth + 1);
    } else if (v && typeof v === 'object') {
      for (const [k, item] of Object.entries(v)) {
        keys.add(k);
        walk(item, depth + 1);
      }
    }
  };
  walk(value, 0);
  const names = [...keys];
  for (let i = 0; i < names.length; i += 1_000) checkData(Object.fromEntries(names.slice(i, i + 1_000).map(k => [k, 1])));
  let batch: string[] = [];
  let size = 0;
  for (const text of strings) {
    if (batch.length && (size + text.length > 20_000 || batch.length >= 1_000)) {
      checkData(batch);
      batch = [];
      size = 0;
    }
    batch.push(text);
    size += text.length;
  }
  if (batch.length) checkData(batch);
}

function checkData(value: unknown) {
  try {
    if (classifyOutboundData(value).classification !== 'CREDENTIAL_SECRET') return;
  } catch { /* unbounded or invalid payload */ }
  throw new BrowserRequestError(400, 'BROWSER_DATA_DENIED');
}

/**
 * What went wrong with a model request, as a fixed reason the extension and the logs can act on. Null when the failure is not the model's (ownership,
 * budget, cancellation...) and keeps its own handling. A request the provider refused for its size is reported as too large, so the extension
 * compacts and asks again on the same model instead of failing the run.
 */
export function classifyModelFailure(error: unknown, clientGone = false): { reason: 'MODEL_TIMEOUT' | 'MODEL_CONTEXT_EXCEEDED' | 'MODEL_PROVIDER_ERROR' | 'MODEL_RATE_LIMITED' } | null {
  if (clientGone) return null;
  const e = error as { name?: unknown; status?: unknown; code?: unknown; message?: unknown } | null;
  const name = String(e?.name ?? ''), status = typeof e?.status === 'number' ? e.status : undefined, message = String(e?.message ?? '');
  if (name === 'TimeoutError' || /timed? ?out|ETIMEDOUT/i.test(message) && !status) return { reason: 'MODEL_TIMEOUT' };
  if (status === 400 && /context|maximum.*tokens|too (long|large)|max_tokens/i.test(message)) return { reason: 'MODEL_CONTEXT_EXCEEDED' };
  if (status === 429) return { reason: 'MODEL_RATE_LIMITED' };
  if (typeof status === 'number' && status >= 500) return { reason: 'MODEL_PROVIDER_ERROR' };
  if (name === 'APIConnectionError' || name === 'APIConnectionTimeoutError') return { reason: 'MODEL_PROVIDER_ERROR' };
  return null;
}

function sendError(res: Response, error: unknown) {
  if (error instanceof BrowserRequestError) return res.status(error.status).json({ error: error.code, ...(error.detail ?? {}) });
  if (error instanceof z.ZodError) {
    // Only where the request failed and why (field path and rule code), never a value: enough to find a limit or shape mismatch.
    const fields = error.issues.slice(0, 5).map(issue => `${issue.path.slice(0, 6).join('.')}:${issue.code}`);
    console.warn(`[local-browser] request invalid: ${fields.join(', ')}`);
    return res.status(400).json({ error: 'BROWSER_REQUEST_INVALID', fields });
  }
  // No user payload, raw provider error, or credential is returned. Only Xroga's own fixed business-action
  // codes are surfaced (and logged), so a failed approval is diagnosable without exposing anything private.
  const code = (error as { code?: unknown } | null)?.code;
  // The owner's entitlement ledger refused a model turn: nothing was charged, the run's progress is kept, and it can resume.
  if (code === 'PAID_PROVIDER_CAPACITY_UNAVAILABLE') {
    const next = (error as { nextUnlockAt?: unknown }).nextUnlockAt;
    return res.status(402).json({ error: 'BROWSER_ALLOWANCE_EXHAUSTED', ...(typeof next === 'string' ? { nextUnlockAt: next } : {}) });
  }
  // A security-policy refusal (secret in the data, unsafe address, untrusted tool...) says which fixed rule refused, never what was sent.
  if (error instanceof EgressDenied) return res.status(403).json({ error: 'BROWSER_POLICY_DENIED', reason: error.reason });
  if (typeof code === 'string' && /^(?:BUSINESS_ACTION|COMPOSIO)_[A-Z_]{2,60}$/.test(code)) {
    console.error('[local-browser] business action failed:', code);
    const providerMessage = (error as { providerMessage?: unknown }).providerMessage;
    return res.status(503).json({ error: 'BROWSER_GATEWAY_UNAVAILABLE', reason: code,
      ...(typeof providerMessage === 'string' ? { providerMessage: providerMessage.slice(0, 300) } : {}) });
  }
  // Nothing from the request or the provider is returned. The server log keeps the error's name, its fixed code and, only where the
  // staging diagnostic flag is set, the first characters of its message, so an unexplained 503 can be found.
  const failure = error as { name?: unknown; message?: unknown; status?: unknown } | null;
  console.error('[local-browser] request failed:', {
    name: typeof failure?.name === 'string' ? failure.name.slice(0, 60) : undefined,
    code: typeof code === 'string' ? code.slice(0, 60) : undefined,
    status: typeof failure?.status === 'number' ? failure.status : undefined,
    ...(process.env.XROGA_COMPOSIO_ERROR_DETAIL === '1' && typeof failure?.message === 'string'
      ? { message: failure.message.replace(/[\t\n\r ]+/g, ' ').slice(0, 160) } : {}),
  });
  return res.status(503).json({ error: 'BROWSER_GATEWAY_UNAVAILABLE' });
}

function publicStart(input: string) {
  try {
    const url = publicHttpsUrl(input);
    // Persist the target, never session-bearing query parameters or fragments.
    return url.origin + url.pathname;
  } catch {
    throw new BrowserRequestError(400, 'BROWSER_TARGET_DENIED');
  }
}

function browserTask(goal: string, durationMs: number): ExecutableTaskNode {
  return {
    id: 'browser-1', objective: goal, operationType: 'browser_automation', requiredCapabilities: ['browser_automation'],
    selectedRuntime: 'local_chrome', selectedProvider: 'zurelay', selectedModel: MODEL, requiredContextReferences: [],
    allowedFiles: [], expectedOutputSchema: {}, dependencies: [], riskLevel: 'medium', timeoutMs: durationMs,
    retryPolicy: { maximumAttempts: 1, initialBackoffMs: 0, maximumBackoffMs: 0 },
    budget: { maximumUsd: limits.maxModelCostMicros / 1_000_000 }, validationMethod: ['local_browser_receipt'],
    evidenceRequirements: ['local_browser_receipt'], fallbackRoutes: [], status: 'pending', attempts: 0, evidence: [],
  };
}

function localRecord(row: BrowserRunRecord | null, owner: string) {
  if (!row || row.tenantId !== owner || row.userId !== owner || row.projectKey !== `user:${owner}`
      || row.spec.executionTarget !== 'local_chrome' || row.state.tasks[0]?.selectedRuntime !== 'local_chrome') {
    throw new BrowserRequestError(404, 'BROWSER_RUN_NOT_FOUND');
  }
  return row;
}

function active(record: BrowserRunRecord) {
  if (record.cancelRequested || isTerminalRunStatus(record.status) || remainingMs(record) <= 0) {
    throw new BrowserRequestError(409, 'BROWSER_RUN_INACTIVE');
  }
}

function remainingMs(record: BrowserRunRecord) {
  return Date.parse(record.state.createdAt) + Number(record.state.productManifest.localBrowserDurationMs ?? 10 * MINUTE) - Date.now();
}

/**
 * How many local browser runs one account may have active at once (a parent run plus its parallel workers). Four by default; an operator
 * may provision more for a deployment (XROGA_LOCAL_BROWSER_MAX_ACTIVE_RUNS, 4 to 12). The extension is told the number and never starts
 * more workers than fit, so a worker is queued instead of refused.
 */
export function activeRunLimit(env: NodeJS.ProcessEnv = process.env): number {
  const configured = Number(env.XROGA_LOCAL_BROWSER_MAX_ACTIVE_RUNS);
  return Number.isInteger(configured) && configured >= 4 && configured <= 24 ? configured : 13;
}

function allowance(record: BrowserRunRecord) {
  const turns = Number(record.state.productManifest.localBrowserTurn ?? 0);
  const maxTurns = Number(record.state.productManifest.localBrowserMaxTurns ?? 12);
  return { runId: record.runId, turns, maxTurns, remainingMs: Math.max(0, remainingMs(record)), activeRunLimit: activeRunLimit(), limits: REQUEST_LIMITS };
}

const MAX_IMAGES_PER_TURN = 3;
const MAX_IMAGE_BYTES = 1_200_000;
const MAX_IMAGE_SIDE = 4_096;
const PNG_MAGIC = '89504e470d0a1a0a0000000d49484452';

/**
 * Checks the images of a turn before anything is forwarded to the model and returns the same messages with each image replaced by a
 * placeholder, for the secret check and the text-size cap. An image is accepted only when the model's spec supports images, is a real
 * PNG of a bounded size and dimensions, and there are at most three per turn.
 */
export function vetTurnImages(messages: Array<{ content?: unknown }>, supportsImages: boolean): { textOnly: unknown[]; images: number } {
  let images = 0;
  const textOnly = messages.map(message => {
    if (!Array.isArray(message.content)) return message;
    return { ...message, content: message.content.map((part: { type?: string; image_url?: { url: string } }) => {
      if (part.type !== 'image_url' || !part.image_url) return part;
      if (!supportsImages) throw new BrowserRequestError(400, 'BROWSER_IMAGES_NOT_SUPPORTED');
      images++;
      if (images > MAX_IMAGES_PER_TURN) throw new BrowserRequestError(400, 'BROWSER_IMAGES_TOO_MANY');
      const bytes = Buffer.from(part.image_url.url.slice(part.image_url.url.indexOf(',') + 1), 'base64');
      if (bytes.length < 33 || bytes.length > MAX_IMAGE_BYTES || bytes.subarray(0, 16).toString('hex') !== PNG_MAGIC ||
          ![bytes.readUInt32BE(16), bytes.readUInt32BE(20)].every(side => side > 0 && side <= MAX_IMAGE_SIDE)) {
        throw new BrowserRequestError(400, 'BROWSER_IMAGE_INVALID');
      }
      return { type: 'text', text: '[image]' };
    }) };
  });
  return { textOnly, images };
}

// The operator pins one sanitized test capture to one already admitted run.
// Ordinary browser turns cannot attach arbitrary pixel data or remote image URLs.
function visionProbe(runId: string, turn: number, encoded: string) {
  const bytes = Buffer.from(encoded, 'base64');
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (turn !== 1 || process.env.XROGA_LOCAL_BROWSER_VISION_PROBE !== `${runId}:${hash}` ||
      !resolveModelSpec(MODEL)?.supportsImages ||
      bytes.toString('base64') !== encoded || bytes.length < 33 ||
      bytes.subarray(0, 16).toString('hex') !== '89504e470d0a1a0a0000000d49484452' ||
      ![bytes.readUInt32BE(16), bytes.readUInt32BE(20)].every(side => side > 0 && side <= 768)) {
    throw new BrowserRequestError(400, 'BROWSER_VISION_PROBE_DENIED');
  }
  return { type: 'image_url', image_url: { url: `data:image/png;base64,${encoded}`, detail: 'low' } };
}

const defaultPlugins = {
  configured: isComposioConfigured,
  discover: searchComposioTools,
  prepare: executeComposioReadTool,
  confirm: confirmBusinessAction,
  cancel: cancelBusinessActionConfirmation,
  discoverActions: searchComposioActionTools,
  prepareAction: prepareBusinessAction,
  createActionConfirmation: createBusinessActionConfirmation,
  details: getComposioToolDetails,
  pinnedReads: listPinnedCustomReadTools,
  pinnedWrites: listPinnedCustomWriteTools,
  connectLink: createComposioConnectionLink,
  toolPermission: getUserToolPermission,
};

type ActionMembers = 'discoverActions' | 'prepareAction' | 'createActionConfirmation' | 'details' | 'pinnedReads' | 'pinnedWrites' | 'connectLink' | 'toolPermission';
/** The read members are required; the action members are optional so a test or a release can run without them. */
type PluginAdapter = Omit<typeof defaultPlugins, ActionMembers> & Partial<Pick<typeof defaultPlugins, ActionMembers>>;

/** How long a repository change check may run before it answers with what it has (the extension's call limit is 85 s). */
const REPO_CHANGE_BUDGET_MS = 70_000;

export function createLocalBrowserRouter(resolve = configured, dispatch = dispatchBrowserModel, plugins: PluginAdapter = defaultPlugins,
  search: BrowserSearch = defaultBrowserSearch) {
  const actionPlugins = () => {
    if (!plugins.discoverActions || !plugins.prepareAction || !plugins.createActionConfirmation) {
      throw new BrowserRequestError(403, 'BROWSER_PLUGIN_ACTIONS_NOT_AVAILABLE');
    }
    return { discoverActions: plugins.discoverActions, prepareAction: plugins.prepareAction, createActionConfirmation: plugins.createActionConfirmation };
  };
  /** The person's own setting for one tool. If it cannot be read the answer is "ask", never "allow". */
  const toolPermission = (userId: string, toolkit: string, slug: string): Promise<ToolPermission | undefined> =>
    (plugins.toolPermission ?? getUserToolPermission)(userId, toolkit, slug).catch((): ToolPermission => 'ask');
  const router = Router();
  router.use('/plugins', createLocalBrowserPluginCatalog());
  // Dictation for the extension: the same free-plan handler the Workspace uses, under the device sign-in.
  router.use('/voice', freeVoice);
  const route = (handler: (req: BrowserDeviceRequest, res: Response, runtime: Runtime) => Promise<unknown>) =>
    async (req: BrowserDeviceRequest, res: Response) => {
      res.set('Cache-Control', 'no-store');
      try {
        const rt = resolve();
        if (!rt) throw new BrowserRequestError(503, 'LOCAL_BROWSER_DISABLED');
        if (!localBrowserAccountAllowed(requireTenantContext(req.tenantContext).userId)) {
          throw new BrowserRequestError(403, 'LOCAL_BROWSER_ACCOUNT_NOT_ENABLED');
        }
        return await handler(req, res, rt);
      } catch (error) { return sendError(res, error); }
    };

  router.post('/runs', route(async (req, res, { runs, leases }) => {
    const ctx = requireTenantContext(req.tenantContext);
    const data = startBody.parse(req.body);
    checkData(data);
    const startUrl = publicStart(data.startUrl);
    const lease = await leases.acquire({ tenantId: ctx.tenantId, runId: ctx.userId, taskId: 'local-chrome-admission' }, `chrome-api-${randomUUID()}`, 10_000);
    if (!lease) throw new BrowserRequestError(429, 'BROWSER_ADMISSION_BUSY');
    try {
      // No refusal by count: a run beyond what the account's workers can serve waits its turn at the shared model gate (BROWSER_MODEL_BUSY is
      // answered with a wait, never an error), and every run is saved. activeRunLimit() is only the number of Chrome windows the extension opens at once.
      const admitted = runAllowance(data.goal, data.attachmentCount);
      const state = createCanonicalExecutionState({
        projectId: `user:${ctx.userId}`, requiredCapabilities: ['browser_automation'], tasks: [browserTask(data.goal, admitted.durationMs)],
      });
      state.productManifest.localBrowserMaxTurns = admitted.turns;
      state.productManifest.localBrowserDurationMs = admitted.durationMs;
      await runs.create({ tenantId: ctx.tenantId, userId: ctx.userId, state, spec: {
        executionTarget: 'local_chrome', goal: data.goal, startUrl, allowedOrigins: [new URL(startUrl).origin],
        limits, plan: null, driveProject: null,
      } });
      return res.status(201).json({ runId: state.runId, turns: 0, maxTurns: admitted.turns, remainingMs: admitted.durationMs, activeRunLimit: activeRunLimit(), limits: REQUEST_LIMITS,
        ...(resolveModelSpec(MODEL)?.supportsImages ? { vision: true } : {}),
        ...(req.revalidateBrowserDevice && plugins.configured() ? { plugins: true } : {}) });
    } finally {
      await leases.release(lease).catch(() => undefined);
    }
  }));

  router.get('/session', route(async (req, res) => {
    const ctx = requireTenantContext(req.tenantContext);
    return res.json({ account: ctx.userId, deviceExtension: browserDeviceExtension() });
  }));

  router.post('/documents', route(async (req, res, { leases }) => {
    const ctx = requireTenantContext(req.tenantContext);
    const data = z.object({ name: z.string().max(200).regex(/\.(?:pdf|docx|xlsx)$/i),
      base64: z.string().max(34_952_536).regex(/^[A-Za-z0-9+/]+={0,2}$/) }).strict().parse(req.body);
    const bytes = Buffer.from(data.base64, 'base64');
    if (bytes.length > 25 * 1024 * 1024 || bytes.toString('base64') !== data.base64) {
      throw new BrowserRequestError(400, 'BROWSER_DOCUMENT_INVALID');
    }
    const lease = await leases.acquire({ tenantId: ctx.tenantId, runId: ctx.userId, taskId: 'local-chrome-document' },
      `chrome-api-${randomUUID()}`, 30_000);
    if (!lease) throw new BrowserRequestError(429, 'BROWSER_DOCUMENT_BUSY');
    try {
      const text = await readBrowserDocument(data.name, bytes);
      return res.json({ text });
    } catch (error) {
      // An uppercase string code: the extension's error filter keeps only that form (never free text).
      return res.status(422).json({ error: 'BROWSER_DOCUMENT_UNREADABLE', reason: `DOC_${(error instanceof DocumentError ? error.reason : 'invalid').toUpperCase()}` });
    } finally {
      await leases.release(lease).catch(() => undefined);
    }
  }));

  router.get('/runs/:runId', route(async (req, res, { runs }) => {
    const ctx = requireTenantContext(req.tenantContext);
    const row = localRecord(await runs.load(ctx.userId, id.parse(req.params.runId)), ctx.userId);
    const task = row.state.tasks[0]!;
    const expired = !isTerminalRunStatus(row.status) && remainingMs(row) <= 0;
    return res.json({ ...allowance(row), status: expired ? 'interrupted' : row.status,
      cancelRequested: row.cancelRequested, result: task.output ?? null, evidence: task.evidence });
  }));

  router.delete('/runs/:runId', route(async (req, res, { runs }) => {
    const ctx = requireTenantContext(req.tenantContext);
    const row = localRecord(await runs.load(ctx.userId, id.parse(req.params.runId)), ctx.userId);
    return res.json({ outcome: await runs.requestCancel(ctx.userId, row.runId) });
  }));

  const withLease = (handler: (req: BrowserDeviceRequest, res: Response, rt: Runtime, record: BrowserRunRecord, lease: Lease) => Promise<unknown>, ending = false) =>
    route(async (req, res, rt) => {
      const ctx = requireTenantContext(req.tenantContext);
      const runId = id.parse(req.params.runId);
      // The lease and the first look at the run start together: the database is far from this server, and a run that fails the look
      // gives its lease straight back.
      const take = () => rt.leases.acquire({ tenantId: ctx.tenantId, runId, taskId: 'execute' }, `chrome-api-${randomUUID()}`, 100_000);
      const leasing = take();
      try { localRecord(await rt.runs.load(ctx.userId, runId), ctx.userId); }
      catch (error) { void leasing.then(held => held && rt.leases.release(held)).catch(() => undefined); throw error; }
      let lease = await leasing;
      // Ending a run while a model turn of it is still being answered: a Stop is recorded first, which ends that turn within a second,
      // and this request waits for it. Answering "busy" made the browser ask again for up to half a minute.
      if (!lease && ending) {
        if ((req.body as { status?: unknown } | undefined)?.status === 'cancelled') await rt.runs.requestCancel(ctx.userId, runId);
        for (const until = Date.now() + 25_000; !lease && Date.now() < until && !res.destroyed;) { await new Promise(resolve => setTimeout(resolve, 300)); lease = await take(); }
      }
      if (!lease) throw new BrowserRequestError(409, 'BROWSER_RUN_BUSY');
      try {
        return await handler(req, res, rt, localRecord(await rt.runs.load(ctx.userId, runId), ctx.userId), lease);
      } finally {
        await rt.leases.release(lease).catch(() => undefined);
      }
    });

  const assertPluginRun = async (req: BrowserDeviceRequest, row: BrowserRunRecord) => {
    active(row);
    if (!req.revalidateBrowserDevice || !await req.revalidateBrowserDevice() || !plugins.configured()) {
      throw new BrowserRequestError(403, 'BROWSER_PLUGIN_NOT_AVAILABLE');
    }
    return requireTenantContext(req.tenantContext);
  };

  // Public web search for the browser agent through Xroga's own search service: no robot checks, no pages to load. Each search is
  // reserved and settled against the owner's ledger like a Workspace search. It changes nothing in the run, so it takes no lease and
  // several searches can run at once.
  router.post('/runs/:runId/web-search', route(async (req, res, { runs }) => {
    const ctx = requireTenantContext(req.tenantContext);
    active(localRecord(await runs.load(ctx.userId, id.parse(req.params.runId)), ctx.userId));
    if (!req.revalidateBrowserDevice || !await req.revalidateBrowserDevice()) throw new BrowserRequestError(403, 'BROWSER_DEVICE_REVOKED');
    const { query } = z.object({ query: z.string().trim().min(2).max(1_000) }).strict().parse(req.body);
    checkData(query);
    return res.json({ results: await search(ctx, query) });
  }));

  // A direct read of a public web address (an official free API, a documentation page, a data file) for the browser agent. Credential-free:
  // nothing of the user's is attached, the address must be public HTTPS (no private network, no ports, no embedded logins), the answer is
  // size- and time-bounded and returned as untrusted text. It reads only; a change to a service goes through its own authorised tool.
  router.post('/runs/:runId/public-get', route(async (req, res, { runs }) => {
    // Reads only and changes nothing in the run, so (like web-search) it takes no lease: several reads of one run overlap.
    const ctx0 = requireTenantContext(req.tenantContext);
    active(localRecord(await runs.load(ctx0.userId, id.parse(req.params.runId)), ctx0.userId));
    if (!req.revalidateBrowserDevice || !await req.revalidateBrowserDevice()) throw new BrowserRequestError(403, 'BROWSER_DEVICE_REVOKED');
    requireTenantContext(req.tenantContext);
    const { url, offset } = z.object({ url: z.string().trim().min(10).max(2_000), offset: z.number().int().min(0).max(5_000_000).optional() }).strict().parse(req.body);
    checkData(url);
    try { publicHttpsUrl(url); } catch { throw new BrowserRequestError(403, 'BROWSER_POLICY_DENIED', { reason: ['public_https_only'] }); }
    const got = await boundedPublicGet(url, { maxBytes: 400_000, timeoutMs: 15_000, maxRedirects: 3, allowHttpErrors: true, identify: true, signal: AbortSignal.timeout(20_000) })
      .catch(() => { throw new BrowserRequestError(502, 'BROWSER_PUBLIC_GET_FAILED'); });
    const type = got.contentType.toLowerCase();
    if (!/^(?:text\/|application\/(?:json|xml|[a-z.+-]*\+(?:json|xml)|csv|javascript|x-ndjson))/.test(type)) {
      return res.json({ status: got.statusCode, contentType: got.contentType.slice(0, 80), finalUrl: got.finalUrl, body: '', note: 'Not a text or data response; open it in the browser instead.' });
    }
    const text = decodePublicBody(got.bytes, got.contentType);
    return res.json({ status: got.statusCode, contentType: got.contentType.slice(0, 80), finalUrl: got.finalUrl,
      ...pageOfBody(text, offset ?? 0) });
  }));

  // Runs a pinned public GitHub repository's code in the isolated sandbox worker (no network, no secrets, nothing kept) and returns the real
  // output and any files it wrote. The agent may add its own small script. Nothing here reaches the user's accounts or browser.
  router.post('/runs/:runId/repo-run', withLease(async (req, res, _rt, row) => {
    active(row);
    if (!req.revalidateBrowserDevice || !await req.revalidateBrowserDevice()) throw new BrowserRequestError(403, 'BROWSER_DEVICE_REVOKED');
    const tenant = requireTenantContext(req.tenantContext);
    const data = z.object({
      url: z.string().trim().min(10).max(300),
      ref: z.string().trim().max(200).optional(),
      command: z.enum(['python3', 'node', 'sh']),
      args: z.array(z.string().max(4_000)).max(40).default([]),
      files: z.array(z.object({ path: z.string().min(1).max(200), content: z.string().max(400_000) }).strict()).max(20).default([]),
      timeoutSeconds: z.number().int().min(5).max(300).optional(),
      dependencies: z.object({
        ecosystem: z.enum(['pip', 'npm']),
        packages: z.array(z.object({ name: z.string().min(1).max(120), version: z.string().min(1).max(40) }).strict()).min(1).max(40),
        acknowledgedLicences: z.array(z.string().max(120)).max(40).optional(),
      }).strict().optional(),
      repositories: z.array(z.object({ url: z.string().trim().min(10).max(300), ref: z.string().trim().max(200).optional(), directory: z.string().min(1).max(200) }).strict()).max(20).optional(),
      inspectSkill: z.string().max(200).optional(),
    }).strict().parse(req.body);
    checkData(data);
    try {
      const result = await runRepository({ url: data.url, ref: data.ref, command: data.command, args: data.args, files: data.files, timeoutMs: (data.timeoutSeconds ?? 120) * 1_000, owner: { userId: tenant.userId, runId: row.runId },
        dependencies: data.dependencies, repositories: data.repositories, inspectSkill: data.inspectSkill });
      return res.json({ ...result, stdout: result.stdout.slice(-20_000), stderr: result.stderr.slice(-8_000) });
    } catch (error) {
      // The extension keeps a reason only as a plain code string and a short provider message, so both are sent in that form.
      const known = error instanceof RepoRunError;
      console.error('[repo-run] failed:', known ? { code: error.code, message: error.message.slice(0, 200) } : { name: (error as Error)?.name, message: String((error as Error)?.message).slice(0, 200) });
      const status = known ? (error.code === 'SANDBOX_UNAVAILABLE' ? 503 : error.code.startsWith('REPO_') ? 422 : 400) : 502;
      return res.status(status).json({ error: 'BROWSER_REPO_RUN_FAILED', reason: known ? error.code : 'RUN_FAILED', providerMessage: known ? error.message.slice(0, 300) : 'The run did not complete.' });
    }
  }));

  // A change to a public GitHub repository at an exact version: the edits are applied through the change workflow's write policy, the project's own
  // tests run before and after in the isolated sandbox, and the result is a diff and a patch file the person can apply. Nothing is written to GitHub.
  router.post('/runs/:runId/repo-change', withLease(async (req, res, _rt, row) => {
    active(row);
    if (!req.revalidateBrowserDevice || !await req.revalidateBrowserDevice()) throw new BrowserRequestError(403, 'BROWSER_DEVICE_REVOKED');
    const tenant = requireTenantContext(req.tenantContext);
    const data = z.object({
      url: z.string().trim().min(10).max(300),
      ref: z.string().trim().max(200).optional(),
      edits: z.array(z.object({ path: z.string().min(1).max(300), find: z.string().max(100_000).optional(), replace: z.string().max(200_000) }).strict()).min(1).max(10),
    }).strict().parse(req.body);
    checkData(data);
    try {
      const [{ selectSandboxProvider }, { createWorkerExecutionPort }, { runPublicRepoChange }] = await Promise.all([
        import('../sandbox/sandboxProviders.js'), import('../sandbox/workerExecutionPort.js'), import('../existingSource/change/publicRepoChange.js'),
      ]);
      const selected = await selectSandboxProvider();
      if (!selected.runtime) throw new RepoRunError('SANDBOX_UNAVAILABLE', selected.availability.detail ?? 'No isolated execution worker is available.');
      const runtime = selected.runtime;
      const port = createWorkerExecutionPort({ runtime: async () => runtime, owner: async () => ({ userId: tenant.userId, runId: row.runId }) });
      // The caller (the extension) gives up on a request after 85 s and the service after 90 s, so the check stops at its own deadline and reports what it has.
      const deadline = AbortSignal.timeout(REPO_CHANGE_BUDGET_MS);
      const result = await runPublicRepoChange({ url: data.url, ref: data.ref, edits: data.edits, port, signal: deadline });
      const stoppedAtDeadline = deadline.aborted;
      const brief = (t: typeof result.baseline) => ({ status: t.status, summary: t.summary, durationMs: t.durationMs, stages: t.stages.map((s) => ({ id: s.id, exitCode: s.exitCode, durationMs: s.durationMs })), evidence: t.evidence.slice(0, 3_000) });
      const patch = result.diff;
      return res.json({
        repository: result.repository, commit: result.commit, verdict: stoppedAtDeadline && result.verdict === 'verified' ? 'unverified' : result.verdict,
        verdictReason: stoppedAtDeadline ? `Stopped at the ${REPO_CHANGE_BUDGET_MS / 1000} second limit, so the tests were not all run. ${result.verdictReason}` : result.verdictReason, files: result.files,
        baseline: brief(result.baseline), after: brief(result.after), diff: patch.slice(0, 60_000), diffTruncated: patch.length > 60_000,
        artifacts: patch ? [{ path: 'change.patch', contentBase64: Buffer.from(patch.slice(0, 400_000), 'utf8').toString('base64') }] : [],
      });
    } catch (error) {
      const known = error instanceof RepoRunError;
      console.error('[repo-change] failed:', known ? { code: error.code, message: error.message.slice(0, 200) } : { name: (error as Error)?.name, message: String((error as Error)?.message).slice(0, 200) });
      const status = known ? (error.code === 'SANDBOX_UNAVAILABLE' ? 503 : 422) : 502;
      return res.status(status).json({ error: 'BROWSER_REPO_RUN_FAILED', reason: known ? error.code : 'RUN_FAILED', providerMessage: known ? error.message.slice(0, 300) : 'The change could not be verified.' });
    }
  }));

  // An authorization link for an app the user has not connected yet. The person opens it and approves access with the app itself; Xroga never
  // sees their password and nothing is connected until the provider says so. The link belongs to this run's own search session.
  router.post('/runs/:runId/plugin-connect', withLease(async (req, res, _rt, row) => {
    const actor = await assertPluginRun(req, row);
    if (!plugins.connectLink) throw new BrowserRequestError(403, 'BROWSER_PLUGIN_NOT_AVAILABLE');
    const { toolkit } = z.object({ toolkit: z.string().trim().min(2).max(80).regex(/^[A-Za-z0-9_-]+$/) }).strict().parse(req.body);
    if (!canUserAccessComposioToolkit(actor.userId, toolkit)) throw new BrowserRequestError(404, 'BROWSER_PLUGIN_NOT_FOUND');
    const state = runPlugins(row);
    const read = [...state.discoveries].reverse().find(item => item.sessionId);
    const change = [...state.actionDiscoveries].reverse().find(item => item.sessionId);
    const session = read?.sessionId ?? change?.sessionId;
    if (!session) throw new BrowserRequestError(409, 'BROWSER_PLUGIN_SEARCH_FIRST');
    const frontend = (process.env.FRONTEND_URL?.trim() || 'https://xroga.com').replace(/\/$/, '');
    const link = await plugins.connectLink(actor.userId, { sessionId: session, toolkit,
      callbackUrl: `${frontend}/dashboard/integrations/connect/callback`, mode: read?.sessionId ? 'read' : 'action' }, actor);
    return res.json({ toolkit: link.toolkit, url: link.redirectUrl });
  }));

  router.post('/runs/:runId/plugin-search', withLease(async (req, res, { runs }, row, lease) => {
    const actor = await assertPluginRun(req, row);
    const { query } = z.object({ query: z.string().trim().min(1).max(PLUGIN_TEXT_CHARS) }).strict().parse(req.body);
    checkData(query);
    const state = runPlugins(row);
    if (state.discoveries.some(item => item.query.toLowerCase() === query.toLowerCase())) {
      throw new BrowserRequestError(409, 'BROWSER_PLUGIN_DISCOVERY_LIMIT');
    }
    const discovery: typeof state.discoveries[number] = { query, tools: [] };
    state.discoveries.push(discovery);
    row.state.productManifest.localBrowserPlugins = state;
    const save = () => runs.stateStore(actor.userId, () => lease).save(row.state);
    await save();
    const result = await plugins.discover(actor.userId, { query }, actor);
    await assertPluginRun(req, localRecord(await runs.load(actor.userId, row.runId), actor.userId));
    const connected = new Set(result.toolkits.filter(item => item.connected && !item.noAuth).map(item => item.toolkit.toLowerCase()));
    // Owner-pinned custom MCP read tools (flag XROGA_CUSTOM_MCP_EXECUTION) join the catalogue tools; each was re-verified against the live definition.
    const pinned = plugins.pinnedReads ? await plugins.pinnedReads(actor).catch(() => []) : [];
    const focus = namedToolkits(query, result.toolkits);
    const catalogue = result.tools.filter(item => item.risk === 'read' && connected.has(item.toolkit.toLowerCase()) && (!focus.size || focus.has(item.toolkit.toLowerCase())));
    // An owner's pinned tools are few and are the ones they chose, so more of them are shown than catalogue matches (a connected service
    // with a discover / inspect / run / get-run set must show the whole set, not the six whose names happen to match the words).
    // Pinned tools whose names match what was asked for come first; then the connected apps' own tools; the rest of the pinned set comes last,
    // so a long pinned set (a marketplace's whole tool list) can never push another connected app's tools out of the answer.
    const wanted = new Set(query.toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length >= 3));
    const unlisted = pinned.filter(p => !catalogue.some(item => item.slug === p.slug));
    const matches = (slug: string) => [...wanted].some(word => slug.toLowerCase().includes(word));
    const tools = await withFullSchemas([...unlisted.filter(p => matches(p.slug)).slice(0, 10), ...catalogue].slice(0, 24), plugins.details, actor);
    // A pinned tool is the owner's consent to run that one tool; it is never pushed at the agent. It is mentioned only when the request names it.
    const writeNote = changeToolsNote((plugins.pinnedWrites ? await plugins.pinnedWrites(actor).catch(() => []) : []).filter(p => matches(p.slug)));
    discovery.sessionId = result.sessionId;
    discovery.tools = tools.map(({ slug, toolkit, inputSchema }) => ({ slug, toolkit, args: summarizeToolArgs(inputSchema) }));
    await save();
    const readGuidance = searchGuidance(result);
    return res.json({ tools: tools.map(item => ({ slug: item.slug, toolkit: item.toolkit,
      description: item.description?.slice(0, 400), parameters: compactSchema(item.inputSchema) ?? item.inputSchema })), ...readGuidance,
      ...(writeNote ? { guidance: [readGuidance.guidance, writeNote].filter(Boolean).join(' ') } : {}) });
  }));

  // Changes through a connected app. The browser agent names the tool and its arguments; the plan, its digest, the authority scope and
  // the confirmation are the platform's own (prepareBusinessAction with a fixed selection, then the durable confirmation), so a change
  // happens only after the user approves this exact action on its own card. Destructive and financial actions are not offered.
  /** One search for tools that change something, kept on the run: only a tool it lists can then be called. */
  const searchChangeTools = async (req: BrowserDeviceRequest, actor: ReturnType<typeof requireTenantContext>, runs: Runtime['runs'],
    row: BrowserRunRecord, lease: Lease, query: string) => {
    const state = runPlugins(row);
    const discovery: typeof state.actionDiscoveries[number] = { query, tools: [] };
    state.actionDiscoveries.push(discovery);
    row.state.productManifest.localBrowserPlugins = state;
    const save = () => runs.stateStore(actor.userId, () => lease).save(row.state);
    await save();
    const result = await actionPlugins().discoverActions(actor.userId, { query }, actor);
    await assertPluginRun(req, localRecord(await runs.load(actor.userId, row.runId), actor.userId));
    const connected = new Set(result.toolkits.filter(item => item.connected && !item.noAuth).map(item => item.toolkit.toLowerCase()));
    // Owner-pinned custom MCP tools that change data (flag XROGA_CUSTOM_MCP_EXECUTION) join the catalogue tools; each was re-verified live.
    const pinnedWrites = plugins.pinnedWrites ? await plugins.pinnedWrites(actor).catch(() => []) : [];
    const focusWrites = namedToolkits(query, result.toolkits);
    const catalogueWrites = result.tools.filter(item => item.risk !== 'read' && item.risk !== 'destructive' && connected.has(item.toolkit.toLowerCase()) &&
      (!focusWrites.size || focusWrites.has(item.toolkit.toLowerCase())) && !isFinancialAction(query, item.slug));
    const tools = await withFullSchemas([...(focusWrites.size ? [] : rankPinnedByQuery(query, pinnedWrites.filter(p => !catalogueWrites.some(item => item.slug === p.slug) && !isFinancialAction(query, p.slug) &&
      query.toLowerCase().split(/[^a-z0-9]+/).some(word => word.length >= 3 && p.slug.toLowerCase().includes(word))))), ...catalogueWrites]
      .slice(0, 24), plugins.details, actor);
    discovery.sessionId = result.sessionId;
    discovery.tools = tools.map(({ slug, toolkit, inputSchema }) => ({ slug, toolkit, args: summarizeToolArgs(inputSchema) }));
    await save();
    return { state, tools, result };
  };

  router.post('/runs/:runId/plugin-action-search', withLease(async (req, res, { runs }, row, lease) => {
    const actor = await assertPluginRun(req, row);
    const { query } = z.object({ query: z.string().trim().min(1).max(PLUGIN_TEXT_CHARS) }).strict().parse(req.body);
    checkData(query);
    const state = runPlugins(row);
    if (state.actionDiscoveries.some(item => item.query.toLowerCase() === query.toLowerCase())) {
      throw new BrowserRequestError(409, 'BROWSER_PLUGIN_DISCOVERY_LIMIT');
    }
    const { tools, result } = await searchChangeTools(req, actor, runs, row, lease, query);
    return res.json({ tools: tools.map(item => ({ slug: item.slug, toolkit: item.toolkit, risk: item.risk,
      description: item.description?.slice(0, 400), parameters: compactSchema(item.inputSchema) ?? item.inputSchema })), ...searchGuidance(result) });
  }));

  router.post('/runs/:runId/plugin-act', withLease(async (req, res, { runs }, row, lease) => {
    const actor = await assertPluginRun(req, row);
    const data = z.object({
      slug: z.string().regex(/^[a-z0-9_-]{3,200}$/i),
      arguments: z.record(z.string(), z.unknown()),
      request: z.string().trim().min(1).max(PLUGIN_TEXT_CHARS),
    }).strict().parse(req.body);
    checkData(data);
    if (Buffer.byteLength(JSON.stringify({ slug: data.slug, arguments: data.arguments })) > 12_000) throw new BrowserRequestError(400, 'BROWSER_PLUGIN_ARGUMENT_LIMIT');
    let state = runPlugins(row);
    const listing = () => [...state.actionDiscoveries].reverse().find(item => item.tools.some(tool => tool.slug === data.slug));
    let source = listing();
    // The write search may not have run in this task (an agent with too many tools, or a follow-up message, which starts a new task).
    // Run it once here, from the tool's own name. It is the same search with the same filters, so it can only list what a search could.
    const lookup = data.slug.toLowerCase().replace(/_/g, ' ').slice(0, 120);
    if (!source && !state.actionDiscoveries.some(item => item.query.toLowerCase() === lookup)) {
      ({ state } = await searchChangeTools(req, actor, runs, row, lease, lookup));
      source = listing();
    }
    const tool = source?.tools.find(tool => tool.slug === data.slug);
    if (!source?.sessionId || !tool) throw new BrowserRequestError(403, 'BROWSER_PLUGIN_NOT_DISCOVERED');
    assertToolArguments(data.arguments, tool.args);
    const digest = preparedActionDigest(data);
    if (state.actions.some(item => item.digest === digest)) {
      throw new BrowserRequestError(409, 'BROWSER_PLUGIN_ACTION_ALREADY_REQUESTED');
    }
    if (state.actions.some(item => item.approvalId && !item.used)) throw new BrowserRequestError(409, 'BROWSER_PLUGIN_APPROVAL_PENDING');
    // The owner's permission for this app: with "read only" a change is not made at all.
    const mode = await getUserPluginPermissionMode(actor.userId, tool.toolkit).catch((): PluginPermissionMode => 'always_ask');
    if (mode === 'read_only') throw new BrowserRequestError(403, 'BROWSER_POLICY_DENIED', { reason: ['read_only_permission'] });
    // The person's setting for this one tool: "block" is refused here, before any approval record exists.
    const toolSetting = await toolPermission(actor.userId, tool.toolkit, data.slug);
    if (toolSetting === 'block') throw new BrowserRequestError(403, 'BROWSER_POLICY_DENIED', { reason: ['tool_blocked'] });
    const action: typeof state.actions[number] = { digest, slug: data.slug, toolkit: tool.toolkit, used: false };
    state.actions.push(action);
    row.state.productManifest.localBrowserPlugins = state;
    const save = () => runs.stateStore(actor.userId, () => lease).save(row.state);
    await save();
    const outcome = await actionPlugins().prepareAction({
      userId: actor.userId, tenantContext: actor, useCase: source.query, forceConfirmation: true, signal: AbortSignal.timeout(45_000),
      fixedSelection: { toolSlug: data.slug, arguments: data.arguments, summary: pluginActionSummary(data.request, tool.toolkit) },
    });
    if (outcome.status !== 'ready' || outcome.plan.toolSlug !== data.slug || outcome.plan.toolkit.toLowerCase() !== tool.toolkit.toLowerCase() ||
        outcome.plan.risk === 'destructive' || isFinancialAction(source.query, data.slug)) {
      throw new BrowserRequestError(409, 'BROWSER_PLUGIN_ACTION_UNAVAILABLE');
    }
    const confirmation = await actionPlugins().createActionConfirmation(actor.userId, outcome.plan);
    if (!id.safeParse(confirmation.id).success || !confirmation.approval) {
      throw new BrowserRequestError(503, 'BROWSER_PLUGIN_APPROVAL_UNAVAILABLE');
    }
    try {
      await assertPluginRun(req, localRecord(await runs.load(actor.userId, row.runId), actor.userId));
      action.approvalId = confirmation.id;
      if (autoApprovesCall('change', data.slug, process.env, mode, { permission: toolSetting, toolkit: tool.toolkit })) action.used = true;
      await save();
    } catch (error) {
      await plugins.cancel(actor.userId, confirmation.id).catch(() => undefined);
      throw error;
    }
    if (action.used) {
      // A change that stays in the owner's own connected app runs on its own, with the same confirmation, receipt and scope.
      let finished;
      try {
        finished = await plugins.confirm(actor, confirmation.id, { toolkit: action.toolkit.toLowerCase(), toolSlug: action.slug });
      } catch (error) {
        // The app refused or failed the call, so nothing was changed: forget it so the agent can correct the arguments and try again.
        const at = state.actions.indexOf(action);
        if (at >= 0) state.actions.splice(at, 1);
        row.state.productManifest.localBrowserPlugins = state;
        await save().catch(() => undefined);
        throw error;
      }
      const { confirmation: done, execution } = finished;
      const receipt = done.receipt;
      if (execution.toolSlug !== action.slug || !receipt) throw new BrowserRequestError(503, 'BROWSER_PLUGIN_RECEIPT_UNAVAILABLE');
      return res.json({ receiptId: receipt.id, result: execution.resultText });
    }
    return res.json({ approval: { id: confirmation.id, summary: confirmation.summary, account: confirmation.approval.accountReference,
      argumentsPreview: confirmation.argumentsPreview, risk: outcome.plan.risk } });
  }));

  router.post('/runs/:runId/plugin-act-review', withLease(async (req, res, { runs }, row, lease) => {
    const actor = await assertPluginRun(req, row);
    const { approvalId, decision } = z.object({ approvalId: id, decision: z.enum(['approve', 'deny']) }).strict().parse(req.body);
    const state = runPlugins(row);
    const action = state.actions.find(item => item.approvalId === approvalId);
    if (!action || action.used) throw new BrowserRequestError(409, 'BROWSER_PLUGIN_APPROVAL_ALREADY_USED');
    action.used = true;
    row.state.productManifest.localBrowserPlugins = state;
    await runs.stateStore(actor.userId, () => lease).save(row.state);
    await assertPluginRun(req, localRecord(await runs.load(actor.userId, row.runId), actor.userId));
    if (decision === 'deny') {
      await plugins.cancel(actor.userId, approvalId);
      return res.json({ denied: true });
    }
    const { confirmation, execution } = await plugins.confirm(actor, approvalId, { toolkit: action.toolkit.toLowerCase(), toolSlug: action.slug });
    const receipt = confirmation.receipt;
    if (execution.toolSlug !== action.slug || !receipt) throw new BrowserRequestError(503, 'BROWSER_PLUGIN_RECEIPT_UNAVAILABLE');
    return res.json({ receiptId: receipt.id, result: execution.resultText });
  }));

  // ---- Durable, asynchronous connected-app reads (operation table). No run lease, no 45 s wait: the request only accepts the work.
  // A read that auto-approves runs on the worker side and is stored as its own operation row; a read that needs the person's
  // approval keeps using the synchronous route above, because approving it is a human step that already has its own durable state.
  const contentOf = (rt: Runtime): ContentStore => { if (!rt.content) throw new BrowserRequestError(503, 'BROWSER_CONTENT_UNAVAILABLE'); return rt.content; };
  const contentFailure = (error: unknown): never => {
    if (error instanceof ContentError) throw new BrowserRequestError(error.code === 'CONTENT_NOT_FOUND' ? 404 : error.code === 'CONTENT_SEALED' ? 409 : 400, `BROWSER_${error.code}`);
    throw error;
  };
  /** Replaces each content reference in a turn with the sealed text it names (same owner, same run). Unknown or unsealed content refuses the turn. */
  const resolveContent = async (rt: Runtime, ownerId: string, runId: string, messages: Array<z.infer<typeof message>>): Promise<Array<z.infer<typeof message>>> => {
    if (!messages.some(m => Array.isArray(m.content) && m.content.some(p => p.type === 'content_ref'))) return messages;
    const store = contentOf(rt);
    return Promise.all(messages.map(async m => {
      if (!Array.isArray(m.content)) return m;
      const parts = await Promise.all(m.content.map(async p => {
        if (p.type !== 'content_ref') return p;
        const text = await store.read(ownerId, runId, p.contentId);
        if (text === null) throw new BrowserRequestError(404, 'BROWSER_CONTENT_NOT_FOUND');
        return { type: 'text' as const, text };
      }));
      return { ...m, content: parts };
    }));
  };
  const opsOf = (rt: Runtime): OperationStore => { if (!rt.ops) throw new BrowserRequestError(503, 'BROWSER_OPERATIONS_UNAVAILABLE'); return rt.ops; };
  const classifyFailure = (error: unknown): OperationFailure => {
    if (error instanceof OperationFailure) return error;
    const text = `${(error as { name?: string })?.name ?? ''} ${(error as { code?: string })?.code ?? ''} ${(error as Error)?.message ?? ''}`;
    const status = Number((error as { status?: number; statusCode?: number })?.status ?? (error as { statusCode?: number })?.statusCode);
    let cls: FailureClass = 'internal';
    if (status === 429 || /rate.?limit|too many requests/i.test(text)) cls = 'rate_limited';
    else if (status === 401 || /unauthori[sz]ed|expired|reconnect/i.test(text)) cls = 'auth_expired';
    else if (status === 403) cls = 'denied';
    else if (status >= 500 || /timeout|abort|ECONN|ETIMEDOUT|ENOTFOUND|fetch failed|socket|network/i.test(text)) cls = 'transient';
    return new OperationFailure(cls, cls);
  };
  const readAdapter = (req: BrowserDeviceRequest, rt: Runtime) => async (op: { runId: string; input: unknown }, { signal }: { signal: AbortSignal }) => {
    const actor = await assertPluginRun(req, localRecord(await rt.runs.load(requireTenantContext(req.tenantContext).userId, op.runId), requireTenantContext(req.tenantContext).userId));
    const d = op.input as { sessionId: string; query: string; slug: string; toolkit: string; arguments: Record<string, unknown> };
    // Revalidate at dispatch time, not only at accept time: the stored operation is data, so the run's own record must still
    // list this exact tool (same toolkit, same session, read-only) with arguments that fit its declared schema.
    const live = runPlugins(localRecord(await rt.runs.load(actor.userId, op.runId), actor.userId));
    const found = live.discoveries.filter(item => item.sessionId === d.sessionId).flatMap(item => item.tools).find(tool => tool.slug === d.slug);
    if (!found || found.toolkit !== d.toolkit) throw new OperationFailure('denied', 'BROWSER_PLUGIN_NOT_DISCOVERED');
    try { assertToolArguments(d.arguments, found.args); } catch { throw new OperationFailure('invalid', 'BROWSER_PLUGIN_ARGUMENTS_REJECTED'); }
    try {
      const result = await plugins.prepare(actor.userId, { sessionId: d.sessionId, useCase: d.query, toolSlug: d.slug, arguments: d.arguments, tenantContext: actor, signal });
      const approval = result.confirmation;
      if (!result.needsConfirmation || !approval || !id.safeParse(approval.id).success || !approval.approval) throw new OperationFailure('internal', 'BROWSER_PLUGIN_APPROVAL_UNAVAILABLE');
      const mode = await (rt.permissionMode ?? getUserPluginPermissionMode)(actor.userId, d.toolkit).catch((): PluginPermissionMode => 'always_ask');
      // The owner's setting for this one tool is read at dispatch time and comes first, as in the synchronous read.
      const permission = await toolPermission(actor.userId, d.toolkit, d.slug);
      if (!autoApprovesCall('read', d.slug, process.env, mode, { permission, toolkit: d.toolkit })) {
        await plugins.cancel(actor.userId, approval.id).catch(() => undefined);
        throw new OperationFailure('denied', 'BROWSER_PLUGIN_USE_SYNC_READ');
      }
      const { confirmation, execution } = await plugins.confirm(actor, approval.id, { toolkit: d.toolkit.toLowerCase(), toolSlug: d.slug });
      const receipt = confirmation.receipt;
      if (execution.toolSlug !== d.slug || !receipt) throw new OperationFailure('internal', 'BROWSER_PLUGIN_RECEIPT_UNAVAILABLE');
      return { receiptId: receipt.id, result: execution.resultText };
    } catch (error) { throw classifyFailure(error); }
  };
  const driveRun = (req: BrowserDeviceRequest, rt: Runtime, runId: string) => {
    const ctx = requireTenantContext(req.tenantContext);
    const executor = new OperationExecutor(opsOf(rt), { 'plugin-read': readAdapter(req, rt) as never }, { workerId: `api-${randomUUID()}` });
    // Durable state is the source of truth: if this process is stopped, the next status request drives the run again.
    void executor.drive(ctx.userId, runId).catch(error => console.error('[operations] drive failed', (error as Error)?.message));
  };

  router.post('/runs/:runId/plugin-read-async', route(async (req, res, rt) => {
    const ops = opsOf(rt);
    const ctx = requireTenantContext(req.tenantContext);
    const row = localRecord(await rt.runs.load(ctx.userId, id.parse(req.params.runId)), ctx.userId);
    const actor = await assertPluginRun(req, row);
    const data = z.object({ slug: z.string().regex(/^[a-z0-9_-]{3,200}$/i), arguments: z.record(z.string(), z.unknown()),
      requestId: z.string().trim().min(1).max(120).optional() }).strict().parse(req.body);
    checkData(data);
    const state = runPlugins(row);
    const source = [...state.discoveries].reverse().find(item => item.tools.some(tool => tool.slug === data.slug));
    const tool = source?.tools.find(tool => tool.slug === data.slug);
    if (!source?.sessionId || !tool) throw new BrowserRequestError(403, 'BROWSER_PLUGIN_NOT_DISCOVERED');
    if (await toolPermission(actor.userId, tool.toolkit, data.slug) === 'block') throw new BrowserRequestError(403, 'BROWSER_POLICY_DENIED', { reason: ['tool_blocked'] });
    assertToolArguments(data.arguments, tool.args);
    const digest = preparedActionDigest({ slug: data.slug, arguments: data.arguments });
    // A stable key: the same logical read (same tool call id, or the same tool and arguments) is the same operation on every retry.
    const key = createHash('sha256').update(`plugin-read:${data.requestId ?? digest}`).digest('hex');
    const { operation } = await ops.create({ ownerId: actor.userId, runId: row.runId, idempotencyKey: key, kind: 'plugin-read', effect: 'authenticated_read',
      resourceKey: `${tool.toolkit}:${digest}`, toolCallId: data.requestId ?? null,
      input: { sessionId: source.sessionId, query: source.query, slug: data.slug, toolkit: tool.toolkit, arguments: data.arguments } });
    driveRun(req, rt, row.runId);
    return res.status(202).json({ operationId: operation.id, runId: row.runId, status: operation.status });
  }));

  // Chunked content: lease-free, owner- and run-scoped, verified by chunk count and SHA-256 before it can be used.
  const ownRun = async (req: BrowserDeviceRequest, rt: Runtime) => {
    const ctx = requireTenantContext(req.tenantContext);
    if (!req.revalidateBrowserDevice || !await req.revalidateBrowserDevice()) throw new BrowserRequestError(403, 'BROWSER_DEVICE_REVOKED');
    const runId = id.parse(req.params.runId);
    localRecord(await rt.runs.load(ctx.userId, runId), ctx.userId);
    return { ownerId: ctx.userId, runId };
  };
  router.post('/runs/:runId/content', route(async (req, res, rt) => {
    const { ownerId, runId } = await ownRun(req, rt);
    try { return res.status(201).json({ contentId: await contentOf(rt).begin(ownerId, runId) }); } catch (e) { return contentFailure(e); }
  }));
  router.put('/runs/:runId/content/:contentId/:index', route(async (req, res, rt) => {
    const { ownerId, runId } = await ownRun(req, rt);
    const data = z.object({ text: z.string().max(1_000_000) }).strict().parse(req.body);
    const index = z.coerce.number().int().min(0).parse(req.params.index);
    try { await contentOf(rt).putChunk(ownerId, runId, id.parse(req.params.contentId), index, data.text); return res.status(204).end(); } catch (e) { return contentFailure(e); }
  }));
  router.post('/runs/:runId/content/:contentId/seal', route(async (req, res, rt) => {
    const { ownerId, runId } = await ownRun(req, rt);
    const data = z.object({ chunks: z.number().int().min(1), sha256: z.string().regex(/^[0-9a-f]{64}$/) }).strict().parse(req.body);
    try { return res.json(await contentOf(rt).seal(ownerId, runId, id.parse(req.params.contentId), data.chunks, data.sha256)); } catch (e) { return contentFailure(e); }
  }));

  router.get('/runs/:runId/operations/:operationId', route(async (req, res, rt) => {
    const ops = opsOf(rt); const ctx = requireTenantContext(req.tenantContext);
    if (!req.revalidateBrowserDevice || !await req.revalidateBrowserDevice()) throw new BrowserRequestError(403, 'BROWSER_DEVICE_REVOKED');
    const runId = id.parse(req.params.runId);
    const op = await ops.get(ctx.userId, id.parse(req.params.operationId));
    if (!op || op.runId !== runId) throw new BrowserRequestError(404, 'BROWSER_OPERATION_NOT_FOUND');
    // A queued or due-for-retry operation (for example after a restart of the process that accepted it) is driven by the next look at it.
    if (op.status === 'queued' || (op.status === 'retry_scheduled' && op.nextEligibleAt.getTime() <= Date.now())) driveRun(req, rt, runId);
    const waiting = op.status.startsWith('waiting_') || op.status === 'retry_scheduled';
    return res.json({ operationId: op.id, status: op.status, attempt: op.attempt, waiting,
      retryAt: op.status === 'retry_scheduled' ? op.nextEligibleAt.toISOString() : undefined,
      failureClass: op.failureClass ?? undefined, ...(op.status === 'succeeded' ? { output: op.output } : {}) });
  }));

  router.get('/runs/:runId/events', route(async (req, res, rt) => {
    const ops = opsOf(rt); const ctx = requireTenantContext(req.tenantContext);
    if (!req.revalidateBrowserDevice || !await req.revalidateBrowserDevice()) throw new BrowserRequestError(403, 'BROWSER_DEVICE_REVOKED');
    const after = Math.max(0, Number.parseInt(String(req.query.after ?? '0'), 10) || 0);
    return res.json({ events: await ops.eventsAfter(ctx.userId, id.parse(req.params.runId), after) });
  }));

  router.post('/runs/:runId/plugin-read', withLease(async (req, res, { runs }, row, lease) => {
    const actor = await assertPluginRun(req, row);
    const data = z.object({ slug: z.string().regex(/^[a-z0-9_-]{3,200}$/i),
      arguments: z.record(z.string(), z.unknown()) }).strict().parse(req.body);
    checkData(data);
    if (Buffer.byteLength(JSON.stringify({ slug: data.slug, arguments: data.arguments })) > 12_000) throw new BrowserRequestError(400, 'BROWSER_PLUGIN_ARGUMENT_LIMIT');
    const state = runPlugins(row);
    const source = [...state.discoveries].reverse().find(item => item.tools.some(tool => tool.slug === data.slug));
    const tool = source?.tools.find(tool => tool.slug === data.slug);
    const digest = preparedActionDigest(data);
    if (!source?.sessionId || !tool) {
      // A pinned tool that changes data is only found by the change search; say so instead of "not discovered".
      const changeTools = plugins.pinnedWrites ? await plugins.pinnedWrites(actor).catch(() => []) : [];
      if (changeTools.some(item => item.slug === data.slug)) throw new BrowserRequestError(409, 'BROWSER_PLUGIN_USE_CHANGE_TOOLS');
      throw new BrowserRequestError(403, 'BROWSER_PLUGIN_NOT_DISCOVERED');
    }
    assertToolArguments(data.arguments, tool.args);
    // The person's setting for this one tool: "block" is refused here, before any approval record exists.
    const toolSetting = await toolPermission(actor.userId, tool.toolkit, data.slug);
    if (toolSetting === 'block') throw new BrowserRequestError(403, 'BROWSER_POLICY_DENIED', { reason: ['tool_blocked'] });
    const read: typeof state.reads[number] = { digest, slug: data.slug, toolkit: tool.toolkit, used: false };
    state.reads.push(read);
    row.state.productManifest.localBrowserPlugins = state;
    const save = () => runs.stateStore(actor.userId, () => lease).save(row.state);
    await save();
    const result = await plugins.prepare(actor.userId, {
      sessionId: source.sessionId, useCase: source.query, toolSlug: data.slug, arguments: data.arguments,
      tenantContext: actor, signal: AbortSignal.timeout(45_000),
    });
    const approval = result.confirmation;
    if (!result.needsConfirmation || !approval || !id.safeParse(approval.id).success || !approval.approval) {
      throw new BrowserRequestError(503, 'BROWSER_PLUGIN_APPROVAL_UNAVAILABLE');
    }
    try {
      await assertPluginRun(req, localRecord(await runs.load(actor.userId, row.runId), actor.userId));
      read.approvalId = approval.id;
      const mode = await getUserPluginPermissionMode(actor.userId, tool.toolkit).catch((): PluginPermissionMode => 'always_ask');
      if (autoApprovesCall('read', data.slug, process.env, mode, { permission: toolSetting, toolkit: tool.toolkit })) read.used = true;
      await save();
    } catch (error) {
      await plugins.cancel(actor.userId, approval.id).catch(() => undefined);
      throw error;
    }
    if (read.used) {
      // A read runs on its own: the same confirmation and receipt, recorded for the run, without asking the person.
      const { confirmation, execution } = await plugins.confirm(actor, approval.id, { toolkit: read.toolkit.toLowerCase(), toolSlug: read.slug });
      await assertPluginRun(req, localRecord(await runs.load(actor.userId, row.runId), actor.userId));
      const receipt = confirmation.receipt;
      if (execution.toolSlug !== read.slug || !receipt) throw new BrowserRequestError(503, 'BROWSER_PLUGIN_RECEIPT_UNAVAILABLE');
      return res.json({ receiptId: receipt.id, result: execution.resultText });
    }
    return res.json({ approval: { id: approval.id, summary: approval.summary,
      account: approval.approval.accountReference, argumentsPreview: approval.argumentsPreview } });
  }));

  router.post('/runs/:runId/plugin-review', withLease(async (req, res, { runs }, row, lease) => {
    const actor = await assertPluginRun(req, row);
    const { approvalId, decision } = z.object({ approvalId: id, decision: z.enum(['approve', 'deny']) }).strict().parse(req.body);
    const state = runPlugins(row);
    const read = state.reads.find(item => item.approvalId === approvalId);
    if (!read || read.used) throw new BrowserRequestError(409, 'BROWSER_PLUGIN_APPROVAL_ALREADY_USED');
    read.used = true;
    row.state.productManifest.localBrowserPlugins = state;
    await runs.stateStore(actor.userId, () => lease).save(row.state);
    await assertPluginRun(req, localRecord(await runs.load(actor.userId, row.runId), actor.userId));
    if (decision === 'deny') {
      await plugins.cancel(actor.userId, approvalId);
      return res.json({ denied: true });
    }
    const { confirmation, execution } = await plugins.confirm(actor, approvalId, { toolkit: read.toolkit.toLowerCase(), toolSlug: read.slug });
    await assertPluginRun(req, localRecord(await runs.load(actor.userId, row.runId), actor.userId));
    const receipt = confirmation.receipt;
    if (execution.toolSlug !== read.slug || !receipt) throw new BrowserRequestError(503, 'BROWSER_PLUGIN_RECEIPT_UNAVAILABLE');
    return res.json({ receiptId: receipt.id, result: execution.resultText });
  }));

  router.post('/runs/:runId/turn', withLease(async (req, res, rt, row, lease) => {
    active(row);
    const ctx = requireTenantContext(req.tenantContext);
    const { turn, vision_probe_png: probe, reasoning_effort: askedEffort, ...parsedBody } = turnBody.parse(req.body);
    const body = { ...parsedBody, messages: await resolveContent(rt, ctx.userId, row.runId, parsedBody.messages) };
    const vetted = vetTurnImages(body.messages, !!resolveModelSpec(MODEL)?.supportsImages);
    checkDataBounded(vetted.textOnly);
    const image = probe ? visionProbe(row.runId, turn, probe) : undefined;
    const prompt = body.messages.at(-1);
    if (image && (!body.tools?.length || prompt?.role !== 'user' || !prompt.content || (body.max_tokens ?? 0) > 512)) {
      throw new BrowserRequestError(400, 'BROWSER_VISION_PROBE_DENIED');
    }
    const messages = image && prompt
      ? [...body.messages.slice(0, -1), { ...prompt, content: [
        ...(typeof prompt.content === 'string' ? [{ type: 'text', text: prompt.content }] : prompt.content ?? []), image,
      ] }]
      : body.messages;
    // The panel draws answers with the Workspace's renderer, so its model is told the same rules as the chat's.
    // They shape only what the person reads; nothing here limits what the model may do or which tools it uses.
    const told = messages[0]?.role === 'system' && typeof messages[0].content === 'string'
      ? [{ ...messages[0], content: `${messages[0].content}\n\nWhen you write to the person (your answer or final report, never a tool argument), present it as every Xroga answer is presented:\n${readingShapeRule}\n${drawingCatalogue}` }, ...messages.slice(1)]
      : messages;
    // A picture check (the vision probe) is a short, non-reasoning call. Every other turn gets the policy for the effort the client asked for or the server default.
    const policy = image ? { effort: 'none' as const, ...TURN_POLICY.none, maxTokens: 512 } : browserTurnPolicy(askedEffort);
    const maxTokens = Math.min(body.max_tokens ?? policy.maxTokens, policy.maxTokens);
    // Images are bounded on their own (count, size and dimensions above); the text cap counts everything else.
    const requestBytes = Buffer.byteLength(JSON.stringify({ ...body, messages }).replace(/data:image\/png;base64,[A-Za-z0-9+/=]+/g, 'data:image/png;base64,'));
    // The 8 MB bound is for what travels in this one request; stored content (resolved above) is limited only by what the model can take in.
    if (Buffer.byteLength(JSON.stringify(parsedBody)) > MAX_TURN_REQUEST_BYTES) throw new BrowserRequestError(400, 'BROWSER_CONTEXT_TOO_LARGE');
    // A turn without reasoning has a small ceiling, but the model's input is cheap and a long task has a long history: the ceiling for a turn is at least what this
    // request's own reservation costs, never above the 'high' ceiling, so a long conversation is never refused for a limit meant for short ones.
    const turnCeiling = browserTurnCeiling(policy.ceilingMicros, requestBytes, maxTokens);
    const admitted = allowance(row);
    if (turn !== admitted.turns + 1) {
      throw new BrowserRequestError(409, 'BROWSER_TURN_REPLAY');
    }
    if (turn > admitted.maxTurns) throw new BrowserRequestError(409, 'BROWSER_TURN_LIMIT');
    // Charge the full per-turn ceiling until a settled provider receipt says otherwise.
    // A crash or unknown charge cannot restore the allowance by resuming a task.
    const priorSpend = Number(row.state.productManifest.localBrowserSpendMicros ?? admitted.turns * TURN_CEILING_MICROS);
    const task = row.state.tasks[0]!;
    task.status = 'running';
    task.startedAt ??= new Date().toISOString();
    task.attempts = 1;
    row.state.productManifest.localBrowserTurn = turn;
    row.state.productManifest.localBrowserSpendMicros = priorSpend + turnCeiling;
    row.state.updatedAt = new Date().toISOString();
    // Written before anything is spent, but not waited for on its own: the first ownership check runs beside it below.
    const charged = rt.runs.stateStore(ctx.userId, () => lease).save(row.state);

    const job = parseBrowserJob({ version: 1, userId: ctx.userId, tenantId: ctx.tenantId, projectId: row.projectKey,
      runId: row.runId, taskId: task.id, attempt: 1, startUrl: row.spec.startUrl, allowedOrigins: row.spec.allowedOrigins, limits });
    // The three checks run side by side: the database is far from this server.
    const checkOnce = async () => {
      await Promise.all([
        (async () => {
          if (req.revalidateBrowserDevice && !await req.revalidateBrowserDevice()) {
            throw new BrowserRequestError(403, 'BROWSER_DEVICE_REVOKED');
          }
        })(),
        rt.leases.assertCurrent(lease),
        rt.runs.load(ctx.userId, row.runId).then(record => active(localRecord(record, ctx.userId))),
      ]);
    };
    // The timer below re-checks every second for as long as the turn lasts and aborts the turn the moment a check fails, so the
    // turn's own back-to-back checks reuse a pass that finished less than 1.5 s ago instead of each waiting on the far database
    // again. The closing check after the answer runs beside the save of the settled spend, which waits on the same database
    // anyway, so it no longer adds its own 2 s. A failed check is never reused.
    const checks = { count: 0, ms: 0 };
    let running: Promise<void> | undefined;
    let passedAt = -Infinity;
    const check = (): Promise<void> => {
      if (running) return running;
      const startedAt = performance.now();
      checks.count++;
      running = checkOnce().then(
        () => { passedAt = performance.now(); checks.ms += Math.round(passedAt - startedAt); },
        error => { passedAt = -Infinity; throw error; },
      ).finally(() => { running = undefined; });
      return running;
    };
    const revalidate = (): Promise<void> => (performance.now() - passedAt < 1_500 ? Promise.resolve() : check());
    // A failed check is not reused, so the check before the model call runs again and answers for it.
    await Promise.all([charged, check().catch(() => undefined)]);
    const abort = new AbortController();
    const disconnect = () => { if (!res.writableFinished) abort.abort(); };
    res.once('close', disconnect);
    const timer = setInterval(() => void check().catch(() => abort.abort()), 1_000);
    const digest = createHash('sha256').update(`local-browser:${row.runId}:${turn}`).digest('hex');
    const started = performance.now();
    const timings: Record<string, number> = {};
    let providerRequestId: string | undefined;
    try {
      // Each attempt is a separately reserved call; see stallRace. Only turns without reasoning, whose answers are
      // normally back in seconds, are raced.
      const call = (attempt: 0 | 1, cancelled: AbortSignal) => {
        const key = attempt ? createHash('sha256').update(`local-browser:${row.runId}:${turn}:stall`).digest('hex') : digest;
        return dispatch({ job, authority: { context: ctx, revalidate },
          modelId: MODEL, signal: AbortSignal.any([cancelled, AbortSignal.timeout(policy.timeoutMs)]),
          onTiming: (phase, elapsed) => { timings[phase] = Math.round(elapsed); },
          onReceipt: receipt => { providerRequestId = receipt.providerRequestId; },
          body: { ...body, messages: told, stream: false, ...(policy.effort === 'none' ? { thinking: { type: 'disabled' } } : { reasoning_effort: policy.effort }), max_tokens: maxTokens },
          estimatedInputTokens: Math.ceil(requestBytes / 3),
          maximumOutputTokens: maxTokens, platformCostCeiling: turnCeiling,
          idempotencyKey: `${key.slice(0, 8)}-${key.slice(8, 12)}-4${key.slice(13, 16)}-8${key.slice(17, 20)}-${key.slice(20, 32)}`,
        });
      };
      const result = policy.effort === 'none' && !image ? await stallRace(call, abort.signal) : await call(0, abort.signal);
      const choice = result.choices?.[0];
      if (!choice?.message) throw new BrowserRequestError(502, 'BROWSER_MODEL_EMPTY');
      const settled = actualProviderCostMicroUsd({
        modelId: MODEL, inputTokens: result.usage.prompt_tokens, outputTokens: result.usage.completion_tokens,
        cachedInputTokens: result.usage.prompt_tokens_details?.cached_tokens,
        reasoningTokens: result.usage.completion_tokens_details?.reasoning_tokens,
      });
      // The settled spend is saved whatever the check finds (it only lowers the charge); the answer is sent only if both pass.
      row.state.productManifest.localBrowserSpendMicros = priorSpend + settled;
      const saveStarted = performance.now();
      await Promise.all([revalidate(), rt.runs.stateStore(ctx.userId, () => lease).save(row.state)]);
      timings.save = Math.round(performance.now() - saveStarted);
      console.info('[browser-turn]', { runId: row.runId, turn, model: MODEL, providerModel: result.model, providerRequestId, toolCalls: choice.message.tool_calls?.length ?? 0,
        finishReason: choice.finish_reason, timings, checks, requestBytes,
        elapsedMs: Math.round(performance.now() - started), inputTokens: result.usage.prompt_tokens,
        cachedTokens: result.usage.prompt_tokens_details?.cached_tokens ?? 0, outputTokens: result.usage.completion_tokens,
        settledMicroUsd: settled, effort: policy.effort, reasoningTokens: result.usage.completion_tokens_details?.reasoning_tokens ?? 0 });
      return res.json({ id: result.id, model: MODEL, choice: { finish_reason: choice.finish_reason,
        message: { content: choice.message.content, tool_calls: choice.message.tool_calls,
          ...(typeof choice.message.reasoning_content === 'string' && choice.message.reasoning_content ? { reasoning_content: choice.message.reasoning_content.slice(0, 24_000) } : {}) } },
        usage: result.usage, effort: policy.effort });
    } catch (error) {
      // The shared model gate was full and no provider call was made (nothing settled, nothing to retry on the provider's side). This is
      // a queue, not a failure: the turn's reserved spend is given back and the extension asks again after a short wait.
      const failure = error as { status?: unknown; code?: unknown; message?: unknown } | null;
      if (failure?.status === 429 || failure?.code === 'MODEL_PROVIDER_BUSY' || /temporarily busy/i.test(String(failure?.message ?? ''))) {
        row.state.productManifest.localBrowserSpendMicros = priorSpend;
        await rt.runs.stateStore(ctx.userId, () => lease).save(row.state).catch(() => undefined);
        res.setHeader('Retry-After', '3');
        throw new BrowserRequestError(429, 'BROWSER_MODEL_BUSY', { retryAfterMs: ['3000'] });
      }
      // Classified, never swapped: a provider failure is reported under a fixed reason and the same model is asked again by the extension.
      const klass = classifyModelFailure(error, abort.signal.aborted && !res.writableFinished);
      if (klass) {
        row.state.productManifest.localBrowserSpendMicros = priorSpend;
        await rt.runs.stateStore(ctx.userId, () => lease).save(row.state).catch(() => undefined);
        console.error('[browser-turn] model failed', { runId: row.runId, turn, model: MODEL, reason: klass.reason, providerRequestId, timings });
        if (klass.reason === 'MODEL_CONTEXT_EXCEEDED') throw new BrowserRequestError(400, 'BROWSER_CONTEXT_TOO_LARGE');
        throw new BrowserRequestError(503, 'BROWSER_GATEWAY_UNAVAILABLE', { reason: [klass.reason], model: [MODEL] });
      }
      throw error;
    } finally {
      clearInterval(timer);
      res.off('close', disconnect);
    }
  }));

  // The next execution segment of the same run, under the same ownership, ledger and approvals. Turns are renewed near the end of the
  // current segment and time when less than ten minutes are left; nothing else changes. There is no total ceiling: the run ends when the
  // task is done, cancelled, or the owner's entitlement ledger refuses a turn. Never starts a second run.
  const grantSegment = async (runs: Runtime['runs'], row: BrowserRunRecord, lease: Lease) => {
    const before = allowance(row);
    const needTurns = before.turns >= before.maxTurns - 3;
    const needTime = before.remainingMs < RENEW_BEFORE_MS;
    if (!needTurns && !needTime) return { ...before, granted: 0 };
    const manifest = row.state.productManifest;
    if (needTurns) manifest.localBrowserMaxTurns = before.maxTurns + SEGMENT_TURNS;
    if (needTime) {
      // A fresh segment counts from now when the old one has already ended.
      const spent = Date.now() - Date.parse(row.state.createdAt);
      manifest.localBrowserDurationMs = Math.max(Number(manifest.localBrowserDurationMs ?? 10 * MINUTE), spent) + SEGMENT_MS;
    }
    row.state.updatedAt = new Date().toISOString();
    await runs.stateStore(row.userId, () => lease).save(row.state);
    const next = allowance(row);
    return { ...next, granted: next.maxTurns - before.maxTurns };
  };

  router.post('/runs/:runId/extend', withLease(async (_req, res, { runs }, row, lease) => {
    if (row.cancelRequested || isTerminalRunStatus(row.status)) throw new BrowserRequestError(409, 'BROWSER_RUN_INACTIVE');
    return res.json(await grantSegment(runs, row, lease));
  }));

  router.post('/runs/:runId/resume', withLease(async (req, res, { runs }, row, lease) => {
    // Resuming is the owner's own continuation of the same run: an ended segment is renewed, a cancelled or finished run is not.
    if (row.cancelRequested || isTerminalRunStatus(row.status)) throw new BrowserRequestError(409, 'BROWSER_RUN_INACTIVE');
    const next = await grantSegment(runs, row, lease);
    return res.json({ ...next, ...(resolveModelSpec(MODEL)?.supportsImages ? { vision: true } : {}), ...(req.revalidateBrowserDevice && plugins.configured() ? { plugins: true } : {}) });
  }));

  router.post('/runs/:runId/finish', withLease(async (req, res, rt, row, lease) => {
    const { runs } = rt;
    const data = endBody.parse(req.body);
    checkData(data);
    // Whatever the outcome, the run is over: its large text is removed from the server (the person's device keeps its own copy).
    const purge = () => { void rt.content?.purgeRun(requireTenantContext(req.tenantContext).userId, row.runId).catch(() => undefined); };
    if (isTerminalRunStatus(row.status)) { purge(); return res.json({ status: row.status }); }
    if (data.status === 'completed') {
      active(row);
      // The flag alone proves nothing: the run's own recorded goal has to be a plain open-and-read request, the answer has to name the
      // site the run started on, the run has to be young and have no evidence yet, and only read actions may be reported.
      const task0 = row.state.tasks[0];
      const direct = data.direct === true && !row.state.productManifest.localBrowserTurn
        && data.actions.length > 0 && data.actions.every(action => DIRECT_READ_ACTIONS.has(action))
        && (data.result?.length ?? 0) <= DIRECT_READ_RESULT_MAX
        && isPlainOpenAndRead(String(row.spec.goal ?? ''))
        && namesSite(data.result ?? '', String(row.spec.startUrl ?? ''))
        && Date.now() - Date.parse(row.state.createdAt) <= DIRECT_READ_MAX_AGE_MS
        && !(task0?.evidence?.length);
      // A conversation answer needs no browser action, but it does need a real, settled model turn of this run and a non-empty reply.
      const chat = data.chat === true && !data.actions.length && !!row.state.productManifest.localBrowserTurn && !!data.result?.trim();
      // The page was already open: the run's own goal is a plain opening request, the answer names the site the run started on, the run has
      // no model turn, no evidence and no action, and is young. Nothing that changes anything can be completed this way.
      const satisfied = data.satisfied === true && !data.actions.length && !row.state.productManifest.localBrowserTurn
        && (data.result?.length ?? 0) <= DIRECT_READ_RESULT_MAX && !!data.result?.trim()
        && opensOnlyGoal(String(row.spec.goal ?? ''))
        && namesSite(data.result ?? '', String(row.spec.startUrl ?? ''))
        && Date.now() - Date.parse(row.state.createdAt) <= DIRECT_READ_MAX_AGE_MS
        && !(row.state.tasks[0]?.evidence?.length);
      if (!chat && !satisfied && (!data.actions.length || !data.result?.trim() || (!row.state.productManifest.localBrowserTurn && !direct))) {
        throw new BrowserRequestError(400, 'BROWSER_RESULT_UNVERIFIED');
      }
    }
    const task = row.state.tasks[0]!;
    task.status = row.cancelRequested ? 'cancelled' : data.status;
    task.completedAt = new Date().toISOString();
    row.state.updatedAt = task.completedAt;
    if (task.status === 'completed') task.output = { source: 'local_chrome', text: data.result ?? '' };
    task.evidence = (data.actions.length || data.status !== 'completed' || (data.chat !== true && data.satisfied !== true) ? data.actions : [data.satisfied === true ? 'already_open' : 'conversation_answer']).map(action => ({
      id: randomUUID(), kind: 'local_browser_receipt', summary: action, timestamp: task.completedAt!,
    }));
    await runs.stateStore(row.userId, () => lease).save(row.state);
    purge();
    return res.json({ status: task.status });
  }, true));

  return router;
}

export default createLocalBrowserRouter();
