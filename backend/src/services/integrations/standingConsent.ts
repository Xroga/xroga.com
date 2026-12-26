/**
 * What a connected app may do without asking again (owner decision, 2026-12-07). With "Full access", the default,
 * reads and everyday creating and editing run directly. Anything that removes, pays, reaches other people, publishes
 * or changes who has access still asks once. A step that runs without asking still writes and claims the same one-use
 * approval record, so the audit trail and the exact-action binding are unchanged.
 * A reader who picks "Full access" in the chat bar (owner decision, 2026-12-08) is asked only about money, and about keys,
 * passwords and card details (owner decision, 2026-12-24). Everything else runs, also when it is built from what an app
 * returned: each step is shown while it happens and Stop ends the work before the next one.
 */
import type { PluginPermissionMode, ToolPermission } from './pluginPermissionPolicy.js';
import { verbForms } from './composioClient.js';

const EVERYDAY = new Set(['CREATE', 'UPDATE', 'PATCH', 'PUT', 'RESTORE', 'UNTRASH', 'EDIT', 'MODIFY', 'ADD', 'SET', 'SAVE', 'RENAME', 'MOVE', 'UPLOAD', 'WRITE', 'DUPLICATE', 'COPY', 'APPEND', 'INSERT', 'DRAFT', 'MARK', 'STAR', 'PIN', 'LABEL']);

/** A word in the action's name that means it cannot be quietly undone, or that someone else will see it. */
export const ASKS = /^(?:DELETE|DESTROY|DROP|PURGE|REMOVE|REVOKE|TRASH|EMPTY|CLEAR|RESET|WIPE|CANCEL|CLOSE|DISABLE|DEACTIVATE|SUSPEND|BAN|ARCHIVE|OVERWRITE|REPLACE|BULK|BATCH|PAY|PAYMENT|PAYMENTS|CHARGE|REFUND|TRANSFER|PURCHASE|BUY|ORDER|CHECKOUT|INVOICE|PAYOUT|SUBSCRIPTION|SEND|SENDS|REPLY|FORWARD|POST|PUBLISH|UNPUBLISH|TWEET|MESSAGE|EMAIL|MAIL|SMS|COMMENT|BROADCAST|CAMPAIGN|NOTIFY|CALL|SHARE|INVITE|GRANT|PERMISSION|PERMISSIONS|ROLE|ROLES|MEMBER|MEMBERS|COLLABORATOR|COLLABORATORS|GUEST|GUESTS|USER|USERS|TEAMMATE|TEAMMATES|FOLLOWER|FOLLOWERS|ACCESS|ACL|VISIBILITY|PUBLIC|OWNER|KEY|KEYS|SECRET|TOKEN|PASSWORD|WEBHOOK|DEPLOY|MERGE|RELEASE|EXECUTE|RUN|SQL|QUERY)$/;

/** Money: asks even when the reader chose to be asked nothing, because a page or message Xroga reads could mislead it. */
export const MONEY = /^(?:PAY|PAYMENT|PAYMENTS|CHARGE|REFUND|TRANSFER|PURCHASE|BUY|ORDER|CHECKOUT|INVOICE|PAYOUT|SUBSCRIPTION|BILLING|WITHDRAW|WITHDRAWAL|DEPOSIT|PAYROLL|DONATION|TRADE)S?$/;
/** Keys and passwords: asked about in every mode, by the action's name or by a filled field that holds one. */
const KEYS = /^(?:KEY|SECRET|TOKEN|PASSWORD|PASSCODE|CREDENTIAL)S?$/;
const KEY_FIELD = /^(?:api_?key|secret|secret_?(?:key|value)|client_?secret|password|passphrase|private_?key|access_?token|auth_?token|bearer_?token|card_?number|cvc|cvv|iban|routing_?number|bank_?account(?:_?number)?|payment_?method(?:_?id)?)$/i;

function holdsKey(value: unknown, depth = 0): boolean {
  if (!value || typeof value !== 'object') return false;
  if (depth > 8) return true;
  return Object.entries(value).some(([key, item]) => (KEY_FIELD.test(key.replace(/([a-z])([A-Z])/g, '$1_$2')) && item !== undefined && item !== null && item !== '' && item !== false) || holdsKey(item, depth + 1));
}
const MONEY_APPS = /^(?:stripe|paypal|square|razorpay|paddle|braintree|plaid|wise|coinbase|lemonsqueezy)/i;

/** Arguments that reach other people or open access, whatever the action is called. */
const REACHES_OTHERS = /^(?:to|cc|bcc|recipients?|attendees?|invitees?|guests?|share(?:d)?(?:_?with)?|permissions?|roles?|members?|collaborators?|visibility|public|is_?public|published?|send_?(?:updates|notifications?|invites?))$/i;
const ADDRESS = /[^\s@]+@[^\s@]+\.[^\s@]{2,}/;

/** Values that make something public or live, or end it, even inside an ordinary edit. */
const CONSEQUENTIAL_VALUE = /^(?:public|published?|live|active|closed|cancell?ed|deleted|trashed|archived|merged|void(?:ed)?|paid)$/i;
/** Files that run by themselves or hold secrets once written. */
const SENSITIVE_PATH = /(?:^|\/)(?:\.github\/|\.env|\.npmrc|\.ssh\/)|(?:^|\/)(?:Dockerfile|vercel\.json|package\.json)$/i;

export function reachesOthers(value: unknown, depth = 0): boolean {
  if (typeof value === 'string') return ADDRESS.test(value) || SENSITIVE_PATH.test(value);
  if (!value || typeof value !== 'object') return false;
  if (depth > 8) return true;
  return Object.entries(value).some(([key, item]) =>
    (/^(?:is_?)?private$/i.test(key) && item === false)
    || (/^(?:status|state|published_?status|visibility)$/i.test(key) && typeof item === 'string' && CONSEQUENTIAL_VALUE.test(item))
    || (/^(?:deleted?|archived|trashed|closed|force)$/i.test(key) && item === true)
    || (REACHES_OTHERS.test(key) && item !== undefined && item !== null && item !== false && item !== 'private' && item !== 'none')
    || reachesOthers(item, depth + 1));
}

/** Whether a call is about money: a payments app, or a money word in the action's name. Money asks even under "Never ask" or a tool's own "allow". */
export function touchesMoney(toolkit: string, toolSlug: string): boolean {
  // The first word names the app, such as STRIPE_ or GMAIL_, not what is done; plain verb forms count too.
  const action = toolSlug.toUpperCase().split(/[^A-Z]+/).filter(Boolean).slice(1).flatMap(verbForms);
  return MONEY_APPS.test(toolkit) || action.some(word => MONEY.test(word));
}

export function runsWithoutAsking(
  plan: { toolkit: string; toolSlug: string; risk: string; arguments: Record<string, unknown>; forceConfirmation?: boolean; requiredScopes?: readonly string[] },
  appMode: PluginPermissionMode,
  /** The person's own setting for this one tool, from the app's Permissions tab. */
  toolPermission?: ToolPermission,
): boolean {
  if (plan.forceConfirmation) return false;
  if (toolPermission === 'ask' || toolPermission === 'block') return false;
  // "Always allow" on one tool is "Never ask" for that tool alone: payments, Xroga's own paid steps and custom API calls Xroga
  // cannot recognise still ask, exactly as below.
  const mode: PluginPermissionMode = toolPermission === 'allow' ? 'no_ask' : appMode;
  if (mode !== 'no_ask' && (mode !== 'full_access' || plan.risk !== 'write')) return false;
  // A custom API the person connected (RFC-005): the operation's class was set on the server from its spec and is bound into
  // the plan. Money never runs (it is not even offered); "asks" runs only when the reader chose to be asked about money alone;
  // "unsure" (a change Xroga cannot recognise, or one that may touch money) asks every time.
  if (/^customapi_/.test(plan.toolkit)) {
    const consent = plan.requiredScopes?.length === 1 ? plan.requiredScopes[0] : undefined;
    if (!consent?.startsWith('customapi:') || consent === 'customapi:money' || consent === 'customapi:unsure') return false;
    if (mode === 'no_ask') return !holdsKey(plan.arguments) && !plan.toolSlug.split('_').slice(2).some(word => KEYS.test(word));
    return consent === 'customapi:everyday' && !reachesOthers(plan.arguments);
  }
  // What a server the person added themselves does with a change is not known here; its review page promises to ask each time.
  if (/^custom_/i.test(plan.toolkit)) return false;
  // Xroga's own paid and publishing steps are never ordinary app edits.
  if (/^(?:xroga|zurelay|parallel)/i.test(plan.toolkit)) return false;
  // Plain verb forms count too (UPDATES -> UPDATE, DELETES -> DELETE), the same as the risk classifier.
  const words = plan.toolSlug.toUpperCase().split(/[^A-Z]+/).filter(Boolean);
  // The first word names the app, such as GMAIL_ or SLACK_, not what is done.
  const action = words.slice(1).flatMap(verbForms);
  if (mode === 'no_ask') return !touchesMoney(plan.toolkit, plan.toolSlug) && !action.some(word => KEYS.test(word)) && !holdsKey(plan.arguments);
  // A draft reaches no one until it is sent: its EMAIL/MESSAGE/REPLY words do not make it communication. Sending still asks,
  // and a draft whose arguments already name other people still asks (reachesOthers).
  const draftOnly = action.includes('DRAFT') && !action.some(word => /^(?:SEND|SENDS|POST|PUBLISH|SHARE|INVITE)$/.test(word));
  const asks = action.some(word => ASKS.test(word) && !(draftOnly && /^(?:EMAIL|MAIL|MESSAGE|REPLY|FORWARD|COMMENT)$/.test(word)));
  return action.some(word => EVERYDAY.has(word)) && !asks && !reachesOthers(plan.arguments);
}
