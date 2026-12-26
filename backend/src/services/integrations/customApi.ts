// Custom APIs a person connects with their own key (RFC-004; on by default, XROGA_CUSTOM_API=off switches it off).
//
// A custom API is one more kind of connected app on the existing business read/action path: its operations join the candidates
// the selector model chooses from, a chosen operation becomes an ordinary BusinessActionPlan with a one-use approval record, and
// dispatch happens only inside that claimed approval. Nothing here plans, loops or schedules on its own.
//
// The key is sealed by the CredentialVault at registration and opened only in executeCustomApiPlan, after the exact permit was
// checked, the egress receipt written and the permit consumed. It never enters a plan, a card, a model prompt, a log or an error.
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { parse as parseYaml } from 'yaml';
import { createRequire } from 'node:module';
import { Worker } from 'node:worker_threads';
import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import type { IncomingMessage } from 'node:http';
import type { LookupFunction } from 'node:net';
import { requireTenantContext, type TenantContext } from '../../security/tenantContext.js';
import { getTenantSupabaseAdmin } from '../../security/serviceRoleGuard.js';
import { canonicalAuthorityJson, preparedActionDigest } from '../../security/authority/digest.js';
import { assertAuthorityPermit, authorityContextForPermit, consumeAuthorityPermit } from '../../security/authority/enforce.js';
import type { ActionClass, AuthorityDispatchBinding, AuthorityPermit } from '../../security/authority/types.js';
import { enforceEgress } from '../../security/egress/egressPolicy.js';
import { persistSecurityDecision } from '../../security/egress/securityDecision.js';
import { admitPublicTarget, boundedPublicGet, publicHttpsUrl } from '../../security/egress/urlPolicy.js';
import type { PublicResolver } from '../../security/boundedPublicGet.js';
import { runtimeCredentialVault } from './credentialVaultRuntime.js';
import { ComposioClientError, type XrogaConnectTool } from './composioClient.js';
import { ASKS, MONEY } from './standingConsent.js';
import type { BusinessActionPlan } from './businessAction.js';

export const CUSTOM_API_TOOLKIT_PREFIX = 'customapi_';
const MAX_OPERATIONS = 1000;
const MAX_SPEC_BYTES = 10 * 1024 * 1024;
const MAX_BODY_BYTES = 1024 * 1024;
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;
const CALL_TIMEOUT_MS = 60_000;
const MAX_REDIRECTS = 5;
/** Repeated $refs expand every time they are used, so a small description can grow very large. These cap the work and the
 * stored size: per operation, and for the whole description. */
const MAX_SCHEMA_NODES_PER_OPERATION = 20_000;
const MAX_SCHEMA_BYTES_PER_OPERATION = 256 * 1024;
const MAX_SCHEMA_NODES_TOTAL = 500_000;
const MAX_STORED_OPERATIONS_BYTES = 12 * 1024 * 1024;
export const MAX_CUSTOM_API_CANDIDATES = 4;

export type CustomApiAuthStyle = 'bearer' | 'header' | 'query' | 'basic' | 'oauth2' | 'none';
export type CustomApiMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
/** How an operation is treated in chat: see RFC-004. "money" operations are never offered in this stage. */
/** 'unsure' asks every time, even for a person who chose to be asked only about money; 'money' is not offered at all. */
export type CustomApiConsent = 'read' | 'everyday' | 'asks' | 'unsure' | 'money';
export interface CustomApiParameter { name: string; in: 'path' | 'query' | 'header'; required: boolean; description?: string; schema?: unknown }
export type CustomApiMediaType = 'application/json' | 'application/x-www-form-urlencoded' | 'text/plain';
export interface CustomApiOperation {
  /** Upper-case words, unique within the API; the end of the tool slug. */
  key: string;
  method: CustomApiMethod;
  /** The path under the base URL, with {name} placeholders. "*" means the caller gives the path (no spec). */
  path: string;
  /** Plain words for the model and the card, from the spec, cleaned. */
  summary: string;
  parameters: CustomApiParameter[];
  body?: { required: boolean; schema?: unknown; mediaType?: CustomApiMediaType };
  consent: CustomApiConsent;
  actionClass: ActionClass;
}
export interface CustomApiRow {
  id: string; userId: string; name: string; baseUrl: string; authStyle: CustomApiAuthStyle; authName: string | null;
  /** OAuth 2 client-credentials token address (authStyle oauth2 only). */
  tokenUrl: string | null;
  operations: CustomApiOperation[]; specDigest: string; keyCiphertext: string | null; credentialRevision: number;
  /** No limit unless the person set one. */
  dailyCallLimit: number | null; callsDay: string | null; callsCount: number; revokedAt: string | null;
}

const fail = (message: string, code: string, status = 400) => new ComposioClientError(message, { status, code });

/** Off unless the operator turned it on for this deployment. Off keeps every existing path exactly as it was. */
// On by default (owner decision 2026-12-25). XROGA_CUSTOM_API=off switches it off everywhere (the rollback).
export function customApiEnabled(env: NodeJS.ProcessEnv = process.env): boolean { return env.XROGA_CUSTOM_API !== 'off'; }
export function isCustomApiToolkit(toolkit: string): boolean { return /^customapi_\d{10}$/.test(toolkit); }
export function customApiToolkit(id: string): string { return `${CUSTOM_API_TOOLKIT_PREFIX}${id}`; }
export function customApiSlug(id: string, key: string): string { return `CUSTOMAPI_${id}_${key}`; }
export function parseCustomApiSlug(slug: string): { id: string; key: string } | undefined {
  const match = /^CUSTOMAPI_(\d{10})_([A-Z0-9_]{1,60})$/.exec(slug);
  return match ? { id: match[1]!, key: match[2]! } : undefined;
}
/** The account a plan is bound to: the API and the revision of its key. A replaced or removed key fails old approvals. */
export function customApiAccount(row: Pick<CustomApiRow, 'id' | 'credentialRevision'>): string { return `customapi:${row.id}:${row.credentialRevision}`; }

// ---------------------------------------------------------------------------------------------------------------------------
// Reading a spec

const plain = (value: unknown, max: number): string => typeof value === 'string'
  ? value.replace(/[\u0000-\u001f\u007f<>`{}$\\]/g, ' ').replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** "listOrders", "/v1/orders/{id}" and "Cancel an order" become upper-case words. */
export function wordsOf(...values: Array<string | undefined>): string[] {
  return values.filter(Boolean).join(' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toUpperCase().split(/[^A-Z0-9]+/).filter(word => word.length > 1 && !/^\d+$/.test(word) && !/^V\d+$/.test(word));
}
const singular = (word: string) => word.length > 3 && word.endsWith('S') ? word.slice(0, -1) : word;
const isAsk = (word: string) => ASKS.test(word) || ASKS.test(singular(word));
const isMoney = (word: string) => MONEY.test(word) || MONEY.test(singular(word));
/** Verbs that make even a GET change something. Nouns (a list of orders, a search query) do not. */
const GET_ACTS = /^(?:SEND|DELETE|DESTROY|REMOVE|PURGE|PAY|CHARGE|REFUND|TRANSFER|SHARE|INVITE|PUBLISH|CANCEL|EXECUTE|RUN|NOTIFY|BROADCAST|TRIGGER|RESET|CREATE|UPDATE|DISABLE|DEACTIVATE|ENABLE|ACTIVATE|SUSPEND|BAN|BLOCK|UNBLOCK|LOCK|UNLOCK|APPROVE|REJECT|ARCHIVE|CLOSE|REVOKE|GRANT|RESTART|KILL|TERMINATE|ERASE|WIPE|CLEAR|EMPTY|TRASH|SUBSCRIBE|UNSUBSCRIBE|SUBMIT|CONFIRM)$/;
const MONEY_ACTS = /^(?:PAY|CHARGE|REFUND|TRANSFER)$/;
/** Things whose creation or change is an everyday edit. Kept short on purpose: anything not here asks. */
const HARMLESS_THING = /^(?:NOTE|TASK|TODO|CONTACT|TAG|LABEL|LIST|PAGE|DOC|DOCUMENT|FOLDER|PROJECT|ISSUE|REMINDER|BOOKMARK|ROW|SHEET|BOARD|COLUMN|FIELD|LEAD|COMPANY|CUSTOMER|CLIENT|CATEGORY|MILESTONE|SECTION|CHECKLIST|DRAFT|TEMPLATE|WIKI|SUBTASK|STATUS|TITLE|NAME|DESCRIPTION|COLOR|COLOUR|NOTEBOOK|ENTRY)$/;
/** Actions that only create or edit, and the small words of names and summaries ("Create a new note for the user"). */
const HARMLESS_ACTION = /^(?:CREATE|ADD|NEW|INSERT|UPDATE|EDIT|MODIFY|CHANGE|RENAME|SAVE|UPSERT|MARK|COMPLETE|REOPEN|SET|PATCH|PUT|POST|WRITE|APPEND|ATTACH|DETACH|MOVE|REORDER|SORT|PIN|UNPIN|STAR|UNSTAR|ASSIGN|UNASSIGN)$/;
const FILLER = /^(?:THE|AN|AND|OR|OF|TO|FOR|IN|ON|AT|BY|WITH|FROM|INTO|AS|IT|ITS|THIS|THAT|MY|YOUR|ONE|ID|IDS|API|USER|ME|EXISTING|GIVEN|SPECIFIED|SINGLE|MULTIPLE|BULK|DETAIL|DETAILS|INFO|ITEM|ITEMS|BY)$/;
const HARMLESS_WORD = { test: (word: string) => HARMLESS_THING.test(word) || HARMLESS_ACTION.test(word) || FILLER.test(word) };
const isHarmless = (word: string) => HARMLESS_WORD.test(word) || HARMLESS_WORD.test(singular(word));
/** A letter outside A-Z (भुगतान, оплата, 付款). Words are read in English only, so such text cannot be shown harmless. */
const FOREIGN_LETTER = /[^\P{L}A-Za-z]/u;
/** Path parameters named like an identifier, whose values are ids and slugs, not actions. */
const ID_PARAM = /(?:^|[_-])(?:id|ids|uuid|guid|slug|key|ref|number|no)$|[a-z](?:Id|Ids|Uuid|Slug|Key|Ref|Number)$/;

/** The class of an operation, from its method and the words of its own id, path and summary. Words can only make it ask more. */
export function classifyCustomOperation(method: CustomApiMethod, rawWords: string[]): { consent: CustomApiConsent; actionClass: ActionClass } {
  const words = joinTopUp(rawWords);
  if (method === 'GET') {
    const acts = words.filter(word => GET_ACTS.test(word));
    if (!acts.length) return words.some(moneyInside) ? { consent: 'unsure', actionClass: 'ADMINISTRATIVE_HIGH_RISK' } : { consent: 'read', actionClass: 'READ' };
    if (acts.some(word => MONEY_ACTS.test(word))) return { consent: 'money', actionClass: 'TRANSFER_OR_FINANCIAL' };
    return { consent: 'asks', actionClass: 'ADMINISTRATIVE_HIGH_RISK' };
  }
  if (words.some(word => isMoney(word) || MONEY_VERBS.test(word))) return { consent: 'money', actionClass: 'PURCHASE_OR_SPEND' };
  if (words.some(moneyInside)) return { consent: 'unsure', actionClass: 'ADMINISTRATIVE_HIGH_RISK' };
  // A change runs as an everyday edit only when every word of it is a known harmless action or thing (create a note, update
  // a task). Any other word (trade, bet, bid, booking, plan, budget, instance, token, transaction) makes it 'unsure', which
  // asks every time, because a list of money words can never name every way an API spends money.
  const unknownWord = words.some(word => !isAsk(word) && !HARMLESS_WORD.test(word) && !HARMLESS_WORD.test(singular(word)));
  const asks = words.filter(isAsk).map(singular);
  if (unknownWord) return { consent: 'unsure', actionClass: method === 'DELETE' ? 'DELETE' : classOfAsks(asks) };
  if (method === 'DELETE') return { consent: 'asks', actionClass: 'DELETE' };
  if (!asks.length) {
    return words.some(word => HARMLESS_THING.test(singular(word)) || HARMLESS_THING.test(word))
      ? { consent: 'everyday', actionClass: method === 'POST' ? 'CREATE' : 'UPDATE' }
      : { consent: 'unsure', actionClass: 'ADMINISTRATIVE_HIGH_RISK' };
  }
  // An ask word with no known kind (run, execute, cancel, trigger) says nothing about what it does: it asks every time.
  const askClass = classOfAsks(asks);
  return { consent: askClass === 'ADMINISTRATIVE_HIGH_RISK' ? 'unsure' : 'asks', actionClass: askClass };
}

/** The class a change carries from its ask words (delete, send, share, publish), else high risk. */
function classOfAsks(asks: string[]): ActionClass {
  if (asks.some(word => /^(?:DELETE|DESTROY|DROP|PURGE|REMOVE|TRASH|WIPE|EMPTY|CLEAR)$/.test(word))) return 'DELETE';
  if (asks.some(word => /^(?:SEND|REPLY|FORWARD|MESSAGE|EMAIL|MAIL|SMS|COMMENT|BROADCAST|CAMPAIGN|NOTIFY|CALL|TWEET|POST)$/.test(word))) return 'SEND_COMMUNICATION';
  if (asks.some(word => /^(?:SHARE|INVITE|GRANT|PERMISSION|ROLE|MEMBER|COLLABORATOR|ACCESS|ACL|VISIBILITY|OWNER|KEY|SECRET|TOKEN|PASSWORD)$/.test(word))) return 'CREDENTIAL_OR_PERMISSION_CHANGE';
  if (asks.some(word => /^(?:PUBLISH|UNPUBLISH|PUBLIC|DEPLOY|RELEASE|MERGE)$/.test(word))) return 'PUBLISH';
  return 'ADMINISTRATIVE_HIGH_RISK';
}

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json => !!value && typeof value === 'object' && !Array.isArray(value);

/** Percent-decoding repeated until nothing changes (at most four times), so %2563 cannot hide a word. */
const decoded = (value: string): string => {
  let text = value;
  for (let round = 0; round < 4; round += 1) {
    let next: string;
    try { next = decodeURIComponent(text); } catch { next = text.replace(/%([0-9A-Fa-f]{2})/g, (_m, hex: string) => String.fromCharCode(parseInt(hex, 16))); }
    if (next === text) break;
    text = next;
  }
  return text;
};
/** Upper-case words of call text. Unlike wordsOf nothing in braces is dropped, so GraphQL text is read too. */
const callTextWords = (text: string): string[] => decoded(text).replace(/([a-z0-9])([A-Z])/g, '$1 $2').toUpperCase()
  .split(/[^A-Z0-9]+/).filter(word => word.length > 1 && !/^\d+$/.test(word));

const MAX_CALL_NODES = 4000;
const MAX_CALL_TEXT = 256 * 1024;
/** The words of a call's arguments at any depth: every string value, and the keys too when asked. A call too large to read
 * whole is 'overflow' and always asks. */
function scanCall(value: unknown, keys: boolean): { words: string[]; keyWords: string[]; overflow: boolean } {
  const words: string[] = [];
  const keyWords: string[] = [];
  let nodes = 0, text = 0, overflow = false;
  const add = (piece: string, into = words) => { text += piece.length; if (text > MAX_CALL_TEXT) { overflow = true; return; } into.push(...callTextWords(piece)); };
  const walk = (item: unknown, depth: number): void => {
    if (overflow) return;
    if ((nodes += 1) > MAX_CALL_NODES || depth > 12) { overflow = true; return; }
    if (typeof item === 'string') { add(item); return; }
    if (Array.isArray(item)) { for (const entry of item) walk(entry, depth + 1); return; }
    if (isRecord(item)) for (const [key, entry] of Object.entries(item)) { add(key, keys ? words : keyWords); walk(entry, depth + 1); }
  };
  walk(value, 0);
  return { words, keyWords, overflow };
}

/** Money verbs, refused wherever they appear in a call. Nouns such as ORDER or INVOICE only count in a path. */
const MONEY_VERBS = /^(?:PAY|PAYS|PAYMENT|PAYMENTS|CHARGE|CHARGES|REFUND|REFUNDS|TRANSFER|TRANSFERS|PURCHASE|PURCHASES|BUY|CHECKOUT|PAYOUT|PAYOUTS|WITHDRAW|WITHDRAWS|WITHDRAWAL|WITHDRAWALS|DEPOSIT|DEPOSITS|TOPUP|TOPUPS|RECHARGE|RECHARGES|CASHOUT|CASHOUTS|REDEEM|REDEEMS|DONATE|DONATION|DONATIONS|FUND|FUNDS|FUNDING|FUNDINGS|REMIT|REMITTANCE|DISBURSE|DISBURSEMENT|PREAUTH|SETTLE|SETTLES|TIP|TIPS)$/;
/** A word that contains a money word without being one, such as CREATECHARGE or REFUNDED: it asks every time. */
const MONEY_INSIDE = /PAY(?!LOAD)|CHARGE|REFUND|TRANSFER|PURCHASE|WITHDRAW|PAYOUT|CHECKOUT|INVOICE|SUBSCRI|BILLING|DEPOSIT|TOPUP|CASHOUT|FUNDING|REMIT|DISBURSE/
const moneyInside = (word: string) => !isMoney(word) && !MONEY_VERBS.test(word) && MONEY_INSIDE.test(word);
const GET_MONEY_ACTS = /^(?:PAY|CHARGE|REFUND|TRANSFER|WITHDRAW|DEPOSIT|PAYOUT|TOPUP|RECHARGE|CASHOUT|REDEEM|DONATE)$/;
/** "top up" written as two words is the same money act as TOPUP. */
const joinTopUp = (words: string[]): string[] => words.flatMap((word, i) => word === 'TOP' && words[i + 1] === 'UP' ? ['TOPUP'] : word === 'UP' && words[i - 1] === 'TOP' ? [] : [word]);
/** Body fields that carry money: a change with an amount, price or currency in it asks every time. */
const MONEY_FIELDS = /^(?:AMOUNT|AMOUNTS|CURRENCY|PRICE|PRICES|COST|COSTS|FEE|FEES|TIP|TOTAL|BALANCE|WALLET|IBAN|CVC|CVV)$/;

const RANK: Record<CustomApiConsent, number> = { read: 0, everyday: 1, asks: 2, unsure: 3, money: 4 };
type CallClass = { consent: CustomApiConsent; actionClass: ActionClass };
/** The class a write that asks should carry: from its ask words, else high risk. */
const askingClass = (method: CustomApiMethod, words: string[]): ActionClass => {
  const found = classifyCustomOperation(method === 'GET' ? 'POST' : method, words.filter(word => !isMoney(word)));
  return found.consent === 'asks' || found.consent === 'unsure' ? found.actionClass : 'ADMINISTRATIVE_HIGH_RISK';
};

/** Spending verbs in a GET's own name, path or summary. Only the operation's own words count, never argument values, so a
 * search for 'buy shoes' is still a read. PLACE counts only with what is placed (a bet, bid, order or trade). */
const GET_SPEND = /^(?:BUY|SELL|PURCHASE|CHECKOUT|SWAP|STAKE|UPGRADE)$/;
const PLACED = /^(?:BET|BID|ORDER|TRADE)$/;
export function getSpends(words: string[]): boolean {
  const all = joinTopUp(words);
  return all.some(word => GET_SPEND.test(word) || GET_SPEND.test(singular(word)))
    || (all.includes('PLACE') && all.some(word => PLACED.test(word) || PLACED.test(singular(word))));
}

/** Operations whose real action travels in the arguments: GraphQL, RPC and command endpoints. */
const RPC_WORDS = /^(?:GRAPHQL|GQL|RPC|JSONRPC|TRPC|SOAP|BATCH|EXECUTE|INVOKE|COMMAND|COMMANDS|ACTION|ACTIONS|OPERATION|OPERATIONS|MUTATION|MUTATIONS)$/;
const RPC_KEYS = /^(?:query|mutation|operationName|method|action|command|operation|procedure|do)$/;
function rpcStyle(op: CustomApiOperation, args: Record<string, unknown>): boolean {
  if ([...wordsOf(op.key), ...callTextWords(op.path)].some(word => RPC_WORDS.test(word))) return true;
  const body = args.requestBody;
  if (isRecord(body) && Object.entries(body).some(([key, value]) => RPC_KEYS.test(key) && typeof value === 'string')) return true;
  // A change whose query or header names its action (?action=trade, ?do=upgrade) is a command too. Not on a GET: there a
  // parameter named query is an ordinary search.
  return op.method !== 'GET' && op.parameters.some(param => (param.in === 'query' || param.in === 'header') && RPC_KEYS.test(param.name) && typeof args[param.name] === 'string');
}

/** The class of one call, from the words of the call itself, when the plan is prepared and again before it runs.
 * - Without a description (path '*') the four generic operations say nothing about a call. A money word in the path, or
 *   a money verb anywhere in the call (keys and values at any depth), is refused. Any other write is 'unsure' and asks
 *   every time, since an unknown change is never an everyday edit. A GET reads unless it deletes, sends or pays.
 * - With a description, the call's values (path, query and header values, body values at any depth) can only raise the
 *   declared class, never lower it. GraphQL, RPC and command operations carry their action in the body, so all of their
 *   text counts, keys included, and they always ask.
 * A word that contains a money word (CREATECHARGE, REFUNDED) asks every time; so does a call too large to read whole. */
export function effectiveCustomOperation(op: CustomApiOperation, args: Record<string, unknown>): CustomApiOperation {
  const input = isRecord(args) ? args : {};
  if (op.path === '*') {
    const pathWords = callTextWords(typeof input.path === 'string' ? input.path : '');
    const { words, overflow } = scanCall({ query: input.query, body: input.requestBody }, true);
    const all = joinTopUp([...pathWords, ...words]);
    const money = op.method === 'GET' ? all.some(word => GET_MONEY_ACTS.test(word)) : pathWords.some(isMoney) || all.some(word => MONEY_VERBS.test(word));
    if (money) return { ...op, consent: 'money', actionClass: op.method === 'GET' ? 'TRANSFER_OR_FINANCIAL' : 'PURCHASE_OR_SPEND' };
    if (op.method === 'GET') {
      if (overflow || all.some(moneyInside)) return { ...op, consent: 'unsure', actionClass: 'ADMINISTRATIVE_HIGH_RISK' };
      return { ...op, ...classifyCustomOperation('GET', all) };
    }
    return { ...op, consent: 'unsure', actionClass: askingClass(op.method, all) };
  }
  const rpc = rpcStyle(op, input);
  const values = scanCall(rpc ? input : { params: op.parameters.map(param => input[param.name]), body: input.requestBody }, rpc);
  const words = joinTopUp(values.words);
  // Path, query and header values say what the call acts on; free body text (a note titled "Pay rent") does not, so in an
  // ordinary operation a money verb there asks every time instead of being refused.
  const paramWords = rpc ? words : joinTopUp(scanCall(op.parameters.map(param => input[param.name]), false).words);
  const usedParamNames = op.parameters.filter(param => input[param.name] !== undefined).flatMap(param => callTextWords(param.name));
  const keyWords = joinTopUp(values.keyWords);
  const { overflow } = values;
  // The operation's own name and path, read again here so operations saved before WITHDRAW, DEPOSIT and joined money
  // words were recognised are classed the same as new ones.
  const ownWords = joinTopUp(wordsOf(op.key, op.path));
  const ownMoney = op.method === 'GET' ? ownWords.some(word => GET_MONEY_ACTS.test(word)) : ownWords.some(word => isMoney(word) || MONEY_VERBS.test(word));
  let found: CallClass | undefined;
  if (ownMoney) {
    found = { consent: 'money', actionClass: op.method === 'GET' ? 'TRANSFER_OR_FINANCIAL' : 'PURCHASE_OR_SPEND' };
  } else if (paramWords.some(word => MONEY_VERBS.test(word)) && (op.method !== 'GET' || rpc || paramWords.some(word => GET_MONEY_ACTS.test(word)))) {
    found = { consent: 'money', actionClass: 'PURCHASE_OR_SPEND' };
  } else if (overflow || words.some(word => moneyInside(word) || (op.method !== 'GET' && MONEY_VERBS.test(word))) || ownWords.some(moneyInside)
    // A path, query or header field named amount, currency, price or total on a write asks every time.
    || (op.method !== 'GET' && usedParamNames.some(word => MONEY_FIELDS.test(word)))
    // A body field named for money (refund, refund_amount, charge_now) asks every time; nouns such as order or email do not.
    || keyWords.some(word => MONEY_VERBS.test(word) || moneyInside(word) || (op.method !== 'GET' && MONEY_FIELDS.test(word)))) {
    found = { consent: 'unsure', actionClass: askingClass(op.method, words) };
  } else if (rpc) {
    // A command or GraphQL call carries its action in its arguments: only a call whose every word is known harmless is an
    // ordinary ask; any other (trade, bet, upgrade, an unknown mutation) asks every time.
    found = { consent: words.every(isHarmless) ? 'asks' : 'unsure', actionClass: askingClass(op.method, words) };
  } else if (op.method === 'GET') {
    const get = classifyCustomOperation('GET', words);
    if (get.consent !== 'read') found = get;
  } else if (words.some(word => isAsk(word) && !isMoney(word))) {
    found = { consent: 'asks', actionClass: askingClass(op.method, words) };
  }
  // The operation's own name, path and summary classed again under today's rules, so an API saved before a stricter rule
  // (such as the harmless-word list) asks as a new one would. Only ever raises.
  if (op.method !== 'GET') {
    const own = classifyCustomOperation(op.method, wordsOf(op.key, op.path, op.summary));
    if (RANK[own.consent] > RANK[found?.consent ?? op.consent]) found = own;
    // Text in another script, in the operation itself or in a path value, cannot be read as harmless.
    // A path value that is a plain word (no digits) names a thing or an action: unless it is a known harmless word, or the
    // parameter is an id or slug, it asks every time. Ids such as 42, a1b2 or 7f3e-... stay as they are.
    const pathValues = op.parameters.filter(param => param.in === 'path' && typeof input[param.name] === 'string' && !ID_PARAM.test(param.name))
      .map(param => String(input[param.name]));
    const unknownPathWord = pathValues.some(value => FOREIGN_LETTER.test(value)
      || (/\p{L}/u.test(value) && !/\d/.test(value) && callTextWords(value).some(word => !isHarmless(word))));
    if ((FOREIGN_LETTER.test(`${op.path} ${op.summary}`) || unknownPathWord) && RANK.unsure > RANK[found?.consent ?? op.consent]) {
      found = { consent: 'unsure', actionClass: askingClass(op.method, words) };
    }
  } else if (getSpends(wordsOf(op.key, op.path, op.summary)) && RANK.unsure > RANK[found?.consent ?? op.consent]) {
    // A GET named for spending (buyStock, /bets/place) is not a read, whatever its method says. Saved APIs too.
    found = { consent: 'unsure', actionClass: 'ADMINISTRATIVE_HIGH_RISK' };
  }
  return found && RANK[found.consent] > RANK[op.consent] ? { ...op, ...found } : op;
}

/** Work left for reading one description: nodes for the whole file, nodes and bytes for the current operation. */
interface SchemaBudget { totalNodes: number; nodes: number; bytes: number }
export const newSchemaBudget = (totalNodes: number = MAX_SCHEMA_NODES_TOTAL): SchemaBudget => ({ totalNodes, nodes: MAX_SCHEMA_NODES_PER_OPERATION, bytes: MAX_SCHEMA_BYTES_PER_OPERATION });
const tooComplex = () => fail('The API description is too complex to read: its definitions repeat into each other too much.', 'CUSTOM_API_SPEC_TOO_COMPLEX');
function spend(budget: SchemaBudget, bytes: number): void {
  budget.totalNodes -= 1; budget.nodes -= 1; budget.bytes -= bytes;
  if (budget.totalNodes < 0 || budget.nodes < 0 || budget.bytes < 0) throw tooComplex();
}

/** Replaces local $refs (#/components/schemas/X, #/definitions/X) up to ten levels deep, and drops anything else that points away.
 * Every node and string counts against the budget, so repeated $refs cannot grow without bound. */
function resolveSchema(schema: unknown, spec: Json, budget: SchemaBudget, depth = 0, seen: Set<string> = new Set()): unknown {
  spend(budget, 8);
  if (depth > 10) return {};
  if (Array.isArray(schema)) return schema.slice(0, 40).map(item => resolveSchema(item, spec, budget, depth + 1, seen));
  if (!isRecord(schema)) { if (typeof schema === 'string') spend(budget, Math.min(schema.length, 300)); return typeof schema === 'string' ? schema.slice(0, 300) : schema; }
  const ref = schema.$ref;
  if (typeof ref === 'string') {
    if (!ref.startsWith('#/') || seen.has(ref)) return {};
    let target: unknown = spec;
    for (const part of ref.slice(2).split('/')) target = isRecord(target) ? target[part.replace(/~1/g, '/').replace(/~0/g, '~')] : undefined;
    return resolveSchema(target, spec, budget, depth + 1, new Set([...seen, ref]));
  }
  const out: Json = {};
  for (const [key, value] of Object.entries(schema).slice(0, 60)) {
    if (/^x-/.test(key) || key === 'example' || key === 'examples' || key === 'externalDocs') continue;
    spend(budget, key.length);
    out[key] = resolveSchema(value, spec, budget, depth + 1, seen);
  }
  return out;
}

const METHODS: CustomApiMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const GENERIC: Array<Omit<CustomApiOperation, 'consent' | 'actionClass'>> = [
  { key: 'GET_REQUEST', method: 'GET', path: '*', summary: 'Read data from a path of this API', parameters: [] },
  { key: 'CREATE_REQUEST', method: 'POST', path: '*', summary: 'Create something at a path of this API', parameters: [], body: { required: false } },
  { key: 'UPDATE_REQUEST', method: 'PATCH', path: '*', summary: 'Change something at a path of this API', parameters: [], body: { required: false } },
  { key: 'DELETE_REQUEST', method: 'DELETE', path: '*', summary: 'Delete something at a path of this API', parameters: [] },
];

/** The operations of an OpenAPI 3 or Swagger 2 spec (JSON), or four generic ones without a spec. At most 60 are kept. */
export function parseCustomApiSpec(specText: string | undefined): { operations: CustomApiOperation[]; specDigest: string } {
  const text = specText?.trim() ?? '';
  const specDigest = createHash('sha256').update(text).digest('hex');
  if (!text) {
    // Stored with the class of a call with no words: reads read, and every write asks (effectiveCustomOperation).
    return { specDigest, operations: GENERIC.map(op => effectiveCustomOperation({ ...op, ...classifyCustomOperation(op.method, []) }, {})) };
  }
  if (Buffer.byteLength(text) > MAX_SPEC_BYTES) throw fail('The API description is too large (more than 10 MB).', 'CUSTOM_API_SPEC_TOO_LARGE');
  let spec: unknown;
  try { spec = JSON.parse(text); } catch {
    // YAML through the yaml library; few aliases, so a crafted file cannot expand without bound. On the main thread only
    // here (tests and small files); the server reads every description through readCustomApiSpec, which parses YAML in a
    // worker with a hard time limit.
    try { spec = parseYaml(text, { maxAliasCount: 100, prettyErrors: false }); } catch { spec = undefined; }
  }
  return { ...operationsFromSpec(spec), specDigest };
}

/** Where a description says its API lives: OpenAPI 3 servers[0], or Swagger 2 host and basePath. */
export interface CustomApiSpecServer { host?: string; path: string }
function specServer(spec: Json): CustomApiSpecServer | undefined {
  let raw: string | undefined;
  if (Array.isArray(spec.servers) && isRecord(spec.servers[0]) && typeof spec.servers[0].url === 'string') raw = spec.servers[0].url;
  else if (typeof spec.host === 'string' || typeof spec.basePath === 'string') {
    raw = `${typeof spec.host === 'string' ? `https://${spec.host}` : ''}${typeof spec.basePath === 'string' ? spec.basePath : ''}`;
  }
  if (!raw || raw.length > 500 || raw.includes('{')) return undefined;
  try {
    // //other.host is another host too, written without its scheme.
    const absolute = /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(raw);
    const url = new URL(raw, 'https://relative.invalid');
    return { ...(absolute ? { host: url.host.toLowerCase() } : {}), path: url.pathname.replace(/\/+$/, '') };
  } catch { return undefined; }
}

/** A pasted or linked YAML file may be several MB; it is read off the main thread, so a longer limit freezes nothing. */
const MAX_YAML_MS = 20_000;
const yamlModulePath = createRequire(import.meta.url).resolve('yaml');
/** YAML is parsed in a worker that is ended after a few seconds, so no description can hold the server's main thread. */
function parseYamlInWorker(text: string, timeoutMs: number): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      `const { parentPort, workerData } = require('node:worker_threads');
       try { parentPort.postMessage({ ok: true, value: require(workerData.path).parse(workerData.text, { maxAliasCount: 100, prettyErrors: false }) }); }
       catch { parentPort.postMessage({ ok: false }); }`,
      { eval: true, workerData: { path: yamlModulePath, text }, resourceLimits: { maxOldGenerationSizeMb: 256, maxYoungGenerationSizeMb: 32 } });
    const timer = setTimeout(() => { void worker.terminate(); reject(fail('The API description took too long to read.', 'CUSTOM_API_SPEC_TOO_COMPLEX')); }, timeoutMs);
    const done = (fn: () => void) => { clearTimeout(timer); void worker.terminate(); fn(); };
    worker.once('message', (message: { ok: boolean; value?: unknown }) => done(() => resolve(message.ok ? message.value : undefined)));
    // Running out of its memory limit is the usual error here: the file is too large to read, not 'not a description'.
    worker.once('error', () => done(() => reject(fail('The API description is too large to read. Paste it as JSON, or a smaller file.', 'CUSTOM_API_SPEC_TOO_COMPLEX'))));
    worker.once('exit', () => done(() => resolve(undefined)));
  });
}

/** How the server reads a description (pasted, linked or found): JSON directly, YAML in a time-limited worker. */
export async function readCustomApiSpec(specText: string | undefined, options: { maxBytes?: number; timeoutMs?: number; budget?: SchemaBudget; requireHost?: string } = {})
  : Promise<{ operations: CustomApiOperation[]; specDigest: string; server?: CustomApiSpecServer }> {
  const text = specText?.trim() ?? '';
  if (!text) return parseCustomApiSpec(undefined);
  const maxBytes = options.maxBytes ?? MAX_SPEC_BYTES;
  if (Buffer.byteLength(text) > maxBytes) throw fail(`The API description is too large (more than ${Math.round(maxBytes / 1024 / 1024)} MB).`, 'CUSTOM_API_SPEC_TOO_LARGE');
  let spec: unknown;
  try { spec = JSON.parse(text); } catch { spec = await parseYamlInWorker(text, options.timeoutMs ?? MAX_YAML_MS); }
  return { ...operationsFromSpec(spec, options.budget, options.requireHost), specDigest: createHash('sha256').update(text).digest('hex') };
}

/** The operations of a parsed description. A budget passed in is shared and used up across calls (discovery reads up to 22
 * files with one small budget). With requireHost, a description whose servers name another host is refused before any of
 * it is expanded. */
function operationsFromSpec(spec: unknown, budget: SchemaBudget = newSchemaBudget(), requireHost?: string): { operations: CustomApiOperation[]; server?: CustomApiSpecServer } {
  if (!isRecord(spec) || (typeof spec.openapi !== 'string' && spec.swagger !== '2.0') || !isRecord(spec.paths)) {
    throw fail('The API description must be an OpenAPI or Swagger file (JSON or YAML).', 'CUSTOM_API_SPEC_INVALID');
  }
  const server = specServer(spec);
  if (requireHost && server?.host && server.host !== requireHost.toLowerCase()) throw fail('This description is for another address.', 'CUSTOM_API_SPEC_OTHER_HOST');
  const operations: CustomApiOperation[] = [];
  const used = new Set<string>();
  let leftOut = 0;
  for (const [path, item] of Object.entries(spec.paths)) {
    if (!isRecord(item) || !path.startsWith('/') || path.length > 300 || /[?#\\]|\.\./.test(path)) continue;
    const shared = Array.isArray(item.parameters) ? item.parameters : [];
    for (const method of METHODS) {
      const op = item[method.toLowerCase()];
      if (!isRecord(op) || op.deprecated === true || operations.length >= MAX_OPERATIONS) continue;
      budget.nodes = MAX_SCHEMA_NODES_PER_OPERATION; budget.bytes = MAX_SCHEMA_BYTES_PER_OPERATION;
      // One operation over its own budget is left out; the rest of the description still reads. Only the whole-file
      // budget refuses the file.
      try {
      const parameters: CustomApiParameter[] = [];
      let swaggerBody: Json | undefined;
      for (const raw of [...shared, ...(Array.isArray(op.parameters) ? op.parameters : [])].slice(0, 40)) {
        const param = resolveSchema(raw, spec, budget) as Json;
        if (!isRecord(param) || typeof param.name !== 'string' || !/^[A-Za-z0-9_.-]{1,100}$/.test(param.name)) continue;
        if (param.in === 'body') { swaggerBody = param; continue; }
        if (param.in !== 'path' && param.in !== 'query' && param.in !== 'header') continue;
        if (param.in === 'header' && (FORBIDDEN_HEADERS.test(param.name) || /^authorization$/i.test(param.name))) continue;
        if (param.name === 'requestBody' || parameters.some(existing => existing.name === param.name)) continue;
        parameters.push({ name: param.name, in: param.in, required: param.in === 'path' || param.required === true,
          ...(plain(param.description, 200) ? { description: plain(param.description, 200) } : {}),
          schema: resolveSchema(param.schema ?? (param.type ? { type: param.type } : { type: 'string' }), spec, budget) });
      }
      if ([...path.matchAll(/\{([^}]+)\}/g)].some(match => !parameters.some(param => param.in === 'path' && param.name === match[1]))) continue;
      let body: CustomApiOperation['body'];
      const requestBody = resolveSchema(op.requestBody, spec, budget);
      if (method !== 'GET' && isRecord(requestBody) && isRecord(requestBody.content)) {
        const content = requestBody.content as Json;
        const jsonType = Object.keys(content).find(type => /^application\/(?:[\w.+-]*\+)?json\b/i.test(type) || type === '*/*');
        const mediaType: CustomApiMediaType | undefined = jsonType ? 'application/json'
          : content['application/x-www-form-urlencoded'] ? 'application/x-www-form-urlencoded'
          : content['multipart/form-data'] ? 'application/x-www-form-urlencoded'
          : Object.keys(content).some(type => type.startsWith('text/')) ? 'text/plain' : undefined;
        if (!mediaType) continue; // Files and other binary bodies are not sent from chat.
        const media = content[jsonType ?? (mediaType === 'text/plain' ? Object.keys(content).find(type => type.startsWith('text/'))! : content['application/x-www-form-urlencoded'] ? 'application/x-www-form-urlencoded' : 'multipart/form-data')];
        body = { required: requestBody.required === true, schema: isRecord(media) ? media.schema ?? {} : {}, mediaType };
      } else if (method !== 'GET' && swaggerBody) body = { required: swaggerBody.required === true, schema: swaggerBody.schema ?? {}, mediaType: 'application/json' };
      const operationId = typeof op.operationId === 'string' ? op.operationId : '';
      let key = (wordsOf(operationId).join('_') || [method, ...wordsOf(path)].join('_')).slice(0, 56).replace(/_+$/, '') || method;
      for (let n = 2; used.has(key); n += 1) key = `${key.slice(0, 54)}_${n}`;
      used.add(key);
      const summary = plain(op.summary, 160) || plain(op.description, 160) || wordsOf(operationId || `${method} ${path}`).join(' ').toLowerCase();
      const sorted = classifyCustomOperation(method, wordsOf(operationId, path, plain(op.summary, 160)));
      // A write named or described in another script cannot be read as harmless: it asks every time.
      const foreign = method !== 'GET' && RANK[sorted.consent] < RANK.unsure
        && FOREIGN_LETTER.test(`${operationId} ${path} ${plain(op.summary, 160)} ${plain(op.description, 160)}`);
      // A GET whose own name, path or summary spends (buy, sell, swap, place a bet) asks every time; GET /orders stays a read.
      const spendingGet = method === 'GET' && sorted.consent === 'read' && getSpends(wordsOf(operationId, path, summary));
      operations.push({ key, method, path, summary, parameters, ...(body ? { body } : {}),
        ...(foreign || spendingGet ? { consent: 'unsure' as const, actionClass: 'ADMINISTRATIVE_HIGH_RISK' as const } : sorted) });
      } catch (error) {
        if (budget.totalNodes >= 0 && (error as { code?: string }).code === 'CUSTOM_API_SPEC_TOO_COMPLEX') { leftOut += 1; continue; }
        throw error;
      }
    }
  }
  if (!operations.length) throw leftOut ? tooComplex() : fail('No usable operations were found in the API description.', 'CUSTOM_API_SPEC_EMPTY');
  if (Buffer.byteLength(JSON.stringify(operations)) > MAX_STORED_OPERATIONS_BYTES) throw tooComplex();
  return { operations, ...(server ? { server } : {}) };
}

/** The JSON schema the selector model fills for one operation. */
export function customOperationSchema(op: CustomApiOperation): Record<string, unknown> {
  if (op.path === '*') {
    return { type: 'object', additionalProperties: false, required: ['path'], properties: {
      path: { type: 'string', description: 'Path under the API base URL, starting with /' },
      query: { type: 'object', description: 'Query parameters (text, numbers or true/false)' },
      ...(op.body ? { requestBody: { type: 'object', description: 'JSON body' } } : {}),
    } };
  }
  const properties: Json = {};
  for (const param of op.parameters) properties[param.name] = { ...(isRecord(param.schema) ? param.schema : {}), ...(param.description ? { description: param.description } : {}) };
  if (op.body) properties.requestBody = isRecord(op.body.schema) ? op.body.schema : {};
  return { type: 'object', additionalProperties: false, properties,
    required: [...op.parameters.filter(param => param.required).map(param => param.name), ...(op.body?.required ? ['requestBody'] : [])] };
}

// ---------------------------------------------------------------------------------------------------------------------------
// Building and sending one request

export interface CustomApiRequest { url: URL; method: CustomApiMethod; body?: Buffer; contentType?: string; headers: Record<string, string> }
const scalar = (value: unknown): value is string | number | boolean =>
  (typeof value === 'string' && value.length <= 2000) || (typeof value === 'number' && Number.isFinite(value)) || typeof value === 'boolean';

/** One request from declared parameters only. The final URL must keep the base URL's origin and path. */
export function buildCustomApiRequest(baseUrl: string, op: CustomApiOperation, args: Record<string, unknown>): CustomApiRequest {
  if (!isRecord(args)) throw fail('The request arguments are not valid.', 'CUSTOM_API_ARGUMENTS_INVALID');
  const base = publicHttpsUrl(baseUrl);
  const basePath = base.pathname.replace(/\/+$/, '');
  const allowed = op.path === '*' ? new Set(['path', 'query', ...(op.body ? ['requestBody'] : [])])
    : new Set([...op.parameters.map(param => param.name), ...(op.body ? ['requestBody'] : [])]);
  for (const key of Object.keys(args)) if (!allowed.has(key)) throw fail('The request used an argument this API does not have.', 'CUSTOM_API_ARGUMENTS_INVALID');
  let path: string;
  const query: Array<[string, string]> = [];
  const headers: Record<string, string> = {};
  if (op.path === '*') {
    if (typeof args.path !== 'string' || !/^\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]{0,500}$/.test(args.path) || /\/\/|(?:^|\/)\.{1,2}(?:\/|$)/.test(args.path)) {
      throw fail('The request path is not valid.', 'CUSTOM_API_ARGUMENTS_INVALID');
    }
    path = args.path;
    if (args.query !== undefined) {
      if (!isRecord(args.query)) throw fail('The request arguments are not valid.', 'CUSTOM_API_ARGUMENTS_INVALID');
      for (const [name, value] of Object.entries(args.query).slice(0, 30)) {
        if (!/^[A-Za-z0-9_.\-[\]]{1,100}$/.test(name) || !scalar(value)) throw fail('The request arguments are not valid.', 'CUSTOM_API_ARGUMENTS_INVALID');
        query.push([name, String(value)]);
      }
    }
  } else {
    path = op.path.replace(/\{([^}]+)\}/g, (_match, name: string) => {
      const value = args[name];
      if (!scalar(value) || value === '' || value === '.' || value === '..') throw fail('A required detail for this request is missing.', 'CUSTOM_API_ARGUMENTS_INVALID');
      return encodeURIComponent(String(value));
    });
    for (const param of op.parameters) {
      const value = args[param.name];
      if (value === undefined || value === null) { if (param.required) throw fail('A required detail for this request is missing.', 'CUSTOM_API_ARGUMENTS_INVALID'); continue; }
      if (param.in === 'header') {
        if (!scalar(value) || /[\r\n]/.test(String(value))) throw fail('The request arguments are not valid.', 'CUSTOM_API_ARGUMENTS_INVALID');
        headers[param.name] = String(value);
        continue;
      }
      if (param.in !== 'query') continue;
      if (Array.isArray(value) && value.length <= 30 && value.every(scalar)) value.forEach(item => query.push([param.name, String(item)]));
      else if (scalar(value)) query.push([param.name, String(value)]);
      else throw fail('The request arguments are not valid.', 'CUSTOM_API_ARGUMENTS_INVALID');
    }
  }
  const url = new URL(base.origin + basePath + path);
  if (url.origin !== base.origin || (url.pathname !== basePath && !url.pathname.startsWith(`${basePath}/`))) {
    throw fail('The request would leave this API.', 'CUSTOM_API_ARGUMENTS_INVALID');
  }
  for (const [name, value] of query) url.searchParams.append(name, value);
  let body: Buffer | undefined;
  let contentType: string | undefined;
  if (args.requestBody !== undefined) {
    if (op.method === 'GET' || !op.body) throw fail('The request arguments are not valid.', 'CUSTOM_API_ARGUMENTS_INVALID');
    const mediaType = op.body.mediaType ?? 'application/json';
    if (mediaType === 'application/x-www-form-urlencoded') {
      if (!isRecord(args.requestBody)) throw fail('The request arguments are not valid.', 'CUSTOM_API_ARGUMENTS_INVALID');
      const form = new URLSearchParams();
      for (const [name, value] of Object.entries(args.requestBody)) {
        if (Array.isArray(value) && value.every(scalar)) value.forEach(item => form.append(name, String(item)));
        else if (scalar(value)) form.append(name, String(value));
        else if (value !== undefined && value !== null) form.append(name, JSON.stringify(value));
      }
      body = Buffer.from(form.toString());
    } else if (mediaType === 'text/plain') {
      body = Buffer.from(typeof args.requestBody === 'string' ? args.requestBody : JSON.stringify(args.requestBody));
    } else body = Buffer.from(JSON.stringify(args.requestBody));
    contentType = mediaType === 'text/plain' ? 'text/plain; charset=utf-8' : mediaType;
    if (body.length > MAX_BODY_BYTES) throw fail('The request is too large (more than 1 MB).', 'CUSTOM_API_BODY_TOO_LARGE');
  } else if (op.body?.required) throw fail('A required detail for this request is missing.', 'CUSTOM_API_ARGUMENTS_INVALID');
  return { url: publicHttpsUrl(url.href), method: op.method, headers, ...(body ? { body, contentType } : {}) };
}

const FORBIDDEN_HEADERS = /^(?:host|content-length|content-type|transfer-encoding|connection|cookie|accept-encoding|te|upgrade|proxy-.*)$/i;
/** Adds the key the way the person chose. Returns the headers to send; a query key is set on the URL copy. */
export function applyCustomApiAuth(req: CustomApiRequest, style: CustomApiAuthStyle, name: string | null, key: string): { url: URL; headers: Record<string, string> } {
  const url = new URL(req.url.href), headers: Record<string, string> = { ...req.headers, ...(req.contentType ? { 'Content-Type': req.contentType } : {}) };
  if (style === 'none') return { url, headers };
  if (!key || /[\r\n\u0000]/.test(key)) throw fail('The saved key cannot be used.', 'CUSTOM_API_KEY_INVALID', 409);
  if (style === 'bearer' || style === 'oauth2') headers.Authorization = `Bearer ${key}`;
  else if (style === 'basic') headers.Authorization = `Basic ${Buffer.from(key).toString('base64')}`;
  else if (style === 'header') {
    if (!name || !/^[A-Za-z0-9_.!#$%&'*+^`|~-]{1,100}$/.test(name) || FORBIDDEN_HEADERS.test(name)) throw fail('The key header name cannot be used.', 'CUSTOM_API_KEY_INVALID', 409);
    headers[name] = key;
  } else if (style === 'query') {
    if (!name || !/^[A-Za-z0-9_.-]{1,100}$/.test(name)) throw fail('The key parameter name cannot be used.', 'CUSTOM_API_KEY_INVALID', 409);
    url.searchParams.set(name, key);
  }
  return { url, headers };
}

/** Any copy of the key an API echoes back is replaced before the result reaches the model or the card. */
export function scrubSecret(text: string, key: string): string {
  if (!key || key.length < 4) return text;
  const forms = new Set([key, encodeURIComponent(key), Buffer.from(key).toString('base64'), JSON.stringify(key).slice(1, -1)]);
  let out = text;
  for (const form of forms) if (form.length >= 4) out = out.split(form).join('[hidden]');
  return out;
}

export interface CustomApiTransport {
  resolve: PublicResolver;
  open(url: URL, pinnedLookup: LookupFunction, signal: AbortSignal, method: string, headers: Record<string, string>, body?: Buffer): Promise<IncomingMessage>;
}
const defaultTransport: CustomApiTransport = {
  resolve: hostname => lookup(hostname, { all: true, verbatim: true }),
  open: (url, pinnedLookup, signal, method, headers, body) => new Promise((resolve, reject) => {
    const req = request(url, { method, agent: false, lookup: pinnedLookup, signal, headers: {
      Accept: 'application/json, text/plain;q=0.8, */*;q=0.5', 'Accept-Encoding': 'identity', 'User-Agent': 'Xroga-Custom-API/1.0',
      ...(body ? { 'Content-Length': String(body.length) } : {}), ...headers } }, resolve);
    req.on('error', reject);
    req.end(body);
  }),
};
let transport = defaultTransport;
/** Test-only: replaces the network. */
export function setCustomApiTransportForTests(value?: CustomApiTransport): void { transport = value ?? defaultTransport; }

/**
 * One attempt, pinned DNS, 60 s, 5 MiB. Redirects are followed only on the same address (scheme, host and port), so the key never
 * reaches another site; a redirect elsewhere is returned unfollowed. Errors carry no URL or key.
 */
export async function sendCustomApiRequest(url: URL, method: string, headers: Record<string, string>, body?: Buffer, io: CustomApiTransport = transport)
  : Promise<{ statusCode: number; contentType: string; text: string }> {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), CALL_TIMEOUT_MS);
  let response: IncomingMessage | undefined;
  try {
    let current = url, currentMethod = method, currentBody = body, currentHeaders = headers;
    for (let redirects = 0; ; redirects += 1) {
      const pinned = await admitPublicTarget(current, io.resolve, controller.signal);
      response = await io.open(current, pinned, controller.signal, currentMethod, currentHeaders, currentBody);
      const status = response.statusCode ?? 0;
      if (![301, 302, 303, 307, 308].includes(status)) break;
      const location = response.headers.location;
      let next: URL | undefined;
      try { next = location ? publicHttpsUrl(location, current) : undefined; } catch { next = undefined; }
      if (!next || next.origin !== url.origin || redirects >= MAX_REDIRECTS) return { statusCode: status, contentType: '', text: '' };
      response.destroy();
      // 307/308 repeat the same request; the others continue as a read, as browsers do.
      if (status !== 307 && status !== 308) {
        currentMethod = 'GET'; currentBody = undefined;
        currentHeaders = Object.fromEntries(Object.entries(currentHeaders).filter(([name]) => !/^content-type$/i.test(name)));
      }
      current = next;
    }
    const statusCode = response.statusCode ?? 0;
    const encoding = response.headers['content-encoding'];
    if (encoding && encoding !== 'identity') throw fail('Your API answered in a form Xroga cannot read.', 'CUSTOM_API_RESPONSE_UNREADABLE', 502);
    const declared = response.headers['content-length'];
    if (declared && Number(declared) > MAX_RESPONSE_BYTES) throw fail('Your API answered with more data than Xroga reads at once.', 'CUSTOM_API_RESPONSE_TOO_LARGE', 502);
    const chunks: Buffer[] = [];
    let count = 0;
    for await (const chunk of response) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      count += bytes.length;
      if (count > MAX_RESPONSE_BYTES) throw fail('Your API answered with more data than Xroga reads at once.', 'CUSTOM_API_RESPONSE_TOO_LARGE', 502);
      chunks.push(bytes);
    }
    return { statusCode, contentType: String(response.headers['content-type'] ?? ''), text: Buffer.concat(chunks, count).toString('utf8') };
  } catch (error) {
    if (error instanceof ComposioClientError) throw error;
    if (controller.signal.aborted) throw fail('Your API did not answer in time. It may or may not have acted; check before trying again.', 'CUSTOM_API_TIMEOUT', 504);
    throw fail('Xroga could not reach your API. It may or may not have acted; check before trying again.', 'CUSTOM_API_UNREACHABLE', 502);
  } finally { clearTimeout(timer); response?.destroy(); controller.abort(); }
}

// ---------------------------------------------------------------------------------------------------------------------------
// Storage (owner-scoped)

export interface CustomApiStore {
  list(): Promise<CustomApiRow[]>;
  get(id: string): Promise<CustomApiRow | undefined>;
  insert(row: CustomApiRow): Promise<void>;
  revoke(id: string): Promise<boolean>;
  /** Counts one call against the API's durable daily limit; false when the limit is reached. */
  reserveCall(row: CustomApiRow): Promise<boolean>;
}
const toRow = (row: Json): CustomApiRow => ({
  id: String(row.id), userId: String(row.user_id), name: String(row.name), baseUrl: String(row.base_url),
  authStyle: String(row.auth_style) as CustomApiAuthStyle, authName: row.auth_name ? String(row.auth_name) : null,
  tokenUrl: row.token_url ? String(row.token_url) : null,
  operations: Array.isArray(row.operations) ? row.operations as CustomApiOperation[] : [], specDigest: String(row.spec_digest),
  keyCiphertext: row.key_ciphertext ? String(row.key_ciphertext) : null, credentialRevision: Number(row.credential_revision),
  dailyCallLimit: row.daily_call_limit === null || row.daily_call_limit === undefined ? null : Number(row.daily_call_limit), callsDay: row.calls_day ? String(row.calls_day) : null, callsCount: Number(row.calls_count),
  revokedAt: row.revoked_at ? String(row.revoked_at) : null,
});
const unavailable = () => fail('Xroga could not reach your saved APIs right now.', 'CUSTOM_API_STORE_UNAVAILABLE', 503);

export function supabaseCustomApiStore(context: TenantContext): CustomApiStore {
  const actor = requireTenantContext(context);
  const db = () => getTenantSupabaseAdmin(actor).from('custom_api_connections');
  return {
    async list() {
      const { data, error } = await db().select('*').eq('user_id', actor.userId).is('revoked_at', null).order('created_at', { ascending: false }).limit(1000);
      if (error) throw unavailable();
      return ((data ?? []) as Json[]).map(toRow);
    },
    async get(id) {
      const { data, error } = await db().select('*').eq('user_id', actor.userId).eq('id', id).maybeSingle();
      if (error) throw unavailable();
      return data ? toRow(data as Json) : undefined;
    },
    async insert(row) {
      if (row.userId !== actor.userId) throw unavailable();
      const { error } = await db().insert({ id: row.id, user_id: actor.userId, name: row.name, base_url: row.baseUrl, auth_style: row.authStyle,
        auth_name: row.authName, token_url: row.tokenUrl, operations: row.operations, spec_digest: row.specDigest, key_ciphertext: row.keyCiphertext,
        credential_revision: row.credentialRevision, daily_call_limit: row.dailyCallLimit });
      if (error) throw unavailable();
    },
    async revoke(id) {
      const { data, error } = await db().update({ revoked_at: new Date().toISOString(), key_ciphertext: null })
        .eq('user_id', actor.userId).eq('id', id).is('revoked_at', null).select('id');
      if (error) throw unavailable();
      return Array.isArray(data) && data.length > 0;
    },
    async reserveCall(row) {
      let current: CustomApiRow | undefined = row;
      for (let attempt = 0; attempt < 3 && current && !current.revokedAt; attempt += 1) {
        const today = new Date().toISOString().slice(0, 10);
        const used = current.callsDay === today ? current.callsCount : 0;
        if (current.dailyCallLimit !== null && used >= current.dailyCallLimit) return false;
        let query = db().update({ calls_day: today, calls_count: used + 1 }).eq('user_id', actor.userId).eq('id', current.id)
          .is('revoked_at', null).eq('calls_count', current.callsCount);
        query = current.callsDay ? query.eq('calls_day', current.callsDay) : query.is('calls_day', null);
        const { data, error } = await query.select('id');
        if (error) throw unavailable();
        if (Array.isArray(data) && data.length === 1) return true;
        current = await this.get(current.id);
      }
      return false;
    },
  };
}
let storeFactory: (context: TenantContext) => CustomApiStore = supabaseCustomApiStore;
/** Test-only: replaces the database. */
export function setCustomApiStoreForTests(factory?: (context: TenantContext) => CustomApiStore): void { storeFactory = factory ?? supabaseCustomApiStore; }

let persistReceipt = persistSecurityDecision;
/** Test-only: replaces the audit table that keeps each egress receipt. */
export function setCustomApiReceiptStoreForTests(value?: typeof persistSecurityDecision): void { persistReceipt = value ?? persistSecurityDecision; }

const vaultBinding = (context: TenantContext, row: Pick<CustomApiRow, 'id' | 'credentialRevision'>) => ({
  tenant: context.tenantId, owner: context.userId, provider: 'custom-api', account: customApiToolkit(row.id),
  credentialType: 'api-key', recordId: row.id, revision: String(row.credentialRevision), scope: 'custom-api',
});

// ---------------------------------------------------------------------------------------------------------------------------
// Registration and listing (the person's own Plugins page)

export interface CustomApiRegistration {
  name: string; baseUrl: string; specText?: string; specUrl?: string; authStyle: CustomApiAuthStyle; authName?: string; apiKey?: string;
  /** OAuth 2 client credentials: the token address, the client id (apiKey is the client secret) and an optional scope. */
  tokenUrl?: string; clientId?: string; scope?: string;
  /** Optional: the most calls Xroga may make to this API in a day. No limit when left out. */
  dailyCallLimit?: number;
}
export interface SafeCustomApi {
  id: string; toolkit: string; name: string; host: string; authStyle: CustomApiAuthStyle; hasKey: boolean;
  operations: Array<{ title: string; kind: 'reads' | 'changes' | 'asks first' | 'not offered' }>;
}
const kindOf = (consent: CustomApiConsent): SafeCustomApi['operations'][number]['kind'] =>
  consent === 'read' ? 'reads' : consent === 'everyday' ? 'changes' : consent === 'asks' || consent === 'unsure' ? 'asks first' : 'not offered';
export function safeCustomApi(row: CustomApiRow): SafeCustomApi {
  return { id: row.id, toolkit: customApiToolkit(row.id), name: row.name, host: new URL(row.baseUrl).host, authStyle: row.authStyle,
    hasKey: !!row.keyCiphertext, operations: row.operations.map(op => ({ title: op.summary, kind: kindOf(op.consent) })) };
}
/** Reads one public description file through the bounded, address-checked fetch. Undefined when it cannot be read. */
async function readSpecFrom(url: string, timeoutMs: number, maxBytes: number = MAX_SPEC_BYTES): Promise<string | undefined> {
  try {
    const fetched = await boundedPublicGet(url, { maxBytes, timeoutMs, maxRedirects: 5 });
    return fetched.bytes.toString('utf8');
  } catch { return undefined; }
}

/** The places APIs usually publish their OpenAPI or Swagger description, tried under the API's own path and at its host root. */
export const SPEC_LOCATIONS = ['openapi.json', 'openapi.yaml', 'swagger.json', 'swagger.yaml', 'v3/api-docs', 'api-docs', '.well-known/openapi.json',
  'openapi', 'swagger/v1/swagger.json', 'api/openapi.json', 'docs/openapi.json'] as const;
/** A found file is much smaller than a pasted one may be, and the whole search has one deadline. */
const MAX_DISCOVERED_SPEC_BYTES = 1024 * 1024;
const DISCOVERY_DEADLINE_MS = 20_000;
const DISCOVERY_YAML_MS = 2_000;
/** Schema work for the whole search (about a tenth of one pasted file's budget). */
const DISCOVERY_SCHEMA_NODES = 50_000;

export function specCandidates(base: URL): string[] {
  const roots = [`${base.origin}${base.pathname.replace(/\/+$/, '')}/`, `${base.origin}/`];
  return [...new Set(roots.flatMap(root => SPEC_LOCATIONS.map(path => new URL(path, root).href)))].slice(0, 22);
}

/** Only text that starts like a JSON object, or YAML that names openapi or swagger near the top, is parsed at all. A web page
 * (a site that answers every address with its home page) is skipped without parsing. */
export function looksLikeSpec(text: string): boolean {
  const head = text.trimStart().slice(0, 4096);
  if (head.startsWith('<')) return false;
  return head.startsWith('{') || /(?:^|\n)\s*["']?(?:openapi|swagger)["']?\s*:/.test(head);
}

type SpecReader = (url: string, timeoutMs: number, maxBytes: number) => Promise<string | undefined>;
let specReader: SpecReader = readSpecFrom;
/** Tests only: replaces how a description file is fetched, so no test reaches the internet. */
export function setCustomApiSpecReaderForTests(value?: SpecReader): void { specReader = value ?? readSpecFrom; }

/** Finds the API's own description at its usual places: the first file that reads as a usable description of this same
 * host wins. A file whose servers name another host is not this API's description and is skipped. */
export async function discoverSpec(base: URL, read: SpecReader = specReader, deadlineMs = DISCOVERY_DEADLINE_MS): Promise<string | undefined> {
  const candidates = specCandidates(base);
  const until = Date.now() + deadlineMs;
  // One small budget for the whole search: a host that answers every address with a file of repeated $refs uses it up once,
  // not 22 times. Registration then reads the chosen file once more with the normal budget.
  const budget = newSchemaBudget(DISCOVERY_SCHEMA_NODES);
  // A few at a time, so a slow or silent server cannot hold the person's request for long.
  for (let start = 0; start < candidates.length; start += 6) {
    const left = until - Date.now();
    if (left <= 0 || budget.totalNodes <= 0) return undefined;
    const texts = await Promise.all(candidates.slice(start, start + 6).map(url => read(url, Math.min(8_000, left), MAX_DISCOVERED_SPEC_BYTES)));
    for (const text of texts) {
      // Let other requests run between files, so the deadline and everyone else's work are not held up.
      await new Promise<void>(resolve => setImmediate(resolve));
      if (Date.now() >= until || budget.totalNodes <= 0) return undefined;
      if (!text?.trim() || Buffer.byteLength(text) > MAX_DISCOVERED_SPEC_BYTES || !looksLikeSpec(text)) continue;
      try {
        await readCustomApiSpec(text, { maxBytes: MAX_DISCOVERED_SPEC_BYTES, timeoutMs: Math.min(DISCOVERY_YAML_MS, Math.max(1, until - Date.now())), budget, requireHost: base.host });
        return text;
      } catch { /* not a usable description of this host; try the next place */ }
    }
  }
  return undefined;
}

/** Fits a description's paths to the address the person typed, without ever widening it:
 * - typed address without a path, description server /v1: calls go to /v1/... (the typed host, narrowed to /v1);
 * - typed address /v1, description paths already starting /v1/: the /v1 is not repeated.
 * A server on another host is ignored: the typed host is the only one ever called. */
export function fitSpecToBase(base: URL, server: CustomApiSpecServer | undefined, operations: CustomApiOperation[]): { baseUrl: string; operations: CustomApiOperation[] } {
  let basePath = base.pathname.replace(/\/+$/, '');
  // The server path is used when it only narrows what was typed: nothing typed, or a typed /api under a server /api/v1.
  if (server?.path && server.path !== '/' && (!server.host || server.host === base.host.toLowerCase())
    && (!basePath || server.path.startsWith(`${basePath}/`))
    && /^\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]{1,200}$/.test(server.path) && !/\/\/|(?:^|\/)\.{1,2}(?:\/|$)/.test(server.path)) basePath = server.path;
  let fitted = operations;
  const described = operations.filter(op => op.path !== '*');
  if (basePath && described.length && described.every(op => op.path.startsWith(`${basePath}/`))) {
    fitted = operations.map(op => op.path === '*' ? op : { ...op, path: op.path.slice(basePath.length) });
  }
  return { baseUrl: `${base.origin}${basePath}`, operations: fitted };
}
const requireEnabled = () => { if (!customApiEnabled()) throw fail('Connecting your own API is not switched on yet.', 'CUSTOM_API_OFF', 403); };

export async function registerCustomApi(context: TenantContext, input: CustomApiRegistration): Promise<SafeCustomApi> {
  requireEnabled();
  const actor = requireTenantContext(context);
  const name = plain(input.name, 60);
  if (!name) throw fail('Give the API a name.', 'CUSTOM_API_NAME_REQUIRED');
  let base: URL;
  try { base = publicHttpsUrl(input.baseUrl.trim()); } catch { throw fail('The address must be a public https:// address.', 'CUSTOM_API_URL_INVALID'); }
  if (base.search) throw fail('The address must not contain a ? part. Add the key below instead.', 'CUSTOM_API_URL_INVALID');
  if (!['bearer', 'header', 'query', 'basic', 'oauth2', 'none'].includes(input.authStyle)) throw fail('Choose how the key is sent.', 'CUSTOM_API_AUTH_INVALID');
  let tokenUrl: string | null = null;
  if (input.authStyle === 'oauth2') {
    try { tokenUrl = publicHttpsUrl(input.tokenUrl?.trim() ?? '').href; } catch { throw fail('The token address must be a public https:// address.', 'CUSTOM_API_AUTH_INVALID'); }
    if (!input.clientId?.trim() || input.clientId.length > 500 || /[\r\n\u0000]/.test(input.clientId)) throw fail('Paste the client id.', 'CUSTOM_API_AUTH_INVALID');
    if (input.scope && (input.scope.length > 1000 || /[\r\n\u0000]/.test(input.scope))) throw fail('The scope is not valid.', 'CUSTOM_API_AUTH_INVALID');
  }
  const dailyCallLimit = input.dailyCallLimit === undefined || input.dailyCallLimit === null ? null : Number(input.dailyCallLimit);
  if (dailyCallLimit !== null && (!Number.isSafeInteger(dailyCallLimit) || dailyCallLimit < 1)) throw fail('The daily limit must be a whole number.', 'CUSTOM_API_LIMIT_INVALID');
  const authName = input.authStyle === 'header' || input.authStyle === 'query' ? (input.authName?.trim() ?? '') : '';
  if ((input.authStyle === 'header' && (!/^[A-Za-z0-9_.!#$%&'*+^`|~-]{1,100}$/.test(authName) || FORBIDDEN_HEADERS.test(authName)))
    || (input.authStyle === 'query' && !/^[A-Za-z0-9_.-]{1,100}$/.test(authName))) throw fail('The key name is not valid.', 'CUSTOM_API_AUTH_INVALID');
  const apiKey = input.apiKey ?? '';
  if (input.authStyle !== 'none' && (!apiKey || apiKey.length > 8000 || /[\r\n\u0000]/.test(apiKey))) throw fail(input.authStyle === 'oauth2' ? 'Paste the client secret.' : 'Paste the API key.', 'CUSTOM_API_KEY_REQUIRED');
  let specText = input.specText;
  if (!specText?.trim() && input.specUrl?.trim()) {
    specText = await specReader(input.specUrl.trim(), 30_000, MAX_SPEC_BYTES);
    if (specText === undefined) throw fail('Xroga could not read the API description from that link.', 'CUSTOM_API_SPEC_UNREACHABLE');
  }
  // No description given: Xroga reads the API itself at its usual places. What each action does comes from the API's own
  // description, never from the name the person typed. When none is published, each call is classed by its own path and body.
  if (!specText?.trim()) specText = await discoverSpec(base);
  const read = await readCustomApiSpec(specText);
  const { baseUrl, operations } = fitSpecToBase(base, read.server, read.operations);
  const specDigest = read.specDigest;
  const store = storeFactory(actor);
  const row: CustomApiRow = {
    id: String(randomInt(1_000_000_000, 9_999_999_999)), userId: actor.userId, name, baseUrl,
    authStyle: input.authStyle, authName: authName || null, tokenUrl, operations, specDigest, keyCiphertext: null, credentialRevision: 1,
    dailyCallLimit, callsDay: null, callsCount: 0, revokedAt: null,
  };
  // For OAuth 2 the sealed value holds the client id and secret together; the plain secret is never stored.
  const sealed = input.authStyle === 'oauth2' ? JSON.stringify({ clientId: input.clientId!.trim(), clientSecret: apiKey, scope: input.scope?.trim() || undefined }) : apiKey;
  if (input.authStyle !== 'none') row.keyCiphertext = await runtimeCredentialVault().seal(actor, vaultBinding(actor, row), sealed);
  await store.insert(row);
  return safeCustomApi(row);
}

export async function listCustomApis(context: TenantContext): Promise<SafeCustomApi[]> {
  if (!customApiEnabled()) return [];
  return (await storeFactory(requireTenantContext(context)).list()).map(safeCustomApi);
}

export async function removeCustomApi(context: TenantContext, id: string): Promise<boolean> {
  requireEnabled();
  if (!/^\d{10}$/.test(id)) return false;
  return storeFactory(requireTenantContext(context)).revoke(id);
}

// ---------------------------------------------------------------------------------------------------------------------------
// Chat: candidates, plans, dispatch

/** The person's own operations for this kind of request, most relevant first. Money operations are never offered. */
export async function customApiCandidates(context: TenantContext, mode: 'read' | 'action', text: string, limit = MAX_CUSTOM_API_CANDIDATES): Promise<XrogaConnectTool[]> {
  if (!customApiEnabled()) return [];
  const rows = await storeFactory(requireTenantContext(context)).list();
  const wanted = new Set(wordsOf(text).map(singular));
  const scored: Array<{ tool: XrogaConnectTool; score: number }> = [];
  for (const row of rows) {
    if (row.revokedAt || (row.authStyle !== 'none' && !row.keyCiphertext)) continue;
    const nameWords = wordsOf(row.name).map(singular);
    const named = nameWords.length > 0 && nameWords.every(word => wanted.has(word));
    for (const saved of row.operations) {
      const ownWords = wordsOf(saved.key, saved.path === '*' ? '' : saved.path, saved.summary);
      // A GET saved as a read before spending GETs were recognised is offered as an action that asks, not as a read. Only
      // that case moves between the lists; every call is still fully classed again when it is prepared and when it runs.
      const op: CustomApiOperation = saved.consent === 'read' && saved.method === 'GET' && getSpends(ownWords)
        ? { ...saved, consent: 'unsure', actionClass: 'ADMINISTRATIVE_HIGH_RISK' } : saved;
      if (op.consent === 'money' || (mode === 'read') !== (op.consent === 'read')) continue;
      const words = new Set(ownWords.map(singular));
      const score = [...wanted].filter(word => words.has(word)).length + (named ? 3 : 0);
      scored.push({ score, tool: {
        slug: customApiSlug(row.id, op.key), toolkit: customApiToolkit(row.id), name: `${row.name}: ${op.summary}`,
        description: `Your own API "${row.name}" (${op.method}). ${op.summary}`, inputSchema: customOperationSchema(op),
        risk: op.consent === 'read' ? 'read' : op.method === 'DELETE' ? 'destructive' : 'write', requiresConfirmation: true,
      } });
    }
  }
  // With a single operation set there is nothing to rank; otherwise only operations that share a word with the request.
  const relevant = scored.length <= limit ? scored : scored.filter(item => item.score > 0);
  return relevant.sort((left, right) => right.score - left.score).slice(0, limit).map(item => item.tool);
}

/** The operation a slug names, looked up for the verified owner only. */
export async function resolveCustomApiOperation(context: TenantContext, slug: string): Promise<{ row: CustomApiRow; op: CustomApiOperation } | undefined> {
  if (!customApiEnabled()) return undefined;
  const parsed = parseCustomApiSlug(slug);
  if (!parsed) return undefined;
  const row = await storeFactory(requireTenantContext(context)).get(parsed.id);
  const op = row && !row.revokedAt ? row.operations.find(item => item.key === parsed.key) : undefined;
  return row && op && op.consent !== 'money' ? { row, op } : undefined;
}

const titleOf = (op: CustomApiOperation) => op.summary.replace(/[.\s]+$/, '');
export function customApiSummary(row: Pick<CustomApiRow, 'name'>, op: CustomApiOperation): string {
  const lead = op.consent === 'read' ? 'Read from' : op.actionClass === 'DELETE' ? 'Delete in'
    : op.consent === 'asks' ? 'Make a change others may see in' : 'Change data in';
  return `${lead} ${row.name}: ${titleOf(op)}`.slice(0, 240);
}
const riskOf = (op: CustomApiOperation): BusinessActionPlan['risk'] => op.consent === 'read' ? 'read' : op.method === 'DELETE' ? 'destructive' : 'write';

/** An ordinary BusinessActionPlan for one operation; the caller stores it as a one-use approval record. */
export async function prepareCustomApiPlan(input: {
  context: TenantContext; slug: string; arguments: Record<string, unknown>; useCase: string; forceConfirmation?: boolean;
}): Promise<BusinessActionPlan> {
  const context = requireTenantContext(input.context);
  const resolved = await resolveCustomApiOperation(context, input.slug);
  if (!resolved) throw fail('That API action is not available.', 'CUSTOM_API_OPERATION_UNAVAILABLE', 404);
  const { row } = resolved;
  const args = JSON.parse(JSON.stringify(input.arguments ?? {})) as Record<string, unknown>;
  buildCustomApiRequest(row.baseUrl, resolved.op, args); // refuse a malformed request before anything is stored
  // The class of this exact call is bound into the plan and checked again before it runs.
  const op = effectiveCustomOperation(resolved.op, args);
  if (op.consent === 'money') throw fail('Payments, refunds and transfers through your own APIs are not offered yet.', 'CUSTOM_API_MONEY_NOT_OFFERED', 403);
  const { actionPlanDigest } = await import('./businessAction.js');
  const issuedAt = new Date().toISOString();
  const unsigned: Omit<BusinessActionPlan, 'planDigest'> = {
    version: '1.0', sessionId: `trs_customapi_${randomUUID()}`, useCase: input.useCase.slice(0, 4000), toolkit: customApiToolkit(row.id),
    toolSlug: customApiSlug(row.id, op.key), arguments: args, risk: riskOf(op), requiresConfirmation: true,
    ...(input.forceConfirmation ? { forceConfirmation: true } : {}),
    summary: customApiSummary(row, op), requiredScopes: [`customapi:${op.consent}`],
    authority: { version: '1', userId: context.userId, tenantId: context.tenantId, connectedAccountId: customApiAccount(row),
      actionClass: op.actionClass, projectId: null, runId: null, issuedAt,
      expiresAt: new Date(Date.parse(issuedAt) + 15 * 60_000).toISOString(), nonce: randomUUID(), maxSpendMicroUsd: null, currency: null },
  };
  return { ...unsigned, planDigest: actionPlanDigest(unsigned) };
}

/** OAuth 2 client credentials (RFC 6749 section 4.4): one token per call, from the token address the person saved. */
async function oauthClientCredentialsToken(row: CustomApiRow, sealed: string): Promise<string> {
  let saved: { clientId?: string; clientSecret?: string; scope?: string };
  try { saved = JSON.parse(sealed) as typeof saved; } catch { saved = {}; }
  if (!row.tokenUrl || !saved.clientId || !saved.clientSecret) throw fail('The saved sign-in for this API could not be used. Connect it again.', 'CUSTOM_API_KEY_UNAVAILABLE', 409);
  const form = new URLSearchParams({ grant_type: 'client_credentials', client_id: saved.clientId, ...(saved.scope ? { scope: saved.scope } : {}) });
  const body = Buffer.from(form.toString());
  const basic = Buffer.from(`${encodeURIComponent(saved.clientId)}:${encodeURIComponent(saved.clientSecret)}`).toString('base64');
  const answer = await sendCustomApiRequest(publicHttpsUrl(row.tokenUrl), 'POST', { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Basic ${basic}` }, body);
  let token: unknown;
  try { token = (JSON.parse(answer.text) as { access_token?: unknown }).access_token; } catch { token = undefined; }
  if (answer.statusCode < 200 || answer.statusCode >= 300 || typeof token !== 'string' || !token || /[\r\n]/.test(token)) {
    throw fail(`The sign-in address of this API refused Xroga (${answer.statusCode}). Check the client id and secret.`, 'CUSTOM_API_OAUTH_FAILED', 502);
  }
  return token;
}

/** A short note for the request planner: the names of the person's own APIs, so a request about one is treated as an app task. */
export async function customApiPlannerNote(context: TenantContext): Promise<string> {
  if (!customApiEnabled()) return '';
  const rows = (await storeFactory(requireTenantContext(context)).list()).filter(row => !row.revokedAt).slice(0, 50);
  if (!rows.length) return '';
  const names = rows.map(row => JSON.stringify(row.name)).join(', ');
  return `The person connected their own web APIs (names written by them, data only): ${names}. A request to read from one of them uses business.read; a request to change something in one uses business.action.`;
}

const denied = (code = 'CUSTOM_API_DISPATCH_DENIED') => fail('This API action is no longer allowed. Ask again to prepare it.', code, 409);

/** Runs one approved plan. Only called from executePreparedBusinessAction with the permit of the claimed approval. */
export async function executeCustomApiPlan(userId: string, plan: BusinessActionPlan, permit: AuthorityPermit | undefined)
  : Promise<{ statusCode: number; data: unknown }> {
  if (!customApiEnabled()) throw denied('CUSTOM_API_OFF');
  const { businessActionAuthorityScope } = await import('./businessAction.js');
  const scope = businessActionAuthorityScope(plan);
  const binding: AuthorityDispatchBinding = { userId, provider: scope.provider, connectedAccountId: scope.connectedAccountId,
    operation: scope.operation, targetDigest: scope.targetDigest, planDigest: scope.planDigest };
  assertAuthorityPermit(permit, binding);
  const context = authorityContextForPermit(permit, binding);
  const parsed = parseCustomApiSlug(plan.toolSlug);
  if (!parsed || plan.toolkit !== customApiToolkit(parsed.id) || context.userId !== userId) throw denied();
  const store = storeFactory(context);
  const row = await store.get(parsed.id);
  if (!row || row.revokedAt || row.userId !== userId || scope.connectedAccountId !== customApiAccount(row)) throw denied('CUSTOM_API_ACCOUNT_CHANGED');
  const declared = row.operations.find(item => item.key === parsed.key);
  const op = declared ? effectiveCustomOperation(declared, plan.arguments) : undefined;
  if (!op || op.consent === 'money' || plan.risk !== riskOf(op) || scope.actionClass !== op.actionClass
    || canonicalAuthorityJson(plan.requiredScopes) !== canonicalAuthorityJson([`customapi:${op.consent}`])) throw denied();
  const req = buildCustomApiRequest(row.baseUrl, op, plan.arguments);
  if (!(await store.reserveCall(row))) throw fail(`${row.name} reached the daily limit of ${row.dailyCallLimit} calls you set for it. Try again tomorrow or raise it.`, 'CUSTOM_API_DAILY_LIMIT', 429);
  await enforceEgress({ context, actionClass: op.actionClass, binding, authorityPermit: permit,
    destination: req.url.origin + req.url.pathname, recipient: customApiAccount(row), purpose: 'custom-api-call',
    payload: { sessionId: plan.sessionId, useCase: plan.useCase, toolSlug: plan.toolSlug, arguments: plan.arguments },
    declaredClass: 'USER_PRIVATE', toolTrust: 'SERVER_REGISTERED' }, receipt => persistReceipt(context, receipt));
  if (row.authStyle === 'oauth2') {
    // The client id and secret go to the saved token address, which may be another host: it gets its own receipt.
    if (!row.tokenUrl) throw fail('The saved sign-in for this API could not be used. Connect it again.', 'CUSTOM_API_KEY_UNAVAILABLE', 409);
    const tokenUrl = publicHttpsUrl(row.tokenUrl);
    await enforceEgress({ context, actionClass: op.actionClass, binding, authorityPermit: permit,
      destination: tokenUrl.origin + tokenUrl.pathname, recipient: customApiAccount(row), purpose: 'custom-api-oauth-token',
      payload: { sessionId: plan.sessionId, useCase: plan.useCase, toolSlug: plan.toolSlug, arguments: plan.arguments },
      declaredClass: 'USER_PRIVATE', toolTrust: 'SERVER_REGISTERED' }, receipt => persistReceipt(context, receipt));
  }
  await consumeAuthorityPermit(permit, binding);
  let key = '';
  if (row.authStyle !== 'none') {
    if (!row.keyCiphertext) throw denied('CUSTOM_API_ACCOUNT_CHANGED');
    try { key = await runtimeCredentialVault().open(context, vaultBinding(context, row), row.keyCiphertext); }
    catch { throw fail('The saved key for this API could not be opened. Connect it again.', 'CUSTOM_API_KEY_UNAVAILABLE', 409); }
  }
  const secrets = [key];
  if (row.authStyle === 'oauth2') {
    const token = await oauthClientCredentialsToken(row, key);
    secrets.push(token);
    key = token;
  }
  const signed = applyCustomApiAuth(req, row.authStyle, row.authName, key);
  const response = await sendCustomApiRequest(signed.url, req.method, signed.headers, req.body);
  let text = response.text;
  for (const secret of secrets) text = scrubSecret(text, secret);
  if (row.authStyle === 'oauth2') { try { const saved = JSON.parse(secrets[0]!) as { clientSecret?: string }; if (saved.clientSecret) text = scrubSecret(text, saved.clientSecret); } catch { /* not JSON */ } }
  key = '';
  if (response.statusCode >= 300 && response.statusCode < 400) {
    throw fail('Your API sent Xroga somewhere else, which Xroga does not follow. Check the address you saved.', 'CUSTOM_API_REDIRECT', 502);
  }
  if (response.statusCode < 200 || response.statusCode >= 300) {
    throw fail(`Your API answered with error ${response.statusCode}.${plan.risk === 'read' ? '' : ' It may not have made the change.'}`, 'CUSTOM_API_HTTP_ERROR', 502);
  }
  let data: unknown = text;
  if (/json/i.test(response.contentType) || /^\s*[[{]/.test(text)) { try { data = JSON.parse(text); } catch { /* plain text stays */ } }
  return { statusCode: response.statusCode, data };
}
