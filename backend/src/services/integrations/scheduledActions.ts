/**
 * What a scheduled task does in a connected app by itself: add a row, write a page, send a message. The app, the action and
 * where it goes are fixed when the person sets the task up, from their own words. A run only fills in the text they asked for,
 * so nothing read later on a page or in an app can choose another action or another recipient. Whether an action may run
 * unasked is the same rule as everywhere (standingConsent), read again at each run, and each run writes and claims its own
 * one-use approval record.
 */
import type { TenantContext } from '../../security/tenantContext.js';
import { executePreparedBusinessAction, isFinancialAction, prepareBusinessAction } from './businessAction.js';
import { connectWords } from './composioClient.js';
import { confirmBusinessAction, createBusinessActionConfirmation } from './businessActionConfirmations.js';
import { getUserPluginPermissionMode } from './pluginPermissionPolicy.js';
import { runsWithoutAsking } from './standingConsent.js';

export interface ScheduledAction { request: string; app: string; toolSlug: string; arguments: Record<string, unknown>; summary: string }

const FIELD = /\{\{\s*([\p{L}\p{N}_ -]+?)\s*\}\}/gu;
export const fieldsIn = (value: unknown): string[] => [...new Set([...JSON.stringify(value ?? '').matchAll(FIELD)].map((found) => found[1]!))];

/** Argument names that say who receives something or which thing is changed: never left to be filled in at a run. */
const DESTINATION = /^(?:to|cc|bcc|recipients?|attendees?|guests?|members?|emails?|address(?:es)?|channels?|chat|phones?|users?|usernames?|accounts?|owner|repo|repository|ids?|urls?|webhook|database|folder|spreadsheet|table|permissions?|roles?|visibility)$/;
const EXACT_DESTINATION = new Set(['phone_number', 'sheet_name', 'channel_name', 'table_name', 'file_name', 'user_name', 'list_name', 'path']);
const wordsOf = (key: string) => key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const isDestination = (key: string) => {
  const words = wordsOf(key);
  return DESTINATION.test(words.at(-1) ?? '') || EXACT_DESTINATION.has(words.join('_')) || (/^(?:to|cc|bcc|recipients?)$/.test(words[0] ?? '') && words[1] !== 'do');
};
/** Where words, rows and cells go: the only places a run may write its text into. Anything unknown is refused. */
const CONTENT = /^(?:text|body|subject|title|content|contents|message|markdown|html|description|summary|notes?|comment|caption|values|rows?|cells?|fields|properties)$/;

/** The first place outside plain content that would only be known at a run, or null when everything about where it goes is fixed. */
export function openDestination(value: unknown, key = '', content = false, destination = false): string | null {
  destination ||= isDestination(key);
  content ||= CONTENT.test(wordsOf(key).at(-1) ?? '');
  if (typeof value === 'string') return fieldsIn(value).length && (destination || !content) ? key || 'value' : null;
  if (!value || typeof value !== 'object') return null;
  for (const [name, item] of Array.isArray(value) ? value.map((one) => [key, one] as const) : Object.entries(value)) {
    if (!Array.isArray(value) && fieldsIn(name).length) return name;
    const open = openDestination(item, name, content, destination);
    if (open) return open;
  }
  return null;
}

/** A sheet would calculate this, also behind spaces or control characters. A plain signed number is only a number. */
const startsLikeFormula = (text: string) => /^[\s\p{Cc}]*[=+@-]/u.test(text) && !/^\s*[+-]?\d+(?:[.,]\d+)*\s*%?\s*$/.test(text);

/** Puts the written text in its places. In a table, text that starts like a formula stays text. */
export function fillFields(value: unknown, fields: Record<string, string>, table = false): unknown {
  if (typeof value === 'string') {
    const filled = value.replace(FIELD, (_whole, name: string) => fields[name] ?? '');
    return table && filled !== value && startsLikeFormula(filled) ? `'${filled}` : filled;
  }
  if (Array.isArray(value)) return value.map((item) => fillFields(item, fields, table));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fillFields(item, fields, table)]));
  return value;
}

export function parseAction(value: string): ScheduledAction | null {
  try {
    const one = JSON.parse(value) as Partial<ScheduledAction> | null;
    return one && typeof one.request === 'string' && typeof one.app === 'string' && typeof one.toolSlug === 'string' && typeof one.summary === 'string' && one.arguments && typeof one.arguments === 'object' && !Array.isArray(one.arguments)
      ? { request: one.request, app: one.app, toolSlug: one.toolSlug, summary: one.summary, arguments: one.arguments } : null;
  } catch { return null; }
}

/** Fixes one action from the person's words. `problem` says, in plain words, why it cannot be scheduled. */
export async function prepareScheduledAction(context: TenantContext, request: string): Promise<{ action: ScheduledAction; asks: boolean } | { problem: string }> {
  const wanted = fieldsIn(request);
  const useCase = wanted.length ? `${request}\n(Keep ${wanted.map((name) => `{{${name}}}`).join(', ')} exactly as written, braces included: that text is filled in at each run.)` : request;
  const prepared = await prepareBusinessAction({ userId: context.userId, tenantContext: context, useCase });
  if (prepared.status === 'connection_required') return { problem: connectWords(prepared.candidate, 'and ask again') };
  if (prepared.status === 'provider_choice') return { problem: `Say which app to use: ${prepared.candidates.map((one) => one.name).join(', ')}.` };
  if (prepared.status !== 'ready') return { problem: 'No connected app can do that.' };
  const { plan } = prepared;
  if (isFinancialAction('', plan.toolSlug)) return { problem: 'A schedule never pays or moves money by itself. Ask for it in the chat when it is due.' };
  const kept = fieldsIn(plan.arguments);
  if (wanted.some((name) => !kept.includes(name))) return { problem: 'It was not clear where the text of each run belongs. Say it again with the exact place, such as the sheet and its columns.' };
  if (openDestination(plan.arguments)) return { problem: 'Where it goes has to be fixed now: give the exact person, channel, file or link.' };
  const action = { request, app: plan.toolkit, toolSlug: plan.toolSlug, arguments: plan.arguments, summary: plan.summary };
  return { action, asks: !runsWithoutAsking(plan, await getUserPluginPermissionMode(context.userId, plan.toolkit)) };
}

/** Carries out one fixed action with this run's text. Nothing is done when the app asks the person first. */
export async function runScheduledAction(context: TenantContext, action: ScheduledAction, fields: Record<string, string>): Promise<{ done: boolean; note: string }> {
  const missing = fieldsIn(action.arguments).filter((name) => !fields[name]?.trim());
  if (missing.length) return { done: false, note: `Not done: there was no text for ${missing.join(', ')}.` };
  if (openDestination(action.arguments)) return { done: false, note: 'Not done: where it goes is not fixed. Set this task up again with the exact place.' };
  const filled = fillFields(action.arguments, fields, /sheet|excel|airtable/i.test(action.app)) as Record<string, unknown>;
  const summary = String(fillFields(action.summary, fields));
  const prepared = await prepareBusinessAction({ userId: context.userId, tenantContext: context, useCase: action.request, fixedSelection: { toolSlug: action.toolSlug, arguments: filled, summary } })
    .catch((caught) => { if ((caught as { code?: string })?.code === 'OUT_OF_TOKENS') throw caught; return null; });
  if (prepared?.status === 'connection_required') return { done: false, note: `Not done: ${connectWords(prepared.candidate, 'and this task will work')}` };
  if (prepared?.status !== 'ready') return { done: false, note: `Not done: ${action.app} could not be reached. Check that it is still connected to Xroga.` };
  if (isFinancialAction('', prepared.plan.toolSlug) || !runsWithoutAsking(prepared.plan, await getUserPluginPermissionMode(context.userId, prepared.plan.toolkit))) {
    return { done: false, note: `Not done yet, because you are asked before this: ${summary} Turn on Full access under the message box to let your scheduled tasks do it, or ask for it in the chat.` };
  }
  let ran = await executePreparedBusinessAction({ userId: context.userId, plan: prepared.plan, authorization: { explicitUserAuthorization: true } });
  if (ran.status === 'confirmation_required') {
    const standing = await createBusinessActionConfirmation(context.userId, ran.plan);
    ran = (await confirmBusinessAction(context, standing.id)).execution;
  }
  return ran.status === 'success' ? { done: true, note: `Done: ${summary}` } : { done: false, note: 'Not done: the app did not confirm it.' };
}
