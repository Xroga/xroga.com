// Custom APIs a person connects with their own key (RFC-005, flag XROGA_CUSTOM_API).
//
// A custom API is one more kind of connected app on the existing business read/action path: its operations join the candidates
// the selector model chooses from, a chosen operation becomes an ordinary BusinessActionPlan with a one-use approval record, and
// dispatch happens only inside that claimed approval. Nothing here plans, loops or schedules on its own.
//
// The key is sealed by the CredentialVault at registration and opened only in executeCustomApiPlan, after the exact permit was
// checked, the egress receipt written and the permit consumed. It never enters a plan, a card, a model prompt, a log or an error.
import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib';
import { rankIndex, wordsIn } from '../../ai/textRank.js';
import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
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
import { ComposioClientError, heldPlanFiles, type XrogaConnectTool } from './composioClient.js';
import { redactOperationsValue } from '../../operations/operationsEngine.js';
import { receiveFiles, refsIn, type AppFile, type FileRef, type ReceivedFile } from './appFiles.js';
import { pauseFor, waitBeforeAskingAgain } from './askAgain.js';
import { withoutHiddenText } from '../../ai/hiddenText.js';
import { ASKS, MONEY } from './standingConsent.js';
import type { BusinessActionPlan } from './businessAction.js';
import { LARGEST_SPEC } from '../../ai/apiSpecs.js';
import { parseExactJson, withExactNumbers } from './exactJson.js';
import { fitDescription, fromDirectory, placesOf, type FoundDescription } from './customApiDescription.js';
import { answerData, askForToken, describedService, endSignIn, publishedService, registerApp, signInPage, type SignInService } from './customApiBrowserSignIn.js';
import { OAUTH1_METHODS, SIGNATURE_FORMS, SIGNATURE_KINDS, SignInProblem, describedSignIn, filled, keyFile, passwordTries, signAws, signByRecipe, signInLines, signOauth1, signedJwt, tokenAnswer, type RecipeInput, type SignInLine, type SignInTry } from './customApiSignIn.js';
import { MAILBOX_OPERATIONS, MailboxProblem, findMailServers, runMailbox, tryMailbox, type Mailbox } from './customMailbox.js';
import { dataToXml, looksLikeXml, xmlToData } from './customApiXml.js';
import { DESCRIBE_YOURSELF, GIVE_BACK, UNDESCRIBED, graphqlBody, graphqlOperations, looksLikeGraphql, openGraphqlAnswer, type GraphqlCall, type GraphqlOperation } from './customApiGraphql.js';

export const CUSTOM_API_TOOLKIT_PREFIX = 'customapi_';
const MAX_OPERATIONS = 5000; // GitHub describes 1,307. What is left out here is an action nobody can find.
const MAX_SPEC_BYTES = 10 * 1024 * 1024;
const MAX_BODY_BYTES = 1024 * 1024;
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;
/** What a request or an answer may hold when it carries files: the size the file route of the chat takes. */
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const CALL_TIMEOUT_MS = 60_000;
const MAX_REDIRECTS = 5;
/** Repeated $refs expand every time they are used, so a small description can grow very large. These cap the work and the
 * stored size: per operation, and for the whole description. */
const MAX_SCHEMA_NODES_PER_OPERATION = 20_000;
const MAX_SCHEMA_BYTES_PER_OPERATION = 256 * 1024;
const MAX_SCHEMA_NODES_TOTAL = 500_000;
const MAX_STORED_OPERATIONS_BYTES = 12 * 1024 * 1024;
export const MAX_CUSTOM_API_CANDIDATES = 12;

/** 'password' and 'jwt' fetch a token (jwt may also be the token itself); 'aws', 'oauth1' and 'signature' sign each request; 'browser' signs in at the service; 'mailbox' is not a web API but a mailbox (IMAP and SMTP). */
export const CUSTOM_API_AUTH_STYLES = ['bearer', 'header', 'query', 'basic', 'oauth2', 'none', 'password', 'jwt', 'aws', 'oauth1', 'signature', 'browser', 'mailbox'] as const;
export type CustomApiAuthStyle = typeof CUSTOM_API_AUTH_STYLES[number];
export type CustomApiMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
/** How an operation is treated in chat: see RFC-005. "money" operations are never offered in this stage. */
/** 'unsure' asks every time, even for a person who chose to be asked only about money; 'money' is not offered at all. */
export type CustomApiConsent = 'read' | 'everyday' | 'asks' | 'unsure' | 'money';
export interface CustomApiParameter { name: string; in: 'path' | 'query' | 'header' | 'cookie'; required: boolean;
  /** The name the API knows, where it is not one a tool may use, like $filter or page[size]. */
  wire?: string;
  /** A value that may hold several parts of the path. */
  wide?: true; description?: string; schema?: unknown;
  /** How a list or an object is written in the address, where the description says so. Without it a list repeats the name. */
  style?: 'comma' | 'space' | 'pipe' | 'deep' | 'json' }
export type CustomApiMediaType = 'application/json' | 'application/x-www-form-urlencoded' | 'multipart/form-data' | 'text/plain' | 'application/xml' | 'application/octet-stream';
export interface CustomApiOperation {
  /** Upper-case words, unique within the API; the end of the tool slug. */
  key: string;
  method: CustomApiMethod;
  /** The path under the base URL, with {name} placeholders. "*" means the caller gives the path (no spec). */
  path: string;
  /** Plain words for the model and the card, from the spec, cleaned. */
  summary: string;
  parameters: CustomApiParameter[];
  body?: { required: boolean; schema?: unknown; mediaType?: CustomApiMediaType; /** The outermost element of a body in XML. */ xmlRoot?: string; /** The exact name of its kind of JSON, like application/vnd.api+json, or of the one kind of file it takes. */ sentAs?: string; /** How a form writes its lists and objects, by field, where the description says so. */ forms?: Record<string, NonNullable<CustomApiParameter['style']>> };
  /** One field of a GraphQL API. The path is empty then: every call goes to the address itself, and body.schema holds the arguments. */
  graphql?: GraphqlCall;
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
  /** Browser sign-in: the person still has to sign in there. The revision rises with each change of the kept tokens. */
  needsSignIn?: boolean; signInRevision?: number;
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

/** Text of a description is cut here before any pattern reads it: nobody writes more, and patterns cost time. */
const MAX_TEXT_READ = 4_000;
const plain = (value: unknown, max: number): string => typeof value === 'string'
  ? value.slice(0, MAX_TEXT_READ).replace(/[\u0000-\u001f\u007f<>`{}$\\]/g, ' ').replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** "listOrders", "/v1/orders/{id}" and "Cancel an order" become upper-case words. */
export function wordsOf(...values: Array<string | undefined>): string[] {
  return values.filter(Boolean).join(' ')
    .replace(/\{[^{}]*\}/g, ' ')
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
const HARMLESS_THING = /^(?:NOTE|TASK|TODO|CONTACT|TAG|LABEL|LIST|PAGE|DOC|DOCUMENT|FOLDER|PROJECT|ISSUE|REMINDER|BOOKMARK|ROW|SHEET|BOARD|COLUMN|FIELD|LEAD|CUSTOMER|CLIENT|COMPANY|CATEGORY|MILESTONE|SECTION|CHECKLIST|DRAFT|TEMPLATE|WIKI|SUBTASK|STATUS|TITLE|NAME|DESCRIPTION|COLOR|COLOUR|NOTEBOOK|ENTRY)$/;
/** Actions that only create or edit, and the small words of names and summaries ("Create a new note for the user"). */
const HARMLESS_ACTION = /^(?:CREATE|ADD|NEW|INSERT|UPDATE|EDIT|MODIFY|CHANGE|RENAME|SAVE|UPSERT|MARK|COMPLETE|REOPEN|SET|PATCH|PUT|POST|WRITE|APPEND|ATTACH|DETACH|MOVE|REORDER|SORT|PIN|UNPIN|STAR|UNSTAR|ASSIGN|UNASSIGN)$/;
const FILLER = /^(?:THE|AN|AND|OR|OF|TO|FOR|IN|ON|AT|BY|WITH|FROM|INTO|AS|IT|ITS|THIS|THAT|MY|YOUR|ONE|ID|IDS|API|USER|ME|EXISTING|GIVEN|SPECIFIED|SINGLE|MULTIPLE|BULK|DETAIL|DETAILS|INFO|ITEM|ITEMS)$/;
const HARMLESS_WORD = { test: (word: string) => HARMLESS_THING.test(word) || HARMLESS_ACTION.test(word) || FILLER.test(word) };
const isHarmless = (word: string) => HARMLESS_WORD.test(word) || HARMLESS_WORD.test(singular(word));
/** A letter outside A-Z (भुगतान, оплата, 付款). Words are read in English only, so such text cannot be shown harmless. */
const FOREIGN_LETTER = /[^\P{L}A-Za-z]/u;
/** Path parameters named like an identifier, whose values are ids and slugs, not actions. */
const ID_PARAM = /(?:^|[_-])(?:id|ids|uuid|guid|slug|key|ref|number|no)$|[a-z](?:Id|Ids|Uuid|Slug|Key|Ref|Number)$/;
/** Spending verbs in a GET's own name, path or summary. Only the operation's own words count, never argument values, so a
 * search for "buy shoes" is still a read. PLACE counts only with what is placed (a bet, bid, order or trade). */
const GET_SPEND = /^(?:BUY|SELL|PURCHASE|CHECKOUT|SWAP|STAKE|UPGRADE)$/;
const PLACED = /^(?:BET|BID|ORDER|TRADE)$/;
export function getSpends(words: string[]): boolean {
  const all = joinTopUp(words);
  return all.some(word => GET_SPEND.test(word) || GET_SPEND.test(singular(word)))
    || (all.includes('PLACE') && all.some(word => PLACED.test(word) || PLACED.test(singular(word))));
}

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
  const unknownWord = words.some(word => !isAsk(word) && !isHarmless(word));
  const asks = words.filter(isAsk).map(singular);
  if (unknownWord) return { consent: 'unsure', actionClass: method === 'DELETE' ? 'DELETE' : classOfAsks(asks) };
  if (method === 'DELETE') return { consent: 'asks', actionClass: 'DELETE' };
  if (!asks.length) {
    return words.some(word => HARMLESS_THING.test(word) || HARMLESS_THING.test(singular(word)))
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
/** Fields that say what a call does when its address does not: ?action=refund, { "method": "sendMessage" }. */
const SAYS_ACTION = /^(?:action|method|cmd|command|op|operation|operationName|event|type)$/i;
const actionWords = (value: unknown): string[] => isRecord(value)
  ? Object.entries(value).filter(([name, item]) => SAYS_ACTION.test(name) && typeof item === 'string').map(([, item]) => String(item).slice(0, 200)) : [];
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

/** Asking a GraphQL API is a read, although it is sent as a POST. */
const methodOf = (op: CustomApiOperation): CustomApiMethod => op.graphql?.kind === 'query' ? 'GET' : op.method;
/** The class of one call, from the words of the call itself, when the plan is prepared and again before it runs.
 * - Without a description (path '*') the four generic operations say nothing about a call. A money word in the path, or
 *   a money verb anywhere in the call (keys and values at any depth), is refused. Any other write is 'unsure' and asks
 *   every time, since an unknown change is never an everyday edit. A GET reads unless it deletes, sends or pays.
 * - With a description, the call's values (path, query and header values, body values at any depth) can only raise the
 *   declared class, never lower it. GraphQL, RPC and command operations carry their action in the body, so all of their
 *   text counts, keys included, and they always ask.
 * A word that contains a money word (CREATECHARGE, REFUNDED) asks every time; so does a call too large to read whole. */
export function effectiveCustomOperation(op: CustomApiOperation, args: Record<string, unknown>): CustomApiOperation {
  const given = isRecord(args) ? args : {};
  const first = classedCall(op, given);
  if (op.path === '*' || op.graphql) return first;
  // fitted() moves other spellings and levels of an argument into place before the call is sent (Action -> action, a body
  // field written beside the id). What is sent is classed too; the stricter of the two holds.
  let moved: Json;
  try { moved = fitted(op, given); } catch { return first; }
  const second = classedCall(op, moved);
  return RANK[second.consent] > RANK[first.consent] ? second : first;
}
function classedCall(op: CustomApiOperation, input: Record<string, unknown>): CustomApiOperation {
  if (op.path === '*') {
    const pathWords = callTextWords(typeof input.path === 'string' ? input.path : '');
    const { words, overflow } = scanCall({ query: input.query, body: input.requestBody }, true);
    const all = joinTopUp([...pathWords, ...words]);
    const named = wordsOf(...actionWords(input.query), ...actionWords(input.requestBody)); // ?action=order, { "type": "invoice" }
    const money = op.method === 'GET' ? all.some(word => GET_MONEY_ACTS.test(word)) : pathWords.some(isMoney) || named.some(isMoney) || all.some(word => MONEY_VERBS.test(word));
    if (money) return { ...op, consent: 'money', actionClass: op.method === 'GET' ? 'TRANSFER_OR_FINANCIAL' : 'PURCHASE_OR_SPEND' };
    if (op.method === 'GET') {
      if (overflow || all.some(moneyInside)) return { ...op, consent: 'unsure', actionClass: 'ADMINISTRATIVE_HIGH_RISK' };
      return { ...op, ...classifyCustomOperation('GET', all) };
    }
    return { ...op, consent: 'unsure', actionClass: askingClass(op.method, all) };
  }
  const method = methodOf(op);
  // A GraphQL call holds its arguments side by side. What it gives back is only read, unless the call itself was left open.
  const open = op.graphql && (!op.graphql.field || op.graphql.open) && op.graphql.kind === 'mutation';
  const { [GIVE_BACK]: _givesBack, ...asked } = input;
  const rpc = open || (!op.graphql && rpcStyle(op, input));
  const values = scanCall(rpc ? input : op.graphql ? asked : { params: op.parameters.map(param => input[param.name]), body: input.requestBody }, rpc);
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
  const ownMoney = method === 'GET' ? ownWords.some(word => GET_MONEY_ACTS.test(word)) : ownWords.some(word => isMoney(word) || MONEY_VERBS.test(word));
  let found: CallClass | undefined;
  if (ownMoney) {
    found = { consent: 'money', actionClass: method === 'GET' ? 'TRANSFER_OR_FINANCIAL' : 'PURCHASE_OR_SPEND' };
  } else if (paramWords.some(word => MONEY_VERBS.test(word)) && (method !== 'GET' || rpc || paramWords.some(word => GET_MONEY_ACTS.test(word)))) {
    found = { consent: 'money', actionClass: 'PURCHASE_OR_SPEND' };
  } else if (overflow || words.some(word => moneyInside(word) || (method !== 'GET' && MONEY_VERBS.test(word))) || ownWords.some(moneyInside)
    // A path, query or header field named amount, currency, price or total on a write asks every time.
    || (method !== 'GET' && usedParamNames.some(word => MONEY_FIELDS.test(word)))
    // A body field named for money (refund, refund_amount, charge_now) asks every time; nouns such as order or email do not.
    || keyWords.some(word => MONEY_VERBS.test(word) || moneyInside(word) || (method !== 'GET' && MONEY_FIELDS.test(word)))) {
    found = { consent: 'unsure', actionClass: askingClass(method, words) };
  } else if (rpc) {
    // A command or GraphQL call carries its action in its arguments: only a call whose every word is known harmless is an
    // ordinary ask; any other (trade, bet, upgrade, an unknown mutation) asks every time.
    found = { consent: words.every(isHarmless) ? 'asks' : 'unsure', actionClass: askingClass(method, words) };
  } else if (method === 'GET') {
    const get = classifyCustomOperation('GET', words);
    if (get.consent !== 'read') found = get;
  } else if (words.some(word => isAsk(word) && !isMoney(word))) {
    found = { consent: 'asks', actionClass: askingClass(method, words) };
  }
  // The operation's own name, path and summary classed again under today's rules, so an API saved before a stricter rule
  // (such as the harmless-word list) asks as a new one would. Only ever raises.
  // The mailbox's own actions are written by Xroga, not read from a description: their declared class holds (moving or
  // marking emails stays an everyday edit).
  if (method !== 'GET' && !ownMailbox(op)) {
    const own = classifyCustomOperation(method, wordsOf(op.key, op.path, op.summary));
    if (RANK[own.consent] > RANK[found?.consent ?? op.consent]) found = own;
    // Text in another script cannot be read as harmless. A path value that is a plain word (no digits) names a thing or an
    // action: unless it is a known harmless word, or the parameter is an id or slug, it asks every time.
    const pathValues = op.parameters.filter(param => param.in === 'path' && typeof input[param.name] === 'string' && !ID_PARAM.test(param.name))
      .map(param => String(input[param.name]));
    const unknownPathWord = pathValues.some(value => FOREIGN_LETTER.test(value)
      || (/\p{L}/u.test(value) && !/\d/.test(value) && callTextWords(value).some(word => !isHarmless(word))));
    if ((FOREIGN_LETTER.test(`${op.path} ${op.summary}`) || unknownPathWord) && RANK.unsure > RANK[found?.consent ?? op.consent]) {
      found = { consent: 'unsure', actionClass: askingClass(method, words) };
    }
  } else if (getSpends(wordsOf(op.key, op.path, op.summary)) && RANK.unsure > RANK[found?.consent ?? op.consent]) {
    // A GET named for spending (buyStock, /bets/place) is not a read, whatever its method says. Saved APIs too.
    found = { consent: 'unsure', actionClass: 'ADMINISTRATIVE_HIGH_RISK' };
  }
  if (ownMailbox(op) && typeof input.to_folder === 'string' && /trash|deleted|junk|spam|\bbin\b/i.test(input.to_folder) && RANK.asks > RANK[found?.consent ?? op.consent]) {
    found = { consent: 'asks', actionClass: 'DELETE' };
  }
  return found && RANK[found.consent] > RANK[op.consent] ? { ...op, ...found } : op;
}
/** The mailbox's own actions are written by Xroga, not read from a description. */
const ownMailbox = (op: CustomApiOperation): boolean => MAILBOX_OPERATIONS.some(known => known.path === op.path && known.method === op.method && known.summary === op.summary);

/** The operation as this exact call uses it: its class, and for an API without a description the address it goes to. */
export function operationForCall(op: CustomApiOperation, args: Record<string, unknown>): CustomApiOperation {
  const found = effectiveCustomOperation(op, args), path = op.path === '*' && typeof args.path === 'string' ? args.path : '';
  return path ? { ...found, summary: op.summary.replace('a path of this API', decoded(path).replace(/[^\p{L}\p{N}/._~-]+/gu, ' ').slice(0, 120)) } : found;
}

/** Work left for reading one description: nodes for the whole file, nodes and bytes for the current operation. */
interface SchemaBudget { totalNodes: number; nodes: number; bytes: number }
const newSchemaBudget = (): SchemaBudget => ({ totalNodes: MAX_SCHEMA_NODES_TOTAL, nodes: MAX_SCHEMA_NODES_PER_OPERATION, bytes: MAX_SCHEMA_BYTES_PER_OPERATION });
const tooComplex = () => fail('The API description is too complex to read: its definitions repeat into each other too much.', 'CUSTOM_API_SPEC_TOO_COMPLEX');
function spend(budget: SchemaBudget, bytes: number): void {
  budget.totalNodes -= 1; budget.nodes -= 1; budget.bytes -= bytes;
  if (budget.totalNodes < 0 || budget.nodes < 0 || budget.bytes < 0) throw tooComplex();
}

/**
 * One object in place of the parts it is described with (allOf), so that every field is known by its name. A part that says more than
 * fields, such as a choice, stays a part; a field that two parts describe differently has to satisfy both.
 */
function joined(schema: Json): Json {
  if (!Array.isArray(schema.allOf)) return schema;
  const { allOf, ...own } = schema, left: unknown[] = [];
  if (own.properties !== undefined && !isRecord(own.properties)) return schema;
  const properties = new Map(Object.entries(isRecord(own.properties) ? own.properties : {})), required = new Set(Array.isArray(own.required) ? own.required.map(String) : []);
  let whole = own;
  for (const part of allOf) {
    if (isRecord(part) && !Object.keys(part).length) continue; // A part that says nothing, like the thing this one is a kind of.
    const plainPart = isRecord(part) && (isRecord(part.properties) || Array.isArray(part.required)) && Object.keys(part).every(key => /^(?:type|properties|required|title|description|additionalProperties|nullable|deprecated|xml)$/.test(key))
      && (part.type === undefined || part.type === 'object') && (own.type === undefined || own.type === 'object') && !isRecord(part.additionalProperties);
    if (!plainPart) { left.push(part); continue; }
    const { properties: fields, required: needed, additionalProperties: _others, ...rest } = part;
    for (const [name, rule] of Object.entries(isRecord(fields) ? fields : {})) {
      const had = properties.get(name);
      properties.set(name, had === undefined || JSON.stringify(had) === JSON.stringify(rule) ? rule : joined({ allOf: [had, rule] }));
    }
    for (const name of Array.isArray(needed) ? needed : []) required.add(String(name));
    whole = { ...rest, ...whole };
  }
  if (left.length === allOf.length) return schema;
  return { ...whole, type: 'object', properties: Object.fromEntries(properties), ...(required.size ? { required: [...required] } : {}), ...(left.length ? { allOf: left } : {}) };
}
/** What a local reference (#/...) points to. Its names may be written encoded (The%20Id), and a number is a place in a list. */
function pointed(spec: Json, ref: string): unknown {
  let target: unknown = spec, path = ref.slice(2);
  try { path = decodeURIComponent(path); } catch { /* it is written plainly, with a percent sign of its own */ }
  for (const part of path.split('/')) target = isRecord(target) ? target[part.replace(/~1/g, '/').replace(/~0/g, '~')] : Array.isArray(target) && /^\d+$/.test(part) ? target[Number(part)] : undefined;
  return target;
}
/** Every value of a list of choices (all currencies, all countries) and every field of an object counts: one that is left out here is later refused as unknown. */
const MOST_NAMES = 1000;
/** Replaces local $refs (#/components/schemas/X, #/definitions/X) up to ten levels deep, and drops anything else that points away.
 * Every node and string counts against the budget, so repeated $refs cannot grow without bound. */
function resolveSchema(schema: unknown, spec: Json, budget: SchemaBudget, depth = 0, seen: Set<string> = new Set(), most = 60): unknown {
  spend(budget, 8);
  if (depth > 10) return {};
  if (Array.isArray(schema)) return schema.slice(0, schema.every(item => !item || typeof item !== 'object') ? MOST_NAMES : 40).map(item => resolveSchema(item, spec, budget, depth + 1, seen));
  if (!isRecord(schema)) { if (typeof schema === 'string') spend(budget, Math.min(schema.length, 300)); return typeof schema === 'string' ? schema.slice(0, 300) : schema; }
  const ref = schema.$ref;
  if (typeof ref === 'string') {
    if (!ref.startsWith('#/') || seen.has(ref)) return {};
    return resolveSchema(pointed(spec, ref), spec, budget, depth + 1, new Set([...seen, ref]));
  }
  const out: Json = {};
  for (const [key, value] of Object.entries(schema).slice(0, most)) {
    if (/^x-/.test(key) || key === 'example' || key === 'examples' || key === 'externalDocs') continue;
    spend(budget, key.length + (typeof value === 'string' ? Math.min(value.length, 300) : 0));
    out[key] = typeof value === 'string' ? value.slice(0, 300) : resolveSchema(value, spec, budget, depth + 1, seen, key === 'properties' ? MOST_NAMES : 60);
  }
  // The kinds of one thing are often named only here, and without them their own fields would stay unknown.
  const self = [...seen].at(-1), all = spec.swagger === '2.0' ? spec.definitions : isRecord(spec.components) ? spec.components.schemas : undefined;
  const kinds = !isRecord(schema.discriminator) ? undefined : isRecord(schema.discriminator.mapping) ? schema.discriminator.mapping
    // Without a list of them, its kinds are the ones that say they are built on it.
    : self && isRecord(all) ? Object.fromEntries(Object.entries(all).filter(([, one]) => isRecord(one) && Array.isArray(one.allOf) && one.allOf.some(part => isRecord(part) && part.$ref === self)).map(([name]) => [name, name])) : undefined;
  if (kinds && !schema.oneOf && !schema.anyOf) {
    const at = spec.swagger === '2.0' ? '#/definitions/' : '#/components/schemas/';
    const named = [...new Set(Object.values(kinds).map(String))].slice(0, 20).map(name => resolveSchema({ $ref: name.startsWith('#') ? name : at + name }, spec, budget, depth + 1, seen)).filter(one => isRecord(one) && Object.keys(one).length);
    if (named.length) out.anyOf = named;
  }
  return joined(out);
}
/** What may be sent: fields that only the API itself fills in are left out. */
function sendable(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(sendable);
  if (!isRecord(schema)) return schema;
  const out: Json = Object.fromEntries(Object.entries(schema).map(([key, value]) => [key, sendable(value)]));
  if (!isRecord(schema.properties)) return out;
  const own = Object.keys(schema.properties).filter(name => { const one = (schema.properties as Json)[name]; return isRecord(one) && one.readOnly === true; });
  if (!own.length) return out;
  out.properties = Object.fromEntries(Object.entries(out.properties as Json).filter(([name]) => !own.includes(name)));
  if (Array.isArray(schema.required)) out.required = schema.required.filter(name => !own.includes(String(name)));
  return out;
}
const JSON_TYPE = /^application\/(?:[\w.+-]*\+)?json\b/i;
/** The kind of JSON an API takes, and its exact name where plain JSON is not among them. */
function jsonKind(types: readonly string[]): { type: string; sentAs?: string } | undefined {
  const type = types.find(one => /^application\/json\b/i.test(one)) ?? types.find(one => JSON_TYPE.test(one)) ?? types.find(one => one === '*/*');
  return type ? { type, ...(JSON_TYPE.test(type) && !/^application\/json\b/i.test(type) && /^[\w.+/-]+$/.test(type) ? { sentAs: type } : {}) } : undefined;
}

/** How the description wants a list or an object written: OpenAPI 3 style and explode, Swagger 2 collectionFormat. */
function parameterStyle(param: Json): CustomApiParameter['style'] {
  if (isRecord(param.content)) return 'json';
  if (typeof param.type === 'string') { // Swagger 2, where a list is written with commas unless something else is said.
    if (param.type !== 'array') return undefined;
    return param.collectionFormat === 'multi' ? undefined : param.collectionFormat === 'ssv' ? 'space' : param.collectionFormat === 'pipes' ? 'pipe' : 'comma';
  }
  if (param.style === 'deepObject') return 'deep';
  if (param.explode === true) return undefined;
  if (param.style === 'spaceDelimited') return 'space';
  if (param.style === 'pipeDelimited') return 'pipe';
  return param.explode === false || param.in !== 'query' ? 'comma' : undefined;
}

/** The same for the fields of a form (the OpenAPI encoding object). An API like Stripe takes its objects only as metadata[plan]=pro. */
function formStyles(encoding: unknown): Record<string, NonNullable<CustomApiParameter['style']>> | undefined {
  const styles = Object.entries(isRecord(encoding) ? encoding : {}).flatMap(([name, rule]) => {
    if (!isRecord(rule)) return [];
    const style = typeof rule.contentType === 'string' && JSON_TYPE.test(rule.contentType) ? 'json' as const : parameterStyle({ in: 'query', style: rule.style, explode: rule.explode });
    return style ? [[name, style] as const] : [];
  });
  return styles.length ? Object.fromEntries(styles) : undefined;
}

/**
 * The start of every request. A person often gives only the host, while the description says that the API begins at /v1, and then
 * every request would miss. The path is taken from the description only for the same host; another host is never followed.
 */
export function baseWithSpecPath(base: URL, specText: string | undefined, read?: ReadSpec): string {
  const typed = base.href.replace(/\/+$/, '');
  if (base.pathname !== '/' || !specText?.trim()) return typed;
  const spec = read ? read.spec : readJson(specText ?? '');
  if (!isRecord(spec)) return typed;
  const named = spec.swagger === '2.0'
    ? [typeof spec.host === 'string' && spec.host !== base.host ? undefined : spec.basePath]
    : (Array.isArray(spec.servers) ? spec.servers : []).map(server => {
      if (!isRecord(server) || typeof server.url !== 'string') return undefined;
      const variables = isRecord(server.variables) ? server.variables : {};
      return server.url.replace(/\{([^}]+)\}/g, (whole, name: string) => { const one = variables[name]; return isRecord(one) && one.default !== undefined ? String(one.default) : whole; });
    });
  for (const one of named) {
    if (typeof one !== 'string' || /[{}?#\\]/.test(one)) continue;
    try {
      const url = new URL(one, base);
      if (url.origin === base.origin && url.pathname !== '/') return publicHttpsUrl(url.href).href.replace(/\/+$/, '');
    } catch { /* not an address */ }
  }
  return typed;
}

/** A description already read. */
export interface ReadSpec { spec: unknown }
const MAX_READ_MS = 20_000;
const FOUND_READ_MS = 5_000;
const LOAD_WORKER_MS = 60_000;
const MAX_WORKERS = 2;
const MAX_WAITING = 32;
const requireHere = createRequire(import.meta.url);
function readSpec(text: string): unknown {
  try { return JSON.parse(text); } catch { /* YAML */ }
  // js-yaml reads a large description in a tenth of the time. It does not count aliases, so a file that could hold one goes
  // through the yaml library, where a crafted file cannot expand without bound.
  if (!/(?:^|[\s[{,:-])&[^\s,[\]{}]/.test(text)) {
    const quick = requireHere('js-yaml') as { load(value: string, options: unknown): unknown; CORE_SCHEMA: unknown };
    try { return quick.load(text, { schema: quick.CORE_SCHEMA }); } catch { /* the other reader forgives more */ }
  }
  try { return (requireHere('yaml') as typeof import('yaml')).parse(text, { maxAliasCount: 100, prettyErrors: false }); } catch { return undefined; }
}

/** One description to read. `fit` checks that it is about this address first. */
export interface DescribeJob { text: string; most?: number; base?: string; tokenUrl?: string; fit?: { ownPlace: boolean } }
export interface Described {
  operations: CustomApiOperation[]; specDigest: string; servedBase?: string; fittedBase?: string;
  service?: SignInService; signIn?: ReturnType<typeof describedSignIn>;
}
/** Everything that is taken from a description. null: it is not about this address. */
export function describeSpec(job: DescribeJob): Described | null {
  let text = job.text, spec = readSpec(text), fittedBase: string | undefined;
  if (job.fit) {
    const found = fitDescription(spec, text, new URL(job.base!), job.fit.ownPlace);
    if (!found) return null;
    if (found.specText !== text) { text = found.specText; spec = readSpec(text); }
    fittedBase = found.baseUrl;
  }
  const parsed = parseCustomApiSpec(text, job.most ?? MAX_SPEC_BYTES, { spec });
  const base = job.base ? new URL(job.base) : undefined;
  return { ...parsed, ...(fittedBase ? { fittedBase } : {}), ...(base ? { servedBase: baseWithSpecPath(base, text, { spec }), service: describedService(spec, base) } : {}),
    ...(job.tokenUrl ? { signIn: describedSignIn(spec, new URL(job.tokenUrl), schema => resolveSchema(schema, isRecord(spec) ? spec : {}, newSchemaBudget())) } : {}) };
}

// The worker loads this very file, so there is one set of rules for what a description means. Loading it takes seconds, so a
// worker that answered in time waits for the next file for a while; one that was slow or failed is ended.
const DESCRIBE_WORKER = `const { parentPort, workerData: { module, sources } } = require('node:worker_threads');
  (sources ? import(sources).then(loader => loader.register()) : Promise.resolve()).then(() => import(module)).then(loaded => {
    parentPort.on('message', job => {
      try { parentPort.postMessage({ value: loaded.describeSpec(job) }); }
      catch (error) { parentPort.postMessage({ failed: { message: String(error && error.message), code: error && error.code, status: error && error.status } }); }
    });
    parentPort.postMessage({ ready: true });
  });`;
const KEEP_WORKER_MS = 60_000;
/** A worker that read more than this is not kept: its memory would stay with it. */
const KEEP_AFTER_BYTES = 1024 * 1024;
let running = 0;
const waiting: Array<() => void> = [];
const idle: Array<{ worker: Worker; timer: NodeJS.Timeout; drop: () => void }> = [];
function newWorker(): Worker {
  const worker = new Worker(DESCRIBE_WORKER, { eval: true, workerData: { module: import.meta.url, sources: import.meta.url.endsWith('.ts') ? pathToFileURL(requireHere.resolve('tsx/esm/api')).href : undefined }, resourceLimits: { maxOldGenerationSizeMb: 512, maxYoungGenerationSizeMb: 32 } });
  // Always listened to: an error nobody hears, from a waiting or ending worker, would end the server.
  worker.on('error', () => {});
  return worker;
}
function keep(worker: Worker): void {
  const kept = { worker, timer: setTimeout(() => { kept.drop(); void worker.terminate(); }, KEEP_WORKER_MS), drop: () => { clearTimeout(kept.timer); const at = idle.indexOf(kept); if (at >= 0) idle.splice(at, 1); } };
  kept.timer.unref(); worker.unref(); idle.push(kept);
  worker.once('exit', kept.drop);
}
function describeInWorker(job: DescribeJob, timeoutMs: number): Promise<Described | null> {
  return new Promise((resolve, reject) => {
    const warm = idle.pop();
    const worker = warm?.worker ?? newWorker();
    if (warm) { clearTimeout(warm.timer); worker.off('exit', warm.drop); worker.ref(); }
    let settled = false;
    const done = (fn: () => void, again = false) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      worker.off('message', answered); worker.off('error', broke); worker.off('exit', gone);
      if (again && idle.length < MAX_WORKERS && Buffer.byteLength(job.text) <= KEEP_AFTER_BYTES) keep(worker); else void worker.terminate();
      fn();
    };
    const slow = () => done(() => reject(fail('The API description took too long to read. Paste a smaller file, or only the actions you need.', 'CUSTOM_API_SPEC_TOO_COMPLEX')));
    let timer: NodeJS.Timeout;
    // The time allowed counts from when the worker is ready to read.
    const read = () => { clearTimeout(timer); timer = setTimeout(slow, timeoutMs); worker.postMessage(job); };
    function answered(message: { ready?: boolean; value?: Described | null; failed?: { message: string; code?: string; status?: number } }): void {
      if (message.ready) { read(); return; }
      done(() => message.failed ? reject(message.failed.code ? fail(message.failed.message, message.failed.code, message.failed.status) : new Error(message.failed.message)) : resolve(message.value ?? null), true);
    }
    // Running out of its memory limit is the usual error here: the file is too large to read, not 'not a description'.
    function broke(error: Error & { code?: string }): void {
      done(() => {
        if (error.code !== 'ERR_WORKER_OUT_OF_MEMORY') console.error('[custom-api] the description reader failed', error.code ?? error.name);
        reject(fail('The API description is too large to read. Paste a smaller file.', 'CUSTOM_API_SPEC_TOO_COMPLEX'));
      });
    }
    function gone(): void { done(() => reject(fail('The API description could not be read.', 'CUSTOM_API_SPEC_INVALID'))); }
    worker.on('message', answered); worker.once('error', broke); worker.once('exit', gone);
    if (warm) read(); else timer = setTimeout(slow, LOAD_WORKER_MS);
  });
}
/** How the server reads a description: always in a worker that is ended when it takes too long, because even a few kilobytes
 * can be made to take minutes. Two are read at a time. */
export async function describeSafely(job: DescribeJob, timeoutMs = MAX_READ_MS): Promise<Described | null> {
  const size = Buffer.byteLength(job.text);
  if (size > (job.most ?? MAX_SPEC_BYTES)) throw fail('The API description is too large (more than 10 MB).', 'CUSTOM_API_SPEC_TOO_LARGE');
  if (running >= MAX_WORKERS) {
    if (waiting.length >= MAX_WAITING) throw fail('Many API descriptions are being read just now. Try again in a minute.', 'CUSTOM_API_BUSY', 429);
    await new Promise<void>(resolve => waiting.push(resolve));
  } else running += 1;
  try { return await describeInWorker(job, timeoutMs); }
  finally {
    const next = waiting.shift();
    if (next) next(); else running -= 1;
  }
}
const readJson = (text: string): unknown => { try { return JSON.parse(text); } catch { return undefined; } };

const XML_TYPE = /^(?:application|text)\/(?:[\w.+-]*\+)?xml\b/i;
/** The name of the outermost element: what the schema says, or the name the schema has in the description. */
function xmlRootOf(raw: unknown, schema: unknown): string {
  if (isRecord(schema) && isRecord(schema.xml) && typeof schema.xml.name === 'string') return schema.xml.name;
  return /"\$ref":"#\/(?:components\/schemas|definitions)\/([A-Za-z_][\w.-]*)"/.exec(JSON.stringify(raw) ?? '')?.[1] ?? 'request';
}
const isFile = (schema: unknown): boolean => isRecord(schema) && (schema.type === 'file' || schema.format === 'binary' || typeof schema.contentMediaType === 'string');
/** The same fields, where one that takes a file is marked the way the file route of connected apps knows it. */
function withFileFields(schema: Json): Json {
  const asFile = (one: Json): Json => ({ type: 'string', file_uploadable: true, ...(typeof one.description === 'string' ? { description: one.description } : {}) });
  if (isFile(schema)) return asFile(schema);
  if (!isRecord(schema.properties)) return schema;
  return { ...schema, properties: Object.fromEntries(Object.entries(schema.properties).map(([name, one]) => [name,
    isRecord(one) && isFile(one) ? asFile(one) : isRecord(one) && isRecord(one.items) && isFile(one.items) ? { ...one, items: asFile(one.items) } : one])) };
}
const hasFileField = (schema: unknown): boolean => isRecord(schema) && isRecord(schema.properties) && Object.values(schema.properties).some(one => isFile(one) || (isRecord(one) && isFile(one.items)));

const METHODS: CustomApiMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const GENERIC: Array<Omit<CustomApiOperation, 'consent' | 'actionClass'>> = [
  { key: 'GET_REQUEST', method: 'GET', path: '*', summary: 'Read data from a path of this API', parameters: [] },
  { key: 'CREATE_REQUEST', method: 'POST', path: '*', summary: 'Create something at a path of this API', parameters: [], body: { required: false } },
  { key: 'UPDATE_REQUEST', method: 'PATCH', path: '*', summary: 'Change something at a path of this API', parameters: [], body: { required: false } },
  { key: 'DELETE_REQUEST', method: 'DELETE', path: '*', summary: 'Delete something at a path of this API', parameters: [] },
];

/** A name no other operation of this API has. */
function freeKey(wanted: string, method: string, used: Set<string>): string {
  let key = wanted.slice(0, 56).replace(/_+$/, '') || method;
  for (let n = 2; used.has(key); n += 1) key = `${key.slice(0, 54)}_${n}`;
  used.add(key);
  return key;
}

/** A GraphQL query is a read by the rules of GraphQL; a mutation is classed by its own words, like any other change. */
function fromGraphql(found: readonly GraphqlOperation[]): CustomApiOperation[] {
  const used = new Set<string>();
  let stored = 0;
  return found.slice(0, MAX_OPERATIONS).map(({ name, description, call, schema, required }) => withinStore({
    key: freeKey(wordsOf(name).join('_'), call.kind.toUpperCase(), used), method: 'POST' as const, path: '', parameters: [],
    summary: plain(description, 160) || wordsOf(name).join(' ').toLowerCase() || name, body: { required, schema, mediaType: 'application/json' as const }, graphql: call,
    // A change that is not described, or that can hold other changes, does not say what it does, so it asks.
    ...(call.kind === 'mutation' && (!call.field || call.open) && classifyCustomOperation('POST', wordsOf(name, plain(description, 160))).consent !== 'money' ? { consent: 'asks' as const, actionClass: 'ADMINISTRATIVE_HIGH_RISK' as const }
      : classifyCustomOperation(call.kind === 'query' ? 'GET' : 'POST', wordsOf(name, plain(description, 160)))),
  }));
  // Added up one operation at a time: writing all of them out at once can itself hold the worker or fail.
  function withinStore(operation: CustomApiOperation): CustomApiOperation {
    try { stored += Buffer.byteLength(JSON.stringify(operation)); } catch { throw tooComplex(); }
    if (stored > MAX_STORED_OPERATIONS_BYTES) throw tooComplex();
    return operation;
  }
}

/** The operations of an OpenAPI 3 or Swagger 2 spec (JSON), or four generic ones without a spec. At most 60 are kept. */
/** `read` is the description already read; without it only JSON is understood. The server calls describeSafely. */
export function parseCustomApiSpec(specText: string | undefined, most = MAX_SPEC_BYTES, read?: ReadSpec): { operations: CustomApiOperation[]; specDigest: string } {
  const text = specText?.trim() ?? '';
  const specDigest = createHash('sha256').update(text).digest('hex');
  if (!text) {
    // Stored with the class of a call with no words: reads read, and every write asks (effectiveCustomOperation).
    return { specDigest, operations: GENERIC.map(op => effectiveCustomOperation({ ...op, ...classifyCustomOperation(op.method, []) }, {})) };
  }
  if (Buffer.byteLength(text) > most) throw fail('The API description is too large (more than 10 MB).', 'CUSTOM_API_SPEC_TOO_LARGE');
  const spec = read ? read.spec : readJson(text);
  const graphql = graphqlOperations(spec);
  if (graphql?.length) return { specDigest, operations: fromGraphql(graphql) };
  if (!isRecord(spec) || (typeof spec.openapi !== 'string' && spec.swagger !== '2.0') || !isRecord(spec.paths)) {
    throw fail('The API description must be an OpenAPI or Swagger file (JSON or YAML), or what a GraphQL API says about itself (JSON).', 'CUSTOM_API_SPEC_INVALID');
  }
  const operations: CustomApiOperation[] = [];
  const used = new Set<string>();
  const budget = newSchemaBudget();
  let leftOut = 0;
  for (const [path, said] of Object.entries(spec.paths)) {
    // A path may be described elsewhere in the same file.
    const item = isRecord(said) && typeof said.$ref === 'string' && said.$ref.startsWith('#/') ? { ...(isRecord(pointed(spec, said.$ref)) ? pointed(spec, said.$ref) as Json : {}), ...said } : said;
    if (!isRecord(item) || !path.startsWith('/') || path.length > 300 || /[#\\]|\.\.|\?.*[?{]/.test(path)) continue;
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
      const formFields: Json[] = [];
      for (const raw of [...(Array.isArray(op.parameters) ? op.parameters : []), ...shared].slice(0, 60)) {
        const param = resolveSchema(raw, spec, budget) as Json;
        if (!isRecord(param) || typeof param.name !== 'string' || !/^[^\s\u0000-\u001f]{1,100}$/.test(param.name)) continue;
        if (param.in === 'body') { swaggerBody = param; continue; }
        if (param.in === 'formData') { formFields.push(param); continue; }
        if (param.in !== 'path' && param.in !== 'query' && param.in !== 'header' && param.in !== 'cookie') continue;
        if (param.in === 'header' && (FORBIDDEN_HEADERS.test(param.name) || /^(?:authorization|accept)$/i.test(param.name) || !/^[A-Za-z0-9_.-]+$/.test(param.name))) continue;
        // What the action itself says comes first and counts more than what its path says for all actions.
        if (parameters.some(existing => (existing.wire ?? existing.name) === param.name && existing.in === param.in)) continue;
        const plainName = param.name.replace(/[^A-Za-z0-9_.-]+/g, '_').replace(/^_+(?=[A-Za-z0-9])|(?<=[A-Za-z0-9])_+$/g, '') || 'value';
        const known = /^[A-Za-z0-9_.-]+$/.test(param.name) ? param.name : plainName, taken = (one: string) => one === 'requestBody' || parameters.some(existing => existing.name === one);
        const name = !taken(known) ? known : `${known}_${param.in}`;
        if (taken(name)) continue;
        parameters.push({ name, in: param.in, ...(name !== param.name ? { wire: param.name } : {}), ...(param.in === 'path' && (param.allowReserved === true || path.includes(`{+${param.name}}`)) ? { wide: true as const } : {}), required: param.in === 'path' || param.required === true,
          ...(plain(param.description, 200) ? { description: plain(param.description, 200) } : {}),
          ...(parameterStyle(param) ? { style: parameterStyle(param) } : {}),
          schema: resolveSchema(param.schema ?? (isRecord(param.content) ? (Object.values(param.content).find(isRecord) as Json | undefined)?.schema : undefined)
            ?? (param.type ? { type: param.type, ...(param.items ? { items: param.items } : {}), ...(param.enum ? { enum: param.enum } : {}) } : { type: 'string' }), spec, budget) });
      }
      if ([...path.matchAll(/\{([^}]+)\}/g)].some(match => !parameters.some(param => param.in === 'path' && (param.wire ?? param.name) === match[1]!.replace(/^\+/, '')))) continue;
      let body: CustomApiOperation['body'];
      const requestBody = resolveSchema(op.requestBody, spec, budget);
      if (method !== 'GET' && isRecord(requestBody) && isRecord(requestBody.content)) {
        const content = requestBody.content as Json;
        const json = jsonKind(Object.keys(content)), jsonType = json?.type;
        const mediaType: CustomApiMediaType | undefined = jsonType ? 'application/json'
          : content['application/x-www-form-urlencoded'] && !(isRecord(content['multipart/form-data']) && hasFileField(content['multipart/form-data'].schema)) ? 'application/x-www-form-urlencoded'
          : content['multipart/form-data'] ? 'multipart/form-data'
          : Object.keys(content).some(type => XML_TYPE.test(type)) ? 'application/xml'
          : Object.keys(content).some(type => type.startsWith('text/')) ? 'text/plain'
          : Object.keys(content).length ? 'application/octet-stream' : undefined; // Any other kind is the file itself.
        if (!mediaType) continue;
        const media = content[jsonType ?? (mediaType === 'application/xml' ? Object.keys(content).find(type => XML_TYPE.test(type))! : mediaType === 'text/plain' ? Object.keys(content).find(type => type.startsWith('text/'))! : mediaType)];
        const schema = isRecord(media) && isRecord(media.schema) ? sendable(media.schema) as Json : {};
        const kinds = Object.keys(content), kind = mediaType === 'application/octet-stream' && kinds.length === 1 && /^[\w.+-]+\/[\w.+-]+$/.test(kinds[0]!) ? kinds[0] : json?.sentAs;
        body = { required: requestBody.required === true || mediaType === 'application/octet-stream', schema: mediaType === 'application/octet-stream' ? { type: 'string', format: 'binary' } : schema, mediaType, ...(kind ? { sentAs: kind } : {}), ...(mediaType === 'application/x-www-form-urlencoded' && formStyles((media as Json).encoding) ? { forms: formStyles((media as Json).encoding) } : {}), ...(mediaType === 'application/xml' ? { xmlRoot: xmlRootOf(op.requestBody, schema) } : {}) };
      } else if (method !== 'GET' && formFields.length) {
        const takes = [op.consumes, spec.consumes].find(Array.isArray) ?? [];
        body = { required: formFields.some(field => field.required === true),
          schema: { type: 'object', required: formFields.filter(field => field.required === true).map(field => field.name),
            properties: Object.fromEntries(formFields.map(field => [field.name, { type: field.type ?? 'string', ...(field.items ? { items: field.items } : {}),
              ...(field.enum ? { enum: field.enum } : {}), ...(plain(field.description, 200) ? { description: plain(field.description, 200) } : {}) }])) },
          mediaType: formFields.some(isFile) || takes.includes('multipart/form-data') && !takes.includes('application/x-www-form-urlencoded') ? 'multipart/form-data' : 'application/x-www-form-urlencoded' };
      } else if (method !== 'GET' && swaggerBody) {
        const takes = ([op.consumes, spec.consumes].find(Array.isArray) ?? []).map(String), xml = takes.some(type => XML_TYPE.test(type)) && !takes.some(type => /json/i.test(type));
        body = isFile(swaggerBody.schema) ? { required: true, schema: { type: 'string', format: 'binary' }, mediaType: 'application/octet-stream', ...(takes.length === 1 && /^[\w.+-]+\/[\w.+-]+$/.test(takes[0]!) ? { sentAs: takes[0] } : {}) }
          : { required: swaggerBody.required === true, schema: sendable(swaggerBody.schema ?? {}), mediaType: xml ? 'application/xml' : 'application/json', ...(!xml && jsonKind(takes)?.sentAs ? { sentAs: jsonKind(takes)!.sentAs } : {}), ...(xml ? { xmlRoot: xmlRootOf(op.parameters, swaggerBody.schema) } : {}) };
      }
      const named = typeof op.operationId === 'string' ? op.operationId : '';
      const operationId = named.slice(0, MAX_TEXT_READ);
      const key = freeKey(wordsOf(operationId).join('_') || [method, ...wordsOf(path)].join('_'), method, used);
      const summary = plain(op.summary, 160) || plain(op.description, 160) || wordsOf(operationId || `${method} ${path}`).join(' ').toLowerCase();
      const sorted = classifyCustomOperation(method, wordsOf(operationId, path, plain(op.summary, 160)));
      // A write named or described in another script cannot be read as harmless: it asks every time.
      const foreign = method !== 'GET' && RANK[sorted.consent] < RANK.unsure
        && FOREIGN_LETTER.test(`${operationId} ${path} ${plain(op.summary, 160)} ${plain(op.description, 160)}`);
      // A GET whose own name, path or summary spends (buy, sell, swap, place a bet) asks every time; GET /orders stays a read.
      const spendingGet = method === 'GET' && sorted.consent === 'read' && getSpends(wordsOf(operationId, path, summary));
      // A name too long to be read whole cannot be shown harmless.
      operations.push({ key, method, path, summary, parameters, ...(body ? { body } : {}),
        ...(foreign || spendingGet || (named.length > MAX_TEXT_READ && RANK[sorted.consent] < RANK.unsure) ? { consent: 'unsure' as const, actionClass: 'ADMINISTRATIVE_HIGH_RISK' as const } : sorted) });
      } catch (error) {
        if (budget.totalNodes >= 0 && (error as { code?: string }).code === 'CUSTOM_API_SPEC_TOO_COMPLEX') { leftOut += 1; continue; }
        throw error;
      }
    }
  }
  if (!operations.length) throw leftOut ? tooComplex() : fail('No usable operations were found in the API description.', 'CUSTOM_API_SPEC_EMPTY');
  if (Buffer.byteLength(JSON.stringify(operations)) > MAX_STORED_OPERATIONS_BYTES) throw tooComplex();
  return { operations, specDigest };
}

/** The JSON schema the selector model fills for one operation. */
export function customOperationSchema(op: CustomApiOperation): Record<string, unknown> {
  if (op.path === '*') {
    return { type: 'object', additionalProperties: false, required: ['path'], properties: {
      path: { type: 'string', description: 'Path under the API base URL, starting with /' },
      query: { type: 'object', description: 'Query parameters (text, numbers or true/false)' },
      ...(op.body ? { requestBody: { type: 'object', description: 'JSON body, or the other fields of the form when a file goes with it' },
        file: { type: 'string', file_uploadable: true, description: 'Only to upload a file.' }, fileField: { type: 'string', description: 'The form field the file goes in. Left out, the file itself is the body.' } } : {}),
    } };
  }
  if (op.graphql) return isRecord(op.body?.schema) ? op.body.schema : { type: 'object' };
  const properties: Json = {};
  for (const param of op.parameters) properties[param.name] = { ...(isRecord(param.schema) ? param.schema : {}), ...(param.description ? { description: param.description } : {}) };
  if (op.body) properties.requestBody = isRecord(op.body.schema) ? (['multipart/form-data', 'application/octet-stream'].includes(op.body.mediaType ?? '') ? withFileFields(op.body.schema) : op.body.schema) : {};
  return { type: 'object', additionalProperties: false, properties,
    required: [...op.parameters.filter(param => param.required).map(param => param.name), ...(op.body?.required ? ['requestBody'] : [])] };
}

// ---------------------------------------------------------------------------------------------------------------------------
// Building and sending one request

export interface CustomApiRequest { url: URL; method: CustomApiMethod; body?: Buffer; contentType?: string; headers: Record<string, string> }
const scalar = (value: unknown): value is string | number | boolean =>
  typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value)) || typeof value === 'boolean';

const JOINED = { comma: ',', space: ' ', pipe: '|' } as const;
/** The parts of a value that is written with commas, as in a path or a header. */
function listed(value: unknown): string[] | undefined {
  const parts = scalar(value) ? [value] : Array.isArray(value) ? value : isRecord(value) ? Object.entries(value).filter(([, item]) => item !== undefined && item !== null).flat() : undefined;
  return parts?.length && parts.every(scalar) ? parts.map(String) : undefined;
}
const bare = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '');
/**
 * What was asked, with each detail where this action wants it. A detail under another spelling (customerId for customer_id), or one level
 * too high or too low, goes to its place when only one place fits. Anything else is refused by name, so that the next try can be right.
 */
function fitted(op: CustomApiOperation, args: Json): Json {
  const out: Json = {}, names = op.parameters.map(param => param.name), schema = isRecord(op.body?.schema) ? op.body.schema : {};
  const fields = isRecord(schema.properties) ? Object.keys(schema.properties) : [];
  const like = (all: readonly string[], key: string) => { const found = all.filter(one => bare(one) === bare(key)); return found.length === 1 ? found[0] : undefined; };
  const inside: Json = isRecord(args.requestBody) ? { ...args.requestBody } : {};
  let moved = false;
  for (const [key, value] of Object.entries(args)) {
    if (names.includes(key) || (key === 'requestBody' && op.body)) { out[key] = value; continue; }
    const param = op.parameters.find(one => one.wire === key)?.name ?? like(names, key);
    if (param && args[param] === undefined && out[param] === undefined) { out[param] = value; continue; }
    const field = fields.includes(key) ? key : like(fields, key);
    if (field && (args.requestBody === undefined || isRecord(args.requestBody)) && inside[field] === undefined) { inside[field] = value; moved = true; continue; }
    throw fail(`This action has no "${key.slice(0, 80)}". It takes: ${[...names, ...(op.body ? ['requestBody'] : [])].join(', ') || 'nothing'}.`, 'CUSTOM_API_ARGUMENTS_INVALID');
  }
  for (const param of op.parameters) {
    if (!param.required || out[param.name] !== undefined || fields.some(field => bare(field) === bare(param.name))) continue;
    const key = like(Object.keys(inside), param.name);
    if (key && inside[key] !== undefined) { out[param.name] = inside[key]; delete inside[key]; moved = true; }
  }
  if (moved && (Object.keys(inside).length || op.body?.required)) out.requestBody = inside; else if (moved) delete out.requestBody;
  return out;
}

/** The name and value pairs of one query parameter, written the way the API describes it. */
function queryPairs(name: string, value: unknown, style: CustomApiParameter['style']): Array<[string, string]> | undefined {
  if (style === 'json' && !scalar(value)) return [[name, JSON.stringify(value)]];
  if (scalar(value)) return [[name, String(value)]];
  if (Array.isArray(value)) {
    if (style === 'deep' && !value.every(scalar)) { // Objects in a list are numbered, so that their fields stay together: items[0][price].
      const pairs = value.map((item, index) => queryPairs(`${name}[${index}]`, item, 'deep'));
      return pairs.every(pair => pair !== undefined) ? pairs.flat() as Array<[string, string]> : undefined;
    }
    if (!value.every(scalar)) return undefined;
    return style === 'comma' || style === 'space' || style === 'pipe' ? [[name, value.join(JOINED[style])]] : value.map(item => [style === 'deep' ? `${name}[]` : name, String(item)]);
  }
  if (!isRecord(value)) return undefined;
  const entries = Object.entries(value).filter(([, item]) => item !== undefined && item !== null);
  if (style === 'comma') { const parts = listed(value); return parts && [[name, parts.join(',')]]; }
  if (style !== 'deep') return entries.every(([, item]) => scalar(item)) ? entries.map(([key, item]) => [key, String(item)]) : undefined;
  const pairs = entries.map(([key, item]) => queryPairs(`${name}[${key}]`, item, 'deep'));
  return pairs.every(pair => pair !== undefined) ? pairs.flat() as Array<[string, string]> : undefined;
}

/** The fields of a form, written as the API describes them; otherwise a list repeats its name and anything deeper is sent as JSON. */
const formPairs = (body: Json, forms: NonNullable<CustomApiOperation['body']>['forms'] = {}): Array<[string, string]> => Object.entries(body).flatMap(([name, value]): Array<[string, string]> =>
  value === undefined || value === null ? [] : (Object.hasOwn(forms, name) ? queryPairs(name, value, forms[name]) : undefined) ?? (Array.isArray(value) && value.every(scalar) ? value.map(item => [name, String(item)])
    : [[name, scalar(value) ? String(value) : JSON.stringify(value)]]));

/** The files of a request by their fingerprint. A request that is only checked has none, and stands for them with nothing. */
type Files = ReadonlyMap<string, AppFile>;
const fileRef = (value: unknown): FileRef | undefined => (isRecord(value) && value.xroga_file === true ? refsIn(value)[0] : undefined);
/** A form with files in it (RFC 7578). A list of files repeats its name, like any other list. */
function formWithFiles(fields: Json, files?: Files): { body: Buffer; contentType: string } {
  const quoted = (name: string) => name.replace(/"/g, '%22').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  const parts = Object.entries(fields).flatMap(([name, value]): Array<{ head: string; body: Buffer }> => {
    const given = (Array.isArray(value) && value.length ? value : [value]).map(fileRef);
    if (given.every(one => one !== undefined)) return given.map(one => ({ body: files?.get(one!.sha256)?.bytes ?? Buffer.alloc(0),
      head: `Content-Disposition: form-data; name="${quoted(name)}"; filename="${quoted(one!.name)}"\r\nContent-Type: ${/^[\w.+-]+\/[\w.+-]+$/.test(one!.mimetype) ? one!.mimetype : 'application/octet-stream'}` }));
    return formPairs({ [name]: value }).map(([key, text]) => ({ head: `Content-Disposition: form-data; name="${quoted(key)}"`, body: Buffer.from(text) }));
  });
  const boundary = `xroga${createHash('sha256').update(JSON.stringify(fields)).digest('hex').slice(0, 40)}`;
  return { contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat([...parts.flatMap(part => [Buffer.from(`--${boundary}\r\n${part.head}\r\n\r\n`), part.body, Buffer.from('\r\n')]), Buffer.from(`--${boundary}--\r\n`)]) };
}
/** One request from declared parameters only. The final URL must keep the base URL's origin and path. */
export function buildCustomApiRequest(baseUrl: string, op: CustomApiOperation, args: Record<string, unknown>, files?: Files): CustomApiRequest {
  if (!isRecord(args)) throw fail('The request arguments are not valid.', 'CUSTOM_API_ARGUMENTS_INVALID');
  const base = publicHttpsUrl(baseUrl);
  if (op.graphql) {
    const schema = isRecord(op.body?.schema) ? op.body.schema : {};
    const asked = graphqlBody(op.graphql, withExactNumbers(args, schema), Array.isArray(schema.required) ? schema.required.map(String) : []);
    // Where the name of a change does not say that it moves money, the words inside it do.
    if (!asked || (op.graphql.kind === 'mutation' && (!op.graphql.field || op.graphql.open) && wordsOf(String(args[GIVE_BACK])).some(isMoney))) throw fail('The request arguments are not valid.', 'CUSTOM_API_ARGUMENTS_INVALID');
    const body = Buffer.from(JSON.stringify(asked));
    if (body.length > MAX_BODY_BYTES) throw fail('The request is too large (more than 1 MB).', 'CUSTOM_API_BODY_TOO_LARGE');
    return { url: base, method: op.method, headers: {}, body, contentType: 'application/json' };
  }
  const basePath = base.pathname.replace(/\/+$/, '');
  if (op.path !== '*') args = fitted(op, args);
  else for (const key of Object.keys(args)) if (!['path', 'query', ...(op.body ? ['requestBody', 'file', 'fileField'] : [])].includes(key)) throw fail(`This action has no "${key.slice(0, 80)}". It takes: path, query${op.body ? ', requestBody, file, fileField' : ''}.`, 'CUSTOM_API_ARGUMENTS_INVALID');
  const missing = (name: string) => fail(`A required detail for this request is missing: ${name}.`, 'CUSTOM_API_ARGUMENTS_INVALID');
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
      for (const [name, value] of Object.entries(args.query)) {
        const pairs = /^[A-Za-z0-9_.\-[\]]{1,100}$/.test(name) ? queryPairs(name, value, 'deep') : undefined;
        if (!pairs) throw fail('The request arguments are not valid.', 'CUSTOM_API_ARGUMENTS_INVALID');
        query.push(...pairs);
      }
    }
  } else {
    const [route = '', fixed = ''] = op.path.split('?');
    query.push(...new URLSearchParams(fixed));
    path = route.replace(/\{\+?([^}]+)\}/g, (_match, name: string) => {
      const param = op.parameters.find(one => one.in === 'path' && (one.wire ?? one.name) === name), parts = listed(args[param?.name ?? name]);
      const pieces = parts?.flatMap(part => (param?.wide ? part.split('/') : [part]));
      if (!pieces || pieces.some(piece => piece === '' || piece === '.' || piece === '..')) throw missing(param?.name ?? name);
      return parts!.map(part => (param?.wide ? part.split('/').map(encodeURIComponent).join('/') : encodeURIComponent(part))).join(',');
    });
    for (const param of op.parameters) {
      const value = args[param.name];
      if (value === undefined || value === null) { if (param.required) throw missing(param.name); continue; }
      if (param.in === 'header') {
        const said = listed(value)?.join(',');
        if (said === undefined || /[\r\n]/.test(said)) throw fail('The request arguments are not valid.', 'CUSTOM_API_ARGUMENTS_INVALID');
        headers[param.wire ?? param.name] = said;
        continue;
      }
      if (param.in === 'cookie') {
        const said = listed(value)?.map(encodeURIComponent).join(',');
        if (said === undefined || !/^[\w.$-]+$/.test(param.wire ?? param.name)) throw fail('The request arguments are not valid.', 'CUSTOM_API_ARGUMENTS_INVALID');
        headers.Cookie = [headers.Cookie, `${param.wire ?? param.name}=${said}`].filter(Boolean).join('; ');
        continue;
      }
      if (param.in !== 'query') continue;
      const pairs = queryPairs(param.wire ?? param.name, value, param.style);
      if (!pairs) throw fail('The request arguments are not valid.', 'CUSTOM_API_ARGUMENTS_INVALID');
      query.push(...pairs);
    }
  }
  const url = new URL(base.origin + basePath + path);
  if (url.origin !== base.origin || (url.pathname !== basePath && !url.pathname.startsWith(`${basePath}/`))) {
    throw fail('The request would leave this API.', 'CUSTOM_API_ARGUMENTS_INVALID');
  }
  for (const [name, value] of query) url.searchParams.append(name, value);
  let body: Buffer | undefined;
  let contentType: string | undefined;
  const loose = op.path === '*' ? fileRef(args.file) : undefined;
  if (loose && typeof args.fileField === 'string' && args.fileField) {
    ({ body, contentType } = formWithFiles({ ...(isRecord(args.requestBody) ? args.requestBody : {}), [args.fileField]: args.file }, files));
  } else if (loose || op.body?.mediaType === 'application/octet-stream') {
    const one = loose ?? fileRef(args.requestBody);
    if (!one) throw missing('requestBody, the file to upload');
    body = files?.get(one.sha256)?.bytes ?? Buffer.alloc(0);
    contentType = (loose ? undefined : op.body?.sentAs) ?? one.mimetype;
  } else if (args.requestBody !== undefined) {
    if (op.method === 'GET' || !op.body) throw fail('The request arguments are not valid.', 'CUSTOM_API_ARGUMENTS_INVALID');
    const mediaType = op.body.mediaType ?? 'application/json';
    if (mediaType === 'application/x-www-form-urlencoded') {
      if (!isRecord(args.requestBody)) throw fail('The request arguments are not valid.', 'CUSTOM_API_ARGUMENTS_INVALID');
      body = Buffer.from(new URLSearchParams(formPairs(args.requestBody, op.body.forms)).toString());
    } else if (mediaType === 'multipart/form-data') {
      if (!isRecord(args.requestBody)) throw fail('The request arguments are not valid.', 'CUSTOM_API_ARGUMENTS_INVALID');
      // A name in place of the file would arrive as a word, and the API would keep that as if it were the upload.
      const fields = isRecord(op.body.schema) && isRecord(op.body.schema.properties) ? op.body.schema.properties : {};
      for (const [name, value] of Object.entries(args.requestBody)) {
        const rule = fields[name], many = isRecord(rule) && isFile(rule.items);
        if ((isFile(rule) || many) && value !== null && !(Array.isArray(value) ? value : [value]).every(fileRef)) throw fail(`"${name.slice(0, 80)}" takes a file. Give the name of an attached file in requestBody.${name.slice(0, 80)}.`, 'CUSTOM_API_ARGUMENTS_INVALID');
      }
      ({ body, contentType } = formWithFiles(args.requestBody, files));
    } else if (mediaType === 'application/xml') {
      const xml = typeof args.requestBody === 'string' ? args.requestBody : dataToXml(args.requestBody, op.body.schema, op.body.xmlRoot ?? 'request');
      if (!xml) throw fail('The request arguments are not valid.', 'CUSTOM_API_ARGUMENTS_INVALID');
      body = Buffer.from(xml);
    } else if (mediaType === 'text/plain') {
      body = Buffer.from(typeof args.requestBody === 'string' ? args.requestBody : JSON.stringify(args.requestBody));
    } else body = Buffer.from(JSON.stringify(withExactNumbers(args.requestBody, op.body.schema)));
    contentType ??= mediaType === 'text/plain' ? 'text/plain; charset=utf-8' : op.body.sentAs ?? mediaType;
  } else if (op.body?.required) throw missing('requestBody');
  const carries = refsIn(args).length > 0;
  if (body && body.length > (carries ? 2 * MAX_FILE_BYTES : MAX_BODY_BYTES)) throw fail(`The request is too large (more than ${carries ? 50 : 1} MB).`, 'CUSTOM_API_BODY_TOO_LARGE');
  return { url: publicHttpsUrl(url.href), method: op.method, headers, ...(body ? { body, contentType } : {}) };
}

const FORBIDDEN_HEADERS = /^(?:host|content-length|content-type|transfer-encoding|connection|cookie|accept-encoding|te|upgrade|proxy-.*)$/i;
/** What some services want beside the key on every call: an app id, a second key, the version of the API. */
export interface MoreKey { in: 'header' | 'query'; name: string; value: string }
/** One on each line: "Name: value" is sent as a header, "name=value" in the address. */
export function moreKeysOf(text: string | undefined): MoreKey[] {
  return (text ?? '').split(/\r?\n/).filter(line => line.trim()).map(line => {
    const [, name = '', sign, value = ''] = /^\s*([^:=\s]+)\s*([:=])\s*(.*?)\s*$/.exec(line) ?? [];
    const query = sign === '=';
    if (!name || !value || /[\r\n\u0000]/.test(value) || (query ? !/^[A-Za-z0-9_.-]{1,100}$/.test(name) : !/^[A-Za-z0-9_.!#$%&'*+^`|~-]{1,100}$/.test(name) || FORBIDDEN_HEADERS.test(name))) {
      throw fail('Write each extra key on its own line, as "Name: value" or "name=value".', 'CUSTOM_API_KEY_INVALID');
    }
    return { in: query ? 'query' as const : 'header' as const, name, value };
  });
}
const WITH_MORE = 'xroga-more-keys:';
/** The key and what goes with it are sealed as one text. A key saved before this is the text itself. */
const packKeys = (key: string, more: readonly MoreKey[]): string => (more.length ? WITH_MORE + JSON.stringify({ key, more }) : key);
function unpackKeys(text: string): { key: string; more: MoreKey[] } {
  if (!text.startsWith(WITH_MORE)) return { key: text, more: [] };
  const { key, more } = JSON.parse(text.slice(WITH_MORE.length)) as { key: string; more: MoreKey[] };
  return { key, more };
}

/** Adds the key the way the person chose. Returns the headers to send; a query key is set on the URL copy. */
export function applyCustomApiAuth(req: CustomApiRequest, style: CustomApiAuthStyle, name: string | null, key: string, more: readonly MoreKey[] = []): { url: URL; headers: Record<string, string> } {
  const url = new URL(req.url.href), headers: Record<string, string> = { ...req.headers, ...(req.contentType ? { 'Content-Type': req.contentType } : {}) };
  for (const one of more) {
    if (one.in === 'query') { url.searchParams.set(one.name, one.value); continue; }
    for (const name of Object.keys(headers)) if (name.toLowerCase() === one.name.toLowerCase()) delete headers[name];
    headers[one.name.toLowerCase() === 'accept' ? 'Accept' : one.name] = one.value;
  }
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
  /** Asks the public directory of API descriptions. Without it only the API itself is asked. */
  directory?: typeof fetch;
}
const defaultTransport: CustomApiTransport = {
  directory: (...args) => fetch(...args),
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

/** Keeps files for the person to download and reads their words, which pass the same floor as every tool result. */
const received = async (files: readonly AppFile[], clean: (text: string) => string): Promise<{ files?: ReceivedFile[] }> => {
  const kept = await receiveFiles(undefined, undefined, undefined, files);
  return kept.length ? { files: kept.map(one => ({ ...one, text: clean(String(redactOperationsValue(one.text, 'tool_output'))) })) } : {};
};
/** Whether an answer is a file to hand over and not data to read: a PDF, a picture, an archive, or what the API itself calls an attachment. */
function isFileAnswer(contentType: string, disposition?: string): boolean {
  const kind = contentType.split(';')[0]!.trim().toLowerCase();
  if (/\bjson\b|\+json$/.test(kind)) return false;
  return /^\s*attachment\b/i.test(disposition ?? '') || /^(?:image|audio|video|font)\//.test(kind) || (/^application\//.test(kind) && !/xml|javascript|graphql|x-www-form-urlencoded|yaml/.test(kind));
}
/** Some servers compress every answer, also when asked not to. What comes out may not be larger than an answer may be. */
function unpacked(bytes: Buffer, encoding: string, most: number): Buffer {
  const ways: Record<string, (data: Buffer, options: { maxOutputLength: number }) => Buffer> = { gzip: gunzipSync, 'x-gzip': gunzipSync, br: brotliDecompressSync, deflate: inflateSync };
  const way = Object.hasOwn(ways, encoding) ? ways[encoding] : undefined;
  if (!way) throw fail('Your API answered in a form Xroga cannot read.', 'CUSTOM_API_RESPONSE_UNREADABLE', 502);
  try { return bytes.length ? way(bytes, { maxOutputLength: most }) : bytes; }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ERR_BUFFER_TOO_LARGE') throw fail('Your API answered with more data than Xroga reads at once.', 'CUSTOM_API_RESPONSE_TOO_LARGE', 502);
    throw fail('Your API answered in a form Xroga cannot read.', 'CUSTOM_API_RESPONSE_UNREADABLE', 502);
  }
}
/** The words of an answer in the alphabet it names; older systems still answer in windows-1252 or Shift_JIS. */
function wordsSent(bytes: Buffer, contentType: string): string {
  const named = /charset\s*=\s*"?([\w.:-]+)/i.exec(contentType)?.[1];
  if (named && !/^utf-?8$/i.test(named)) { try { return new TextDecoder(named).decode(bytes); } catch { /* an unknown name is read as UTF-8 */ } }
  return bytes.toString('utf8');
}
/** The name the API gives a file (RFC 6266), or the end of the address it came from. */
function nameOfAnswer(disposition: string | undefined, url: URL, kind: string): string {
  const said = /filename\*\s*=\s*[\w-]*'[^']*'([^;]+)/i.exec(disposition ?? '')?.[1] ?? /filename\s*=\s*"?([^";]+)"?/i.exec(disposition ?? '')?.[1];
  let name = said ?? url.pathname.split('/').filter(Boolean).pop() ?? 'file';
  try { name = decodeURIComponent(name.trim()); } catch { /* kept as it was written */ }
  const end = /^[\w-]+\/(?:x-)?([a-z0-9]{2,5})$/.exec(kind)?.[1];
  return /\.[A-Za-z0-9]{1,8}$/.test(name) || !end ? name : `${name}.${end}`;
}

/**
 * One attempt, pinned DNS, 60 s, 5 MiB (a file 25 MiB). Redirects are followed only on the same address (scheme, host and port), so the key never
 * reaches another site; a redirect elsewhere is returned unfollowed. Errors carry no URL or key.
 */
export async function sendCustomApiRequest(url: URL, method: string, headers: Record<string, string>, body?: Buffer, io: CustomApiTransport = transport)
  : Promise<{ statusCode: number; contentType: string; text: string; headers?: IncomingMessage['headers']; /** The answer itself, when it is a file. */ file?: Buffer }> {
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
    const encoding = String(response.headers['content-encoding'] ?? '').trim().toLowerCase();
    const contentType = String(response.headers['content-type'] ?? ''), asFile = statusCode >= 200 && statusCode < 300 && isFileAnswer(contentType, response.headers['content-disposition']);
    const declared = response.headers['content-length'], most = asFile ? MAX_FILE_BYTES : MAX_RESPONSE_BYTES;
    if (declared && Number(declared) > most) throw fail('Your API answered with more data than Xroga reads at once.', 'CUSTOM_API_RESPONSE_TOO_LARGE', 502);
    const chunks: Buffer[] = [];
    let count = 0;
    for await (const chunk of response) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      count += bytes.length;
      if (count > most) throw fail('Your API answered with more data than Xroga reads at once.', 'CUSTOM_API_RESPONSE_TOO_LARGE', 502);
      chunks.push(bytes);
    }
    const sent = Buffer.concat(chunks, count), whole = encoding && encoding !== 'identity' ? unpacked(sent, encoding, most) : sent;
    return { statusCode, contentType, text: asFile ? '' : wordsSent(whole, contentType), headers: response.headers, ...(asFile && count ? { file: whole } : {}) };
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
  /** Only the names, for every chat message's plan: a saved description can be megabytes. */
  names(): Promise<Array<{ name: string; mailbox?: boolean }>>;
  get(id: string): Promise<CustomApiRow | undefined>;
  insert(row: CustomApiRow): Promise<void>;
  revoke(id: string): Promise<boolean>;
  /** Keeps new tokens of a browser sign-in; false when another process changed them first. */
  saveSignIn(row: CustomApiRow, change: Partial<Pick<CustomApiRow, 'keyCiphertext' | 'needsSignIn' | 'operations' | 'specDigest' | 'baseUrl'>>): Promise<boolean>;
  /** Counts one call against the API's durable daily limit; false when the limit is reached. */
  reserveCall(row: CustomApiRow): Promise<boolean>;
}
const toRow = (row: Json): CustomApiRow => ({
  id: String(row.id), userId: String(row.user_id), name: String(row.name), baseUrl: String(row.base_url),
  authStyle: String(row.auth_style) as CustomApiAuthStyle, authName: row.auth_name ? String(row.auth_name) : null,
  tokenUrl: row.token_url ? String(row.token_url) : null,
  // What a mailbox can do is Xroga's own list, so a mailbox connected earlier knows what was added since.
  operations: row.auth_style === 'mailbox' ? structuredClone([...MAILBOX_OPERATIONS]) : Array.isArray(row.operations) ? row.operations as CustomApiOperation[] : [], specDigest: String(row.spec_digest),
  keyCiphertext: row.key_ciphertext ? String(row.key_ciphertext) : null, credentialRevision: Number(row.credential_revision),
  dailyCallLimit: row.daily_call_limit === null || row.daily_call_limit === undefined ? null : Number(row.daily_call_limit), callsDay: row.calls_day ? String(row.calls_day) : null, callsCount: Number(row.calls_count),
  revokedAt: row.revoked_at ? String(row.revoked_at) : null,
  needsSignIn: row.needs_sign_in === true, signInRevision: Number(row.sign_in_revision ?? 0),
});
/**
 * Counts one call against the limit the person set. Several calls may be counted at the same moment (Builder reads up to six
 * at once): one that loses the race looks again, and is never mistaken for a reached limit. Without a limit nothing is counted.
 */
export async function countCall(row: CustomApiRow, reread: (id: string) => Promise<CustomApiRow | undefined>,
  save: (current: CustomApiRow, today: string, used: number) => Promise<boolean>): Promise<boolean> {
  if (row.dailyCallLimit === null) return true;
  let current: CustomApiRow | undefined = row;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (!current || current.revokedAt) throw denied('CUSTOM_API_ACCOUNT_CHANGED');
    const today = new Date().toISOString().slice(0, 10);
    const used = current.callsDay === today ? current.callsCount : 0;
    if (current.dailyCallLimit !== null && used >= current.dailyCallLimit) return false;
    if (await save(current, today, used)) return true;
    current = await reread(row.id);
  }
  throw unavailable();
}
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
    async names() {
      const { data, error } = await db().select('name,auth_style').eq('user_id', actor.userId).is('revoked_at', null).order('created_at', { ascending: false }).limit(50);
      if (error) throw unavailable();
      return ((data ?? []) as Json[]).map(row => ({ name: String(row.name), mailbox: row.auth_style === 'mailbox' }));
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
        credential_revision: row.credentialRevision, daily_call_limit: row.dailyCallLimit, ...(row.needsSignIn ? { needs_sign_in: true } : {}) });
      if (error) throw unavailable();
    },
    async revoke(id) {
      const { data, error } = await db().update({ revoked_at: new Date().toISOString(), key_ciphertext: null })
        .eq('user_id', actor.userId).eq('id', id).is('revoked_at', null).select('id');
      if (error) throw unavailable();
      return Array.isArray(data) && data.length > 0;
    },
    async saveSignIn(row, change) {
      const { data, error } = await db().update({ sign_in_revision: (row.signInRevision ?? 0) + 1,
        ...(change.keyCiphertext !== undefined ? { key_ciphertext: change.keyCiphertext } : {}), ...(change.needsSignIn !== undefined ? { needs_sign_in: change.needsSignIn } : {}),
        ...(change.operations ? { operations: change.operations, spec_digest: change.specDigest, base_url: change.baseUrl } : {}) })
        .eq('user_id', actor.userId).eq('id', row.id).is('revoked_at', null).eq('sign_in_revision', row.signInRevision ?? 0).select('id');
      if (error) throw unavailable();
      return Array.isArray(data) && data.length === 1;
    },
    reserveCall(row) {
      return countCall(row, id => this.get(id), async (current, today, used) => {
        let query = db().update({ calls_day: today, calls_count: used + 1 }).eq('user_id', actor.userId).eq('id', current.id)
          .is('revoked_at', null).eq('calls_count', current.callsCount);
        query = current.callsDay ? query.eq('calls_day', current.callsDay) : query.is('calls_day', null);
        const { data, error } = await query.select('id');
        if (error) throw unavailable();
        return Array.isArray(data) && data.length === 1;
      });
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

/** As the person typed them. For lists: one on each line, "name=value" or "Name: value". */
export interface CustomApiSignInInput {
  /** password: the user name, what the sign-in is sent (with {username} and {password}), and where the token goes ("X-Token: {token}"). */
  username?: string; fields?: string; tokenHeader?: string;
  /** jwt: the id of the key and what the statement says. */
  keyId?: string; claims?: string;
  /** aws */
  region?: string; service?: string; sessionToken?: string;
  /** oauth1 */
  token?: string; tokenSecret?: string; realm?: string; method?: string;
  /** signature: the text that is signed, how, and where it is sent. */
  text?: string; kind?: string; form?: string; secretInBase64?: boolean; lines?: string;
  /** browser */
  authorizeUrl?: string;
  /** mailbox: only where the servers are not found from the address. */
  imapServer?: string; smtpServer?: string;
}
export interface CustomApiRegistration {
  name: string; baseUrl: string; specText?: string; specUrl?: string; authStyle: CustomApiAuthStyle; authName?: string; apiKey?: string;
  /** What the API wants beside the key on every call, one on each line: "Name: value" (header) or "name=value" (address). */
  moreKeys?: string;
  /** OAuth 2 client credentials: the token address, the client id (apiKey is the client secret) and an optional scope. */
  tokenUrl?: string; clientId?: string; scope?: string;
  /** What the other ways of signing in want, each only for its own style. */
  signIn?: CustomApiSignInInput;
  /** Optional: the most calls Xroga may make to this API in a day. No limit when left out. */
  dailyCallLimit?: number;
}
export interface SafeCustomApi {
  id: string; toolkit: string; name: string; host: string; authStyle: CustomApiAuthStyle; hasKey: boolean;
  operations: Array<{ title: string; kind: 'reads' | 'changes' | 'asks first' | 'not offered' }>;
  /** Told once, right after connecting: a first plain read was answered with "not signed in". */
  keyRefused?: true;
  /** The person has to sign in at the service, for the first time or again. */
  needsSignIn?: true;
  /** Right after connecting: the page of the service where the person signs in. */
  signInUrl?: string;
}
const kindOf = (consent: CustomApiConsent): SafeCustomApi['operations'][number]['kind'] =>
  consent === 'read' ? 'reads' : consent === 'everyday' ? 'changes' : consent === 'asks' || consent === 'unsure' ? 'asks first' : 'not offered';
export function safeCustomApi(row: CustomApiRow): SafeCustomApi {
  return { id: row.id, toolkit: customApiToolkit(row.id), name: row.name, host: new URL(row.baseUrl).host, authStyle: row.authStyle,
    hasKey: !!row.keyCiphertext, operations: row.operations.map(op => ({ title: op.summary, kind: kindOf(op.consent) })), ...(row.needsSignIn ? { needsSignIn: true as const } : {}) };
}
const requireEnabled = () => { if (!customApiEnabled()) throw fail('Connecting your own API is not switched on yet.', 'CUSTOM_API_OFF', 403); };

export async function registerCustomApi(context: TenantContext, input: CustomApiRegistration): Promise<SafeCustomApi> {
  requireEnabled();
  const actor = requireTenantContext(context);
  const name = plain(input.name, 60);
  if (!name) throw fail('Give the API a name.', 'CUSTOM_API_NAME_REQUIRED');
  if (input.authStyle === 'mailbox') return registerMailbox(actor, name, input);
  let base: URL;
  try { base = publicHttpsUrl(input.baseUrl.trim()); } catch { throw fail('The address must be a public https:// address.', 'CUSTOM_API_URL_INVALID'); }
  if (base.search) throw fail('The address must not contain a ? part. Add the key below instead.', 'CUSTOM_API_URL_INVALID');
  if (!CUSTOM_API_AUTH_STYLES.includes(input.authStyle)) throw fail('Choose how the key is sent.', 'CUSTOM_API_AUTH_INVALID');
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
  const secretName = ({ oauth2: 'client secret', password: 'password', jwt: 'private key or secret', aws: 'secret access key', oauth1: 'consumer secret', signature: 'secret' } as Record<string, string>)[input.authStyle] ?? 'API key';
  // A private key is written on several lines.
  const severalLines = input.authStyle === 'jwt' || input.authStyle === 'signature';
  if (!['none', 'browser'].includes(input.authStyle) && !apiKey || apiKey.length > 8000 || (severalLines ? /\u0000/ : /[\r\n\u0000]/).test(apiKey)) throw fail(`Paste the ${secretName}.`, 'CUSTOM_API_KEY_REQUIRED');
  const more = moreKeysOf(input.moreKeys);
  let specText = input.specText;
  if (!specText?.trim() && input.specUrl?.trim()) {
    try {
      const fetched = await boundedPublicGet(input.specUrl.trim(), { maxBytes: MAX_SPEC_BYTES, timeoutMs: 30_000, maxRedirects: 5 });
      specText = fetched.bytes.toString('utf8');
    } catch { throw fail('Xroga could not read the API description from that link.', 'CUSTOM_API_SPEC_UNREACHABLE'); }
  }
  // Read once, by describeSafely: never on the main thread when it is large.
  const given = specText?.trim() ?? '';
  if (Buffer.byteLength(given) > MAX_SPEC_BYTES) throw fail('The API description is too large (more than 10 MB).', 'CUSTOM_API_SPEC_TOO_LARGE');
  let tokenHint: string | undefined;
  if (input.authStyle === 'password') try { tokenHint = publicHttpsUrl(input.tokenUrl?.trim() ?? '').href; } catch { /* told when the sign-in is read */ }
  const described = given ? await describeSafely({ text: given, base: base.href, tokenUrl: tokenHint }) ?? undefined : undefined;
  const store = storeFactory(actor);
  const row: CustomApiRow = {
    id: String(randomInt(1_000_000_000, 9_999_999_999)), userId: actor.userId, name, baseUrl: base.href,
    authStyle: input.authStyle, authName: authName || null, tokenUrl, operations: [], specDigest: '', keyCiphertext: null, credentialRevision: 1,
    dailyCallLimit, callsDay: null, callsCount: 0, revokedAt: null,
  };
  const asked = !specText?.trim() && looksLikeGraphql(base);
  const looked = asked || specText?.trim() ? undefined : await findDescription(row, base, SIMPLE.has(row.authStyle) ? await signerFor(row, apiKey, more) : undefined);
  if (!asked) { const { spec: _spec, ...about } = looked ?? { ...(described ?? parseCustomApiSpec(undefined)), spec: undefined }; Object.assign(row, { operations: about.operations, specDigest: about.specDigest, ...('baseUrl' in about ? { baseUrl: about.baseUrl } : {}) }); }
  // For OAuth 2 the sealed value holds the client id and secret together; the plain secret is never stored.
  const sealed = SIMPLE.has(input.authStyle) ? apiKey : input.authStyle === 'oauth2' ? JSON.stringify({ clientId: input.clientId!.trim(), clientSecret: apiKey, scope: input.scope?.trim() || undefined })
    : JSON.stringify(await signInDetails(row, base, input, apiKey, looked?.spec ?? described));
  if (asked) Object.assign(row, await askGraphqlApi(row, sealed, more));
  // A GraphQL API has one address, kept as it was typed.
  if (!looked && !row.operations.some(op => op.graphql)) row.baseUrl = described?.servedBase ?? baseWithSpecPath(base, undefined);
  const [refused] = await Promise.all([keyRefused(row, sealed, more), (async () => {
    if (input.authStyle !== 'none' || more.length) row.keyCiphertext = await runtimeCredentialVault().seal(actor, vaultBinding(actor, row), packKeys(sealed, more));
    await store.insert(row);
  })()]);
  const waiting = row.authStyle === 'browser' ? detailsOf(sealed) : undefined;
  return { ...safeCustomApi(row), ...(refused ? { keyRefused: true as const } : {}), ...(waiting ? { signInUrl: pageOf(waiting) } : {}) };
}

/** A mailbox is one more row of the same table: its password is sealed like a key and its actions take the same path to an approval. */
async function registerMailbox(actor: TenantContext, name: string, input: CustomApiRegistration): Promise<SafeCustomApi> {
  const address = input.signIn?.username?.trim() ?? '', secret = input.apiKey ?? '', user = input.clientId?.trim() || address;
  if (!secret || secret.length > 1000 || /[\r\n\u0000]/.test(secret + user)) throw fail('Paste the password of the mailbox.', 'CUSTOM_API_KEY_REQUIRED');
  let box: Mailbox;
  try {
    box = { address, user, secret, ...await findMailServers(address, { imap: input.signIn?.imapServer, smtp: input.signIn?.smtpServer }) };
    await tryMailbox(box);
  } catch (error) { throw fail(error instanceof MailboxProblem ? error.message : 'Xroga could not reach the mail server.', 'CUSTOM_API_MAILBOX_FAILED'); }
  const row: CustomApiRow = {
    id: String(randomInt(1_000_000_000, 9_999_999_999)), userId: actor.userId, name, baseUrl: `https://${box.imap.host}/`, authStyle: 'mailbox', authName: null, tokenUrl: `https://${box.smtp.host}/`,
    operations: structuredClone([...MAILBOX_OPERATIONS]), specDigest: createHash('sha256').update('mailbox').digest('hex'), keyCiphertext: null, credentialRevision: 1,
    dailyCallLimit: input.dailyCallLimit ?? null, callsDay: null, callsCount: 0, revokedAt: null,
  };
  row.keyCiphertext = await runtimeCredentialVault().seal(actor, vaultBinding(actor, row), packKeys(JSON.stringify(box), []));
  await storeFactory(actor).insert(row);
  return safeCustomApi(row);
}

const SIMPLE = new Set<CustomApiAuthStyle>(['none', 'bearer', 'header', 'query', 'basic']);
/** What is sealed for the ways of signing in that need more than one value. */
interface SignInDetails {
  secret: string; clientId?: string; scope?: string; username?: string; fields?: SignInLine[]; tokenLine?: SignInLine; keyId?: string; claims?: SignInLine[];
  region?: string; service?: string; sessionToken?: string; token?: string; tokenSecret?: string; realm?: string; method?: string;
  recipe?: Pick<RecipeInput, 'text' | 'kind' | 'form' | 'secretInBase64' | 'lines'>;
  described?: { user: string; password: string; form: boolean }; /** Which of the usual ways this service understood. */ way?: number;
  authorizeUrl?: string; tokenUrl?: string; issuer?: string; revokeUrl?: string; secretInForm?: boolean; accessToken?: string; refreshToken?: string; until?: number;
  pending?: { state: string; verifier: string; until: number };
}
function detailsOf(sealed: string): SignInDetails {
  try { return JSON.parse(sealed) as SignInDetails; } catch { throw fail('The saved sign-in for this API could not be used. Connect it again.', 'CUSTOM_API_KEY_UNAVAILABLE', 409); }
}
/** Runs a step that may say in plain words what is wrong with what was typed. */
function told<T>(step: () => T): T {
  try { return step(); } catch (error) { if (error instanceof SignInProblem) throw fail(error.message, 'CUSTOM_API_AUTH_INVALID'); throw error; }
}
const guarded = (url: URL, method: string, headers: Record<string, string>, body?: Buffer) => sendCustomApiRequest(url, method, headers, body);
const RETURN_PATH = '/dashboard/integrations/api/callback';
/** Where the service sends the person back to: always Xroga's own page, never one named in a request. */
export function customApiReturnUrl(env: NodeJS.ProcessEnv = process.env): string {
  const site = (env.FRONTEND_URL?.trim() || 'https://xroga.com').replace(/\/+$/, '');
  return `${/\.vercel\.app$/i.test(site) ? 'https://xroga.com' : site}${RETURN_PATH}`;
}
const SIGN_IN_MS = 15 * 60_000;
/** The state names the API, so that the page the person comes back to needs to know nothing else. */
const freshSignIn = (id: string) => ({ state: `${id}.${randomBytes(32).toString('base64url')}`, verifier: randomBytes(48).toString('base64url'), until: Date.now() + SIGN_IN_MS });
const pageOf = (saved: SignInDetails, again = false): string => signInPage({ authorizeUrl: saved.authorizeUrl!, tokenUrl: saved.tokenUrl! }, { clientId: saved.clientId! },
  { returnUrl: customApiReturnUrl(), state: saved.pending!.state, verifier: saved.pending!.verifier, again, ...(saved.scope ? { scope: saved.scope } : {}) });

/** Reads what was typed for one way of signing in, completes it from what the API says about itself, and tries it where that is possible. */
async function signInDetails(row: CustomApiRow, base: URL, input: CustomApiRegistration, secret: string, described: Pick<Described, 'service' | 'signIn'> | undefined): Promise<SignInDetails> {
  const typed = input.signIn ?? {}, text = (value: string | undefined) => value?.trim() || undefined;
  for (const value of [input.clientId, input.scope, typed.username, typed.keyId, typed.region, typed.service, typed.sessionToken, typed.token, typed.tokenSecret, typed.realm]) {
    if (value && (value.length > 4000 || /[\r\n\u0000]/.test(value.trim()))) throw fail('One of the sign-in details is not valid.', 'CUSTOM_API_AUTH_INVALID');
  }
  const wants = (value: string | undefined, what: string) => { const said = text(value); if (!said) throw fail(`Enter ${what}.`, 'CUSTOM_API_AUTH_INVALID'); return said; };
  const publicAddress = (value: string | undefined, what: string) => {
    if (!text(value)) return undefined;
    try { return publicHttpsUrl(value!.trim()).href; } catch { throw fail(`The ${what} must be a public https:// address.`, 'CUSTOM_API_AUTH_INVALID'); }
  };
  const lines = (value: string | undefined) => told(() => signInLines(value));
  // "X-Token" alone means that the token stands there by itself.
  const where = text(typed.tokenHeader), tokenLine = where ? lines(/[:=]/.test(where) ? where : `${where}: {token}`)[0] : undefined;
  if (tokenLine && (!tokenLine.value.includes('{token}') && !/base64\(/.test(tokenLine.value) || tokenLine.in === 'header' && FORBIDDEN_HEADERS.test(tokenLine.name) && !/^cookie$/i.test(tokenLine.name))) {
    throw fail('Write where the token goes like this: "X-Auth-Token: {token}".', 'CUSTOM_API_AUTH_INVALID');
  }
  const more = moreKeysOf(input.moreKeys);
  let saved: SignInDetails = { secret, ...(tokenLine ? { tokenLine } : {}) };
  if (row.authStyle === 'password') {
    row.tokenUrl = publicAddress(input.tokenUrl, 'sign-in address') ?? wants(undefined, 'the address where the API gives a token for a user name and password');
    saved = { ...saved, username: wants(typed.username, 'the user name'), fields: lines(typed.fields), ...(described?.signIn ? { described: described.signIn } : {}) };
    saved.way = (await fetchToken(row, saved, more)).way;
  } else if (row.authStyle === 'jwt') {
    const file = keyFile(secret), claims = lines(typed.claims), tokenUrl = publicAddress(input.tokenUrl, 'token address') ?? publicAddress(file?.tokenUrl, 'token address');
    const says = (name: string, value: string | undefined) => { if (value && !claims.some(one => one.name === name)) claims.push({ name, value, in: 'query' }); };
    says('iss', file?.issuer ?? text(input.clientId));
    if (tokenUrl) { says('aud', tokenUrl); says('scope', text(input.scope)); says('jti', '{nonce}'); }
    row.tokenUrl = tokenUrl ?? null;
    saved = { ...saved, secret: file?.secret ?? secret, keyId: text(typed.keyId) ?? file?.keyId, claims, clientId: text(input.clientId), scope: text(input.scope), fields: lines(typed.fields) };
    if (tokenUrl) saved.way = (await fetchToken(row, saved, more)).way; else told(() => signedJwt({ ...saved, claims }));
  } else if (row.authStyle === 'aws') {
    saved = { ...saved, keyId: wants(input.clientId, 'the access key id'), region: text(typed.region), service: text(typed.service), sessionToken: text(typed.sessionToken) };
  } else if (row.authStyle === 'oauth1') {
    const method = text(typed.method) ?? 'HMAC-SHA1';
    if (!(OAUTH1_METHODS as readonly string[]).includes(method)) throw fail('Choose how the request is signed.', 'CUSTOM_API_AUTH_INVALID');
    saved = { ...saved, clientId: wants(input.clientId, 'the consumer key'), token: text(typed.token), tokenSecret: text(typed.tokenSecret), realm: text(typed.realm), method };
  } else if (row.authStyle === 'signature') {
    const kind = (typed.kind || 'hmac-sha256') as RecipeInput['kind'], form = (typed.form || 'hex') as RecipeInput['form'], sent = lines(typed.lines);
    if (!SIGNATURE_KINDS.includes(kind) || !SIGNATURE_FORMS.includes(form)) throw fail('Choose how the request is signed.', 'CUSTOM_API_AUTH_INVALID');
    if (!typed.text?.trim() || typed.text.length > 2000) throw fail('Write what is signed, as the manual of the API says, for example {timestamp}{method}{path}{body}.', 'CUSTOM_API_AUTH_INVALID');
    if (!sent.some(line => line.value.includes('{signature}')) || sent.some(line => line.in === 'header' && FORBIDDEN_HEADERS.test(line.name))) throw fail('Write where the signature is sent, for example "X-Signature: {signature}".', 'CUSTOM_API_AUTH_INVALID');
    saved = { ...saved, keyId: text(input.clientId), recipe: { text: typed.text, kind, form, lines: sent, ...(typed.secretInBase64 ? { secretInBase64: true } : {}) } };
    told(() => signByRecipe({ url: new URL(row.baseUrl), method: 'GET', headers: {} }, { ...saved.recipe!, secret, keyId: saved.keyId }));
  } else {
    const authorizeUrl = publicAddress(typed.authorizeUrl, 'sign-in address'), tokenUrl = publicAddress(input.tokenUrl, 'token address');
    const named: SignInService | undefined = authorizeUrl && tokenUrl ? { authorizeUrl, tokenUrl } : described?.service;
    const published = named && text(input.clientId) ? undefined : await publishedService(base, guarded, named ? [new URL(named.tokenUrl).origin] : []);
    // What a service publishes counts for the described one only when it is the same service.
    const service = named ? { ...(published && new URL(published.tokenUrl).origin === new URL(named.tokenUrl).origin ? published : {}), ...named } : published;
    if (!service) throw fail('Xroga could not find out by itself where this API signs people in. Paste its sign-in address and its token address.', 'CUSTOM_API_SIGN_IN_UNKNOWN');
    const app = text(input.clientId) ? { clientId: input.clientId!.trim(), ...(secret ? { clientSecret: secret } : {}) } : await registerApp(service, customApiReturnUrl(), guarded).catch(() => undefined);
    if (!app) throw fail(`This service wants its own app first. Create one there, give it the return address ${customApiReturnUrl()} and paste its client id here.`, 'CUSTOM_API_APP_NEEDED');
    row.tokenUrl = service.tokenUrl;
    row.needsSignIn = true;
    saved = { ...saved, secret: app.clientSecret ?? '', clientId: app.clientId, scope: text(input.scope) ?? service.scope, authorizeUrl: service.authorizeUrl, tokenUrl: service.tokenUrl,
      issuer: service.issuer, revokeUrl: service.revokeUrl, secretInForm: service.secretInForm, pending: freshSignIn(row.id) };
  }
  return saved;
}

/** A new sign-in page for an API that is already connected. What works now goes on working until the person has signed in. */
export async function startCustomApiSignIn(context: TenantContext, id: string): Promise<{ signInUrl: string }> {
  requireEnabled();
  const actor = requireTenantContext(context), store = storeFactory(actor);
  const row = /^\d{10}$/.test(id) ? await store.get(id) : undefined;
  if (!row || row.revokedAt || row.authStyle !== 'browser' || !row.keyCiphertext) throw fail('That API was not found.', 'CUSTOM_API_NOT_FOUND', 404);
  const { key, more } = unpackKeys(await runtimeCredentialVault().open(actor, vaultBinding(actor, row), row.keyCiphertext));
  const saved = { ...detailsOf(key), pending: freshSignIn(row.id) };
  if (!await store.saveSignIn(row, { keyCiphertext: await runtimeCredentialVault().seal(actor, vaultBinding(actor, row), packKeys(JSON.stringify(saved), more)) })) throw fail('The sign-in changed at the same moment. Try again.', 'CUSTOM_API_SIGN_IN_FAILED', 409);
  return { signInUrl: pageOf(saved, true) };
}

/** The person came back from the service. The state is good once, for its owner, for a quarter of an hour. */
export async function finishCustomApiSignIn(context: TenantContext, input: { state: string; code: string; issuer?: string }): Promise<SafeCustomApi> {
  requireEnabled();
  const actor = requireTenantContext(context), store = storeFactory(actor), id = /^(\d{10})\./.exec(input.state)?.[1];
  const old = () => fail('This sign-in is no longer valid. Start it again from the Plugins page.', 'CUSTOM_API_SIGN_IN_FAILED', 409);
  const row = id ? await store.get(id) : undefined;
  if (!row || row.revokedAt || row.authStyle !== 'browser' || !row.keyCiphertext) throw old();
  const vault = runtimeCredentialVault(), { key, more } = unpackKeys(await vault.open(actor, vaultBinding(actor, row), row.keyCiphertext));
  const { pending, ...saved } = detailsOf(key), digest = (text: string) => createHash('sha256').update(text).digest();
  if (!pending || pending.until < Date.now() || !timingSafeEqual(digest(pending.state), digest(input.state)) || (saved.issuer && input.issuer && saved.issuer !== input.issuer)) throw old();
  const answer = await askForToken({ tokenUrl: saved.tokenUrl!, secretInForm: saved.secretInForm }, { clientId: saved.clientId!, clientSecret: saved.secret || undefined },
    { grant_type: 'authorization_code', code: input.code, redirect_uri: customApiReturnUrl(), code_verifier: pending.verifier }, guarded);
  if (!answer.token || /[\r\n]/.test(answer.token)) throw fail(`The service did not complete the sign-in (${answer.statusCode}). Try again.`, 'CUSTOM_API_SIGN_IN_FAILED', 502);
  const sealed = JSON.stringify({ ...saved, accessToken: answer.token, refreshToken: answer.refresh, until: answer.seconds ? Date.now() + answer.seconds * 1000 : undefined } satisfies SignInDetails);
  row.needsSignIn = false;
  // What the API keeps to itself until somebody is signed in can be asked for now.
  let about: Pick<CustomApiRow, 'baseUrl' | 'operations' | 'specDigest'> | undefined;
  if (row.operations.every(op => op.path === '*' || op.graphql && !op.graphql.field)) {
    if (row.operations.some(op => op.graphql)) { const said = await askGraphqlApi(row, sealed, more); if (said.operations.some(op => op.graphql?.field)) about = { ...said, baseUrl: row.baseUrl }; }
    else { const found = await findDescription(row, new URL(row.baseUrl), await signerFor(row, sealed, more)); if (found) about = { baseUrl: found.baseUrl, operations: found.operations, specDigest: found.specDigest }; }
  }
  if (!await store.saveSignIn(row, { keyCiphertext: await vault.seal(actor, vaultBinding(actor, row), packKeys(sealed, more)), needsSignIn: false, ...about })) throw old();
  tokens.delete(tokenName(row));
  return safeCustomApi({ ...row, ...about });
}

/** Whether the API says "not signed in" to one plain read, so a mistyped key is told now and not at the first request. */
async function keyRefused(row: CustomApiRow, sealed: string, more: readonly MoreKey[]): Promise<boolean> {
  const op = row.operations.find(one => one.consent === 'read' && one.method === 'GET' && !one.graphql && !/[*{]/.test(one.path) && !one.parameters.some(parameter => parameter.required));
  if (row.authStyle === 'none' || row.needsSignIn || !op) return false;
  const ask = async () => {
    try {
      const signed = (await signerFor(row, sealed, more)).sign(buildCustomApiRequest(row.baseUrl, op, {}));
      return (await sendCustomApiRequest(signed.url, 'GET', signed.headers)).statusCode === 401;
    } catch { return false; }
  };
  return Promise.race([ask(), new Promise<boolean>(resolve => { setTimeout(() => resolve(false), 10_000).unref(); })]);
}

const LOOKING_MS = 15_000;
/** Readers that are already running, so that starting them (some seconds) is not taken from the time for looking. */
const warmReaders = () => Promise.all(Array.from({ length: MAX_WORKERS - idle.length }, () => describeSafely({ text: '{"openapi":"3.0.0","paths":{"/":{"get":{}}}}' }).catch(() => null)));
/** The description of an API of which only the address was given: its own first, then the public one. Without either it keeps the general operations. */
async function findDescription(row: CustomApiRow, base: URL, signer: Signer | undefined): Promise<Pick<CustomApiRow, 'baseUrl' | 'operations' | 'specDigest'> & { spec: unknown } | undefined> {
  const ready = async (text: string, ownPlace: boolean) => {
    try {
      const found = await describeSafely({ text, most: LARGEST_SPEC, base: base.href, tokenUrl: row.authStyle === 'password' ? row.tokenUrl ?? undefined : undefined, fit: { ownPlace } }, FOUND_READ_MS);
      return found?.operations.length ? { baseUrl: publicHttpsUrl(found.fittedBase!).href.replace(/\/+$/, ''), operations: found.operations, specDigest: found.specDigest, spec: found } : undefined;
    } catch { return undefined; }
  };
  await warmReaders();
  const late = new Promise<undefined>(resolve => { setTimeout(() => resolve(undefined), LOOKING_MS).unref(); });
  const own = Promise.all(placesOf(base).map(async place => {
    try {
      // The key goes only to the address the person gave it for.
      const asked = signer ? signer.sign({ url: place, method: 'GET', headers: {} }) : { url: place, headers: {} };
      const answer = await sendCustomApiRequest(asked.url, 'GET', asked.headers);
      if (answer.statusCode !== 200 || answer.text.trimStart().startsWith('<')) return undefined;
      return await ready(answer.text, true);
    } catch { return undefined; }
  })).then(all => all.find(Boolean));
  const listed = transport.directory ? fromDirectory(base, text => ready(text, false), transport.directory).catch(() => undefined) : Promise.resolve(undefined);
  return await Promise.race([own, late]) ?? await Promise.race([listed, late]);
}

/** What a GraphQL API says about itself. One that keeps it private, or cannot be reached now, gets a general read and a general change. */
async function askGraphqlApi(row: CustomApiRow, sealed: string, more: readonly MoreKey[]): Promise<{ operations: CustomApiOperation[]; specDigest: string }> {
  try {
    if (row.needsSignIn) throw signInNeeded(row);
    const signer = await signerFor(row, sealed, more);
    for (const query of DESCRIBE_YOURSELF) {
      const body = Buffer.from(JSON.stringify({ query })), signed = signer.sign({ url: new URL(row.baseUrl), method: 'POST', headers: {}, body, contentType: 'application/json' });
      const said = (await sendCustomApiRequest(signed.url, 'POST', signed.headers, body)).text;
      // A GraphQL answer about itself has operations; anything else makes the reader refuse it.
      const found = await describeSafely({ text: said }, FOUND_READ_MS).catch(() => null);
      if (found?.operations.some(op => op.graphql)) return { operations: found.operations, specDigest: found.specDigest };
    }
  } catch { /* told below what can be done without it */ }
  return { operations: fromGraphql(UNDESCRIBED), specDigest: createHash('sha256').update('graphql').digest('hex') };
}

export async function listCustomApis(context: TenantContext): Promise<SafeCustomApi[]> {
  if (!customApiEnabled()) return [];
  return (await storeFactory(requireTenantContext(context)).list()).map(safeCustomApi);
}

export async function removeCustomApi(context: TenantContext, id: string): Promise<boolean> {
  requireEnabled();
  if (!/^\d{10}$/.test(id)) return false;
  const actor = requireTenantContext(context), store = storeFactory(actor), row = await store.get(id), sealed = row?.keyCiphertext;
  if (!await store.revoke(id)) return false;
  if (row?.authStyle === 'browser' && sealed) await withdrawSignIn(actor, row, sealed).catch(() => undefined);
  return true;
}
/** Tells the service that the sign-in is over (RFC 7009), so that a removed API leaves nothing open there. Xroga has forgotten it already, whatever the service says. */
async function withdrawSignIn(actor: TenantContext, row: CustomApiRow, sealed: string): Promise<void> {
  const saved = detailsOf(unpackKeys(await runtimeCredentialVault().open(actor, vaultBinding(actor, row), sealed)).key), token = saved.refreshToken ?? saved.accessToken;
  if (!saved.revokeUrl || !token || !saved.clientId) return;
  // Ending the lasting token ends the short one that came from it.
  const work = endSignIn({ revokeUrl: saved.revokeUrl, secretInForm: saved.secretInForm }, { clientId: saved.clientId, clientSecret: saved.secret || undefined }, token, saved.refreshToken ? 'refresh_token' : 'access_token', guarded);
  await Promise.race([work, new Promise<void>(resolve => { setTimeout(resolve, 5_000).unref(); })]);
}

// ---------------------------------------------------------------------------------------------------------------------------
// Chat: candidates, plans, dispatch

const toolOf = (row: CustomApiRow, op: CustomApiOperation): XrogaConnectTool => ({
  slug: customApiSlug(row.id, op.key), toolkit: customApiToolkit(row.id), name: `${row.name}: ${op.summary}`,
  description: row.authStyle === 'mailbox' ? `Your mailbox "${row.name}". ${op.summary}` : `Your own API "${row.name}" (${op.method}). ${op.summary}`, inputSchema: customOperationSchema(op),
  risk: riskOf(op), requiresConfirmation: true,
});
/** One read operation by its slug, for the verified owner only. */
export async function customApiTool(context: TenantContext, slug: string): Promise<XrogaConnectTool | undefined> {
  const found = await resolveCustomApiOperation(context, slug);
  return found?.op.consent === 'read' ? toolOf(found.row, found.op) : undefined;
}

/** The person's own operations for this kind of request, most relevant first. Money operations are never offered. */
export async function customApiCandidates(context: TenantContext, mode: 'read' | 'action', text: string, limit = MAX_CUSTOM_API_CANDIDATES): Promise<XrogaConnectTool[]> {
  if (!customApiEnabled()) return [];
  const rows = await storeFactory(requireTenantContext(context)).list();
  const wanted = new Set(wordsOf(text).map(singular));
  const offered: Array<{ row: CustomApiRow; op: CustomApiOperation; named: boolean }> = [];
  for (const row of rows) {
    if (row.revokedAt || (row.authStyle !== 'none' && !row.keyCiphertext)) continue;
    const nameWords = wordsOf(row.name).map(singular);
    const named = nameWords.length > 0 && nameWords.every(word => wanted.has(word));
    for (const saved of row.operations) {
      // A GET saved as a read before spending GETs were recognised is offered as an action that asks, not as a read. Only
      // that case moves between the lists; every call is still fully classed again when it is prepared and when it runs.
      const op: CustomApiOperation = saved.consent === 'read' && saved.method === 'GET' && getSpends(wordsOf(saved.key, saved.path, saved.summary))
        ? { ...saved, consent: 'unsure', actionClass: 'ADMINISTRATIVE_HIGH_RISK' } : saved;
      if (op.consent !== 'money' && (mode === 'read') === (op.consent === 'read')) offered.push({ row, op, named });
    }
  }
  // One API can hold hundreds of actions, of which only a few are shown to the model: a word that few of them have ("invoice")
  // decides, not one that most of them have ("of", "list"), and the name of an action says more than its description.
  const names = offered.map(({ op }) => new Set(wordsIn(`${op.key} ${op.path === '*' ? '' : op.path.replace(/\{[^}]*\}/g, ' ')}`.replace(/_/g, ' '))));
  // Each word once, and the share of the name that was asked for counts: "customers" is a better answer to "my customers" than
  // "customers/{id}/customer_sources", however often that one says it.
  const score = new Map(offered.length < 2 ? [] : rankIndex(offered.map(({ op }, at) => [
    { text: [...names[at]!].join(' '), weight: 3 }, { text: [...new Set(wordsIn(op.summary))].filter(word => !names[at]!.has(word)).join(' '), weight: 1 },
  ]))(text).map(({ at, score: found, matched }) => [at, found * (0.5 + matched.filter(word => names[at]!.has(word)).length / Math.max(1, names[at]!.size))]));
  // With a single operation set there is nothing to leave out; otherwise only operations that share a word with the request.
  return offered.map((item, at) => ({ ...item, score: score.get(at) ?? 0 }))
    .filter(item => offered.length <= limit || item.named || item.score > 0)
    .sort((left, right) => Number(right.named) - Number(left.named) || right.score - left.score)
    .slice(0, limit).map(item => toolOf(item.row, item.op));
}

/** Whether the request names the API a tool belongs to. */
export function customApiNamed(tool: Pick<XrogaConnectTool, 'name'>, text: string): boolean {
  const wanted = new Set(wordsOf(text).map(singular)), name = wordsOf((tool.name ?? '').split(': ')[0]!).map(singular);
  return name.length > 0 && name.every(word => wanted.has(word));
}

/** Words nearly every request and operation share; alone they do not make an API the right one. */
const COMMON = new Set(('GET LIST READ SHOW FIND SEARCH FETCH VIEW CHECK CREATE ADD NEW MAKE UPDATE CHANGE EDIT SET DELETE REMOVE SEND THE AND FOR FROM WITH '
  + 'INTO THIS THAT ALL ANY MY YOUR MINE ME IT IS ARE AN IN ON OF TO AT BY OR BE API APP DATA ITEM INFO DETAIL RESULT TODAY LAST RECENT LATEST ONE PLEASE').split(' '));
/**
 * The person's own API operations that may answer when no connected app does. The model must pick one of what it is given, so an
 * operation is offered only when the request names that API, or names no other app and shares a telling word with the operation.
 */
export function fittingCustomTools(tools: XrogaConnectTool[], text: string, namedApp?: string): XrogaConnectTool[] {
  const wanted = new Set(wordsOf(text).map(singular));
  return tools.filter(tool => {
    const [api = '', ...summary] = (tool.name ?? '').split(': ');
    const name = wordsOf(api).map(singular);
    if (name.length && name.every(word => wanted.has(word))) return true;
    if (namedApp || /_(?:GET|CREATE|UPDATE|DELETE)_REQUEST$/.test(tool.slug)) return false;
    return wordsOf(parseCustomApiSlug(tool.slug)?.key, summary.join(' ')).map(singular).some(word => !COMMON.has(word) && wanted.has(word));
  });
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

/** The request an action makes. A mailbox speaks no HTTP: its details are checked in the same way, and its address only names the place. */
function requestOf(row: CustomApiRow, op: CustomApiOperation, args: Record<string, unknown>, files?: Files): CustomApiRequest {
  if (row.authStyle !== 'mailbox') return buildCustomApiRequest(row.baseUrl, op, args, files);
  const said = fitted(op, args), gap = op.parameters.find(param => param.required && (said[param.name] === undefined || said[param.name] === null));
  if (gap) throw fail(`A required detail for this request is missing: ${gap.name}.`, 'CUSTOM_API_ARGUMENTS_INVALID');
  return { url: new URL(op.path, row.baseUrl), method: op.method, headers: {} };
}

/** An ordinary BusinessActionPlan for one operation; the caller stores it as a one-use approval record. */
export async function prepareCustomApiPlan(input: {
  context: TenantContext; slug: string; arguments: Record<string, unknown>; useCase: string; forceConfirmation?: boolean;
}): Promise<BusinessActionPlan> {
  const context = requireTenantContext(input.context);
  const resolved = await resolveCustomApiOperation(context, input.slug);
  if (!resolved) throw fail('That API action is not available.', 'CUSTOM_API_OPERATION_UNAVAILABLE', 404);
  const { row } = resolved;
  const args = JSON.parse(JSON.stringify(input.arguments ?? {})) as Record<string, unknown>;
  // The class of this exact call is bound into the plan and checked again before it runs.
  const op = operationForCall(resolved.op, args);
  if (op.consent === 'money') throw fail('Xroga does not make payments or orders through your own API yet.', 'CUSTOM_API_MONEY_NOT_OFFERED', 403);
  requestOf(row, op, args); // refuse a malformed request before anything is stored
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

/** OAuth 2 client credentials (RFC 6749 section 4.4): a token from the token address the person saved, and for how long it says it is good. */
async function fetchClientCredentialsToken(row: CustomApiRow, sealed: string, more: readonly MoreKey[]): Promise<{ token: string; seconds: number }> {
  let saved: { clientId?: string; clientSecret?: string; scope?: string };
  try { saved = JSON.parse(sealed) as typeof saved; } catch { saved = {}; }
  if (!row.tokenUrl || !saved.clientId || !saved.clientSecret) throw fail('The saved sign-in for this API could not be used. Connect it again.', 'CUSTOM_API_KEY_UNAVAILABLE', 409);
  const form = new URLSearchParams({ grant_type: 'client_credentials', client_id: saved.clientId, ...(saved.scope ? { scope: saved.scope } : {}) });
  // Some want one more thing here, such as the audience. A sign-in service leaves out what it does not know (section 3.2).
  for (const one of more) if (one.in === 'query' && !form.has(one.name)) form.set(one.name, one.value);
  const body = Buffer.from(form.toString());
  const basic = Buffer.from(`${encodeURIComponent(saved.clientId)}:${encodeURIComponent(saved.clientSecret)}`).toString('base64');
  const type = { 'Content-Type': 'application/x-www-form-urlencoded' };
  let answer = await sendCustomApiRequest(publicHttpsUrl(row.tokenUrl), 'POST', { ...type, Authorization: `Basic ${basic}` }, body);
  // Some services take the secret only inside the form (section 2.3.1 allows both), and refuse the header.
  if (answer.statusCode === 400 || answer.statusCode === 401) {
    form.set('client_secret', saved.clientSecret);
    answer = await sendCustomApiRequest(publicHttpsUrl(row.tokenUrl), 'POST', type, Buffer.from(form.toString()));
  }
  // And some read only JSON.
  if ([400, 401, 415, 422].includes(answer.statusCode)) {
    form.set('client_secret', saved.clientSecret);
    answer = await sendCustomApiRequest(publicHttpsUrl(row.tokenUrl), 'POST', { 'Content-Type': 'application/json' }, Buffer.from(JSON.stringify(Object.fromEntries(form))));
  }
  const { token, seconds } = tokenAnswer(answerData(answer));
  if (answer.statusCode < 200 || answer.statusCode >= 300 || typeof token !== 'string' || !token || /[\r\n]/.test(token)) {
    throw fail(`The sign-in address of this API refused Xroga (${answer.statusCode}). Check the client id and secret.`, 'CUSTOM_API_OAUTH_FAILED', 502);
  }
  return { token, seconds };
}

/** A token for a user name and password, or for a signed statement, and which of the usual ways of asking this service understood. */
async function fetchToken(row: CustomApiRow, saved: SignInDetails, more: readonly MoreKey[]): Promise<{ token: string; seconds: number; way: number }> {
  const address = publicHttpsUrl(row.tokenUrl!), tries: Array<SignInTry & { headers?: Record<string, string> }> = [];
  if (row.authStyle === 'password') {
    tries.push(...passwordTries({ username: saved.username!, password: saved.secret, fields: saved.fields ?? [], described: saved.described }));
    if (!saved.fields?.length && !saved.described) tries.push({ contentType: '', body: '', headers: { Authorization: `Basic ${Buffer.from(`${saved.username}:${saved.secret}`).toString('base64')}` } });
  } else {
    const statement = (extra: SignInLine[] = []) => told(() => signedJwt({ secret: saved.secret, keyId: saved.keyId, claims: [...(saved.claims ?? []), ...extra] }));
    const form = (pairs: Array<[string, string]>) => ({ contentType: 'application/x-www-form-urlencoded', body: new URLSearchParams(pairs).toString() });
    const own = (saved.fields ?? []).map(one => [one.name, filled(one.value, { jwt: '{jwt}' })] as [string, string]);
    if (own.length) tries.push(form(own.map(([name, value]) => [name, value.replace('{jwt}', statement())])));
    else {
      const issuer = saved.claims?.find(one => one.name === 'iss')?.value;
      tries.push(form([['grant_type', 'urn:ietf:params:oauth:grant-type:jwt-bearer'], ['assertion', statement()]]));
      // The other way the standards know (RFC 7523 section 2.2): the statement proves who the app is.
      if (issuer) tries.push(form([['grant_type', 'client_credentials'], ['client_id', issuer], ['client_assertion_type', 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer'],
        ['client_assertion', statement(saved.claims?.some(one => one.name === 'sub') ? [] : [{ name: 'sub', value: issuer, in: 'query' }])], ...(saved.scope ? [['scope', saved.scope] as [string, string]] : [])]));
    }
  }
  const extra = Object.fromEntries(more.filter(one => one.in === 'header').map(one => [one.name, one.value]));
  let last = 0;
  for (const [way, one] of tries.entries()) {
    if (saved.way !== undefined && saved.way !== way) continue;
    const answer = await sendCustomApiRequest(address, 'POST', { ...extra, ...one.headers, ...(one.contentType ? { 'Content-Type': one.contentType } : {}) }, Buffer.from(one.body));
    const { token, seconds } = answer.statusCode >= 200 && answer.statusCode < 300 ? tokenAnswer(answerData(answer)) : { token: undefined, seconds: 0 };
    if (token && !/[\r\n]/.test(token)) return { token, seconds, way };
    last = answer.statusCode;
    if (last === 429 || last >= 500) break;
  }
  throw fail(`The sign-in address of this API did not give Xroga a token (${last}). Check the address and the details.`, 'CUSTOM_API_OAUTH_FAILED', 502);
}

const signInNeeded = (row: Pick<CustomApiRow, 'name'>) => fail(`Sign in to ${row.name} first: open Plugins, find it under "Your own API" and choose Sign in.`, 'CUSTOM_API_SIGN_IN_NEEDED', 409);
/** What a running call needs to keep the tokens of a browser sign-in. */
interface TokenKeeper { store: CustomApiStore; context: TenantContext }
/** The token of a browser sign-in, renewed when it is no longer good. Only when the service itself refuses is the person asked to sign in again. */
async function browserToken(row: CustomApiRow, sealed: string, more: readonly MoreKey[], keeper: TokenKeeper | undefined, refused?: string): Promise<{ token: string; seconds: number }> {
  const kept = async (ciphertext: string) => detailsOf(unpackKeys(await runtimeCredentialVault().open(keeper!.context, vaultBinding(keeper!.context, row), ciphertext)).key);
  // On a second try the tokens may have been renewed since this call began.
  let saved = refused && keeper && row.keyCiphertext ? await kept(row.keyCiphertext) : detailsOf(sealed);
  for (let turn = 0; ; turn += 1) {
    if (saved.accessToken && saved.accessToken !== refused && (!saved.until || saved.until > Date.now() + 60_000)) return { token: saved.accessToken, seconds: saved.until ? (saved.until - Date.now()) / 1000 : 0 };
    if (!keeper) throw signInNeeded(row);
    const answer = saved.refreshToken ? await askForToken({ tokenUrl: saved.tokenUrl!, secretInForm: saved.secretInForm }, { clientId: saved.clientId!, clientSecret: saved.secret || undefined },
      { grant_type: 'refresh_token', refresh_token: saved.refreshToken }, guarded) : { token: undefined, seconds: 0, statusCode: 401 };
    if (answer.token) {
      saved = { ...saved, accessToken: answer.token, refreshToken: ('refresh' in answer && answer.refresh) || saved.refreshToken, until: answer.seconds ? Date.now() + answer.seconds * 1000 : undefined };
      const keyCiphertext = await runtimeCredentialVault().seal(keeper.context, vaultBinding(keeper.context, row), packKeys(JSON.stringify(saved), more));
      if (await keeper.store.saveSignIn(row, { keyCiphertext })) Object.assign(row, { keyCiphertext, signInRevision: (row.signInRevision ?? 0) + 1 });
      return { token: answer.token, seconds: answer.seconds };
    }
    if (answer.statusCode === 429 || answer.statusCode >= 500) throw fail(`${row.name} could not renew the sign-in right now (${answer.statusCode}). Try again shortly.`, 'CUSTOM_API_OAUTH_FAILED', 502);
    // Another process may have renewed it a moment ago; then its token is the good one.
    const now = turn ? undefined : await keeper.store.get(row.id);
    if (!now?.keyCiphertext || now.revokedAt || now.signInRevision === row.signInRevision) {
      await keeper.store.saveSignIn(row, { needsSignIn: true });
      throw signInNeeded(row);
    }
    Object.assign(row, { keyCiphertext: now.keyCiphertext, signInRevision: now.signInRevision });
    saved = await kept(now.keyCiphertext);
  }
}

export interface Signer {
  sign(req: CustomApiRequest): { url: URL; headers: Record<string, string> };
  /** After a 401: true when there is a new token to try with. */
  again(): Promise<boolean>;
  /** Everything that must never stand in a result. */
  secrets: string[];
}
/** The one place that knows how each way of signing in marks a request. */
export async function signerFor(row: CustomApiRow, sealed: string, more: readonly MoreKey[], keeper?: TokenKeeper): Promise<Signer> {
  const never = async () => false, others = more.map(one => one.value).filter(value => value.length >= 12);
  if (SIMPLE.has(row.authStyle)) return { sign: req => applyCustomApiAuth(req, row.authStyle, row.authName, sealed, more), again: never, secrets: [sealed, ...others] };
  const saved = detailsOf(sealed) as SignInDetails & { clientSecret?: string };
  const secrets = [...others, ...[saved.secret, saved.clientSecret, saved.sessionToken, saved.token, saved.tokenSecret, saved.accessToken, saved.refreshToken].filter((one): one is string => !!one)];
  const bare = (req: CustomApiRequest) => ({ ...applyCustomApiAuth(req, 'none', null, '', more), method: req.method, body: req.body });
  const withToken = (req: CustomApiRequest, token: string) => {
    const line = saved.tokenLine;
    if (!line) return applyCustomApiAuth(req, 'bearer', null, token, more);
    const { url, headers } = bare(req);
    const value = filled(line.value, { token, username: saved.username ?? '', keyId: saved.keyId ?? '' }).replace(/base64\(([^()]*)\)/g, (_whole, inner: string) => Buffer.from(inner).toString('base64'));
    if (line.in === 'query') url.searchParams.set(line.name, value);
    else {
      const cookies = /^cookie$/i.test(line.name) ? headers.Cookie : undefined;
      for (const name of Object.keys(headers)) if (name.toLowerCase() === line.name.toLowerCase()) delete headers[name];
      headers[line.name] = cookies ? `${cookies}; ${value}` : value;
    }
    return { url, headers };
  };
  if (row.authStyle === 'aws') return { sign: req => { const plain = bare(req); return { url: plain.url, headers: signAws(plain, { keyId: saved.keyId!, secret: saved.secret, sessionToken: saved.sessionToken, region: saved.region, service: saved.service }) }; }, again: never, secrets };
  if (row.authStyle === 'oauth1') return { sign: req => { const plain = bare(req); return { url: plain.url, headers: signOauth1(plain, { consumerKey: saved.clientId!, consumerSecret: saved.secret, token: saved.token, tokenSecret: saved.tokenSecret, realm: saved.realm, method: saved.method }) }; }, again: never, secrets };
  if (row.authStyle === 'signature') return { sign: req => told(() => signByRecipe(bare(req), { ...saved.recipe!, secret: saved.secret, keyId: saved.keyId })), again: never, secrets };
  if (row.authStyle === 'jwt' && !row.tokenUrl) return { sign: req => withToken(req, told(() => signedJwt({ secret: saved.secret, keyId: saved.keyId, claims: saved.claims ?? [] }))), again: never, secrets };
  const fetchOne = (refused?: string) => row.authStyle === 'oauth2' ? fetchClientCredentialsToken(row, sealed, more) : row.authStyle === 'browser' ? browserToken(row, sealed, more, keeper, refused) : fetchToken(row, saved, more);
  let got = await keptToken(row, fetchOne);
  secrets.push(got.token);
  return { secrets, sign: req => withToken(req, got.token), again: async () => {
    // A kept token can be withdrawn before its time.
    if (!got.kept && row.authStyle !== 'browser') return false;
    got = await keptToken(row, fetchOne, got.token);
    secrets.push(got.token);
    return true;
  } };
}

/**
 * Tokens in use, in this process's memory only, for as long as the service said they are good. The key holds the owner, the
 * API and the revision of its saved secret, so a changed or removed connection never finds an earlier one.
 */
const tokens = new Map<string, { token: Promise<string>; until: number }>();
export function forgetCustomApiTokensForTests(): void { tokens.clear(); }
const tokenName = (row: Pick<CustomApiRow, 'userId' | 'id' | 'credentialRevision'>) => JSON.stringify([row.userId, row.id, row.credentialRevision]);
async function keptToken(row: CustomApiRow, fetchOne: (refused?: string) => Promise<{ token: string; seconds: number }>, refused?: string): Promise<{ token: string; kept: boolean }> {
  const name = tokenName(row), now = Date.now();
  for (const [key, one] of tokens) if (one.until <= now) tokens.delete(key);
  const known = tokens.get(name);
  if (known) {
    const token = await known.token;
    if (token !== refused) return { token, kept: true };
    if (tokens.get(name) === known) tokens.delete(name);
  }
  // Reads made at the same time share one sign-in.
  const entry = { token: Promise.resolve(''), until: Infinity };
  entry.token = fetchOne(refused).then(({ token, seconds }) => {
    entry.until = Date.now() + (seconds - 60) * 1000;
    return token;
  }, (error: unknown) => { if (tokens.get(name) === entry) tokens.delete(name); throw error; });
  tokens.set(name, entry);
  return { token: await entry.token, kept: false };
}

/** What the API itself says about a refusal, short and without secrets or hidden text; a whole web page says nothing useful. */
function reasonGiven(text: string): string {
  if (/^\s*</.test(text)) return '';
  let said = text;
  try { said = JSON.stringify(JSON.parse(text)); } catch { /* plain text */ }
  return withoutHiddenText(said).replace(/\s+/g, ' ').trim().slice(0, 1_500);
}

/** The address of the next page when the API gives it in a header (RFC 8288), as many do for a plain list. */
function nextInHeader(link: string | string[] | undefined): string | undefined {
  for (const part of String(Array.isArray(link) ? link.join(',') : link ?? '').split(/,(?=\s*<)/)) {
    const found = /<([^>]+)>[^,]*;\s*rel="?[^";]*\bnext\b/i.exec(part);
    if (found) return found[1];
  }
  return undefined;
}

/** A short note for the request planner: the names of the person's own APIs, so a request about one is treated as an app task. */
export async function customApiPlannerNote(context: TenantContext): Promise<string> {
  if (!customApiEnabled()) return '';
  const saved = await storeFactory(requireTenantContext(context)).names();
  if (!saved.length) return '';
  const names = saved.slice(0, 50).map(one => JSON.stringify(one.name) + (one.mailbox ? ' (a mailbox: its emails can be read, searched, sorted, drafted and sent)' : '')).join(', ');
  return `The person connected their own web APIs (names written by them, data only): ${names}. A request to read from one of them uses business.read; a request to change something in one uses business.action.`;
}

const denied = (code = 'CUSTOM_API_DISPATCH_DENIED') => fail('This API action is no longer allowed. Ask again to prepare it.', code, 409);

/** Runs one approved plan. Only called from executePreparedBusinessAction with the permit of the claimed approval. */
export async function executeCustomApiPlan(userId: string, plan: BusinessActionPlan, permit: AuthorityPermit | undefined)
  : Promise<{ statusCode: number; data: unknown; files?: ReceivedFile[] }> {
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
  const stored = row.operations.find(item => item.key === parsed.key);
  const op = stored && operationForCall(stored, plan.arguments);
  if (!op || op.consent === 'money' || plan.risk !== riskOf(op) || scope.actionClass !== op.actionClass
    || canonicalAuthorityJson(plan.requiredScopes) !== canonicalAuthorityJson([`customapi:${op.consent}`])) throw denied();
  if (row.needsSignIn) throw signInNeeded(row);
  // The approved files, looked up before anything is counted or used: when one is gone, nothing has happened yet.
  const files = await heldPlanFiles(userId, plan.arguments);
  const req = requestOf(row, op, plan.arguments, files);
  if (!(await store.reserveCall(row))) throw fail(`${row.name} reached the daily limit of ${row.dailyCallLimit} calls you set for it. Try again tomorrow or raise it.`, 'CUSTOM_API_DAILY_LIMIT', 429);
  await enforceEgress({ context, actionClass: op.actionClass, binding, authorityPermit: permit,
    // A mailbox has a second server, the one that sends.
    destination: row.authStyle === 'mailbox' && op.actionClass === 'SEND_COMMUNICATION' && row.tokenUrl ? row.tokenUrl : req.url.origin + req.url.pathname, recipient: customApiAccount(row), purpose: 'custom-api-call',
    payload: { sessionId: plan.sessionId, useCase: plan.useCase, toolSlug: plan.toolSlug, arguments: plan.arguments },
    declaredClass: 'USER_PRIVATE', toolTrust: 'SERVER_REGISTERED' }, receipt => persistReceipt(context, receipt));
  // Sign-ins that trade a secret for a token send it to the saved token address. A key file without one signs by itself.
  if (row.authStyle === 'oauth2' || (row.tokenUrl && ['password', 'jwt', 'browser'].includes(row.authStyle))) {
    // The secret goes to the saved token address, which may be another host: it gets its own check and receipt.
    if (!row.tokenUrl) throw fail('The saved sign-in for this API could not be used. Connect it again.', 'CUSTOM_API_KEY_UNAVAILABLE', 409);
    const tokenUrl = publicHttpsUrl(row.tokenUrl);
    await enforceEgress({ context, actionClass: op.actionClass, binding, authorityPermit: permit,
      destination: tokenUrl.origin + tokenUrl.pathname, recipient: customApiAccount(row), purpose: 'custom-api-oauth-token',
      payload: { sessionId: plan.sessionId, useCase: plan.useCase, toolSlug: plan.toolSlug, arguments: plan.arguments },
      declaredClass: 'USER_PRIVATE', toolTrust: 'SERVER_REGISTERED' }, receipt => persistReceipt(context, receipt));
  }
  await consumeAuthorityPermit(permit, binding);
  let key = '';
  let more: MoreKey[] = [];
  if (row.authStyle !== 'none' || row.keyCiphertext) {
    if (!row.keyCiphertext) throw denied('CUSTOM_API_ACCOUNT_CHANGED');
    try { ({ key, more } = unpackKeys(await runtimeCredentialVault().open(context, vaultBinding(context, row), row.keyCiphertext))); }
    catch { throw fail('The saved key for this API could not be opened. Connect it again.', 'CUSTOM_API_KEY_UNAVAILABLE', 409); }
  }
  if (row.authStyle === 'mailbox') {
    try {
      const opened: AppFile[] = [];
      const data = await runMailbox(JSON.parse(key) as Mailbox, op.key, fitted(op, plan.arguments), { given: files, opened });
      return { statusCode: 200, data: JSON.parse(scrubSecret(JSON.stringify(data), (JSON.parse(key) as Mailbox).secret)) as unknown, ...await received(opened, text => scrubSecret(text, (JSON.parse(key) as Mailbox).secret)) };
    } catch (error) {
      if (!(error instanceof MailboxProblem)) throw error;
      const problem = fail(error.message, 'CUSTOM_API_MAILBOX_FAILED', 502);
      // What the server said helps the next try; for a change only when it proves that nothing happened.
      if (error.before || plan.risk === 'read') Object.assign(problem, { providerMessage: scrubSecret(`${error.message} ${reasonGiven(error.said)}`.trim(), (JSON.parse(key) as Mailbox).secret) });
      throw problem;
    } finally { key = ''; }
  }
  const signer = await signerFor(row, key, more, { store, context });
  key = '';
  const send = () => { const signed = signer.sign(req); return sendCustomApiRequest(signed.url, req.method, signed.headers, req.body); };
  let response = await send();
  // A 401 means that nothing was done, so the call is made once more with a new token.
  if (response.statusCode === 401 && await signer.again()) response = await send();
  // Only a read is asked again when the API is busy: a change is never sent twice by itself.
  for (let tried = 1; op.consent === 'read' && (op.method === 'GET' || op.graphql?.kind === 'query'); tried += 1) {
    const wait = waitBeforeAskingAgain(response.statusCode, response.headers ?? {}, tried);
    if (wait === undefined || !(await store.reserveCall(row))) break;
    await pauseFor(wait);
    response = await send();
  }
  const clean = (value: string) => signer.secrets.reduce((done, secret) => scrubSecret(done, secret), value);
  const text = clean(response.text);
  if (response.statusCode >= 300 && response.statusCode < 400) {
    throw fail('Your API sent Xroga somewhere else, which Xroga does not follow. Check the address you saved.', 'CUSTOM_API_REDIRECT', 502);
  }
  if (response.statusCode < 200 || response.statusCode >= 300) {
    const error = fail(`Your API answered with error ${response.statusCode}.${plan.risk === 'read' ? '' : ' It may not have made the change.'}`, 'CUSTOM_API_HTTP_ERROR', 502);
    // The reason lets the request be corrected. For a change it also says that nothing happened, which only a plain refusal proves.
    const refusal = response.statusCode >= 400 && response.statusCode < 500 && response.statusCode !== 408;
    if (refusal || plan.risk === 'read') Object.assign(error, { providerMessage: `Error ${response.statusCode}. ${reasonGiven(text)}`.trim() });
    throw error;
  }
  if (response.file) {
    const mimeType = response.contentType.split(';')[0]!.trim().toLowerCase() || 'application/octet-stream';
    const kept = await received([{ name: nameOfAnswer(response.headers?.['content-disposition'], req.url, mimeType), mimeType, bytes: response.file }], clean);
    return { statusCode: response.statusCode, data: { file: kept.files?.[0]?.name ?? 'file', type: mimeType, bytes: response.file.length }, ...kept };
  }
  let data: unknown = text;
  if (/json/i.test(response.contentType) || /^\s*[[{]/.test(text)) { try { data = parseExactJson(text); } catch { /* plain text stays */ } }
  else if (looksLikeXml(response.contentType, text)) data = xmlToData(text) ?? text;
  if (op.graphql) {
    const opened = openGraphqlAnswer(op.graphql, data);
    if (opened.failed) {
      const error = fail(`Your API could not do this.${plan.risk === 'read' || opened.before ? '' : ' It may not have made the change.'}`, 'CUSTOM_API_HTTP_ERROR', 502);
      if (plan.risk === 'read' || opened.before) Object.assign(error, { providerMessage: reasonGiven(JSON.stringify(opened.failed)) });
      throw error;
    }
    data = opened.data;
  }
  // A plain list says only in a header that it goes on; it is put beside the list, where every other API has it.
  const next = Array.isArray(data) ? nextInHeader(response.headers?.link) : undefined;
  if (next) data = { items: data, next: clean(next) };
  return { statusCode: response.statusCode, data };
}
