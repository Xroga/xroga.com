/**
 * Whether a person wants Xroga to work in a named app, judged from the request itself (INV-11).
 *
 * An app's name appearing somewhere in a message is not a request to use that app: a paragraph about how
 * a team moved to Slack, or an essay comparing Gmail with Outlook, names apps without asking for anything
 * inside them. A mention counts only inside a request sentence (a command, or "can you", "please", "I want
 * to" and the like) and only when the app is the place the work happens, not the topic of the text.
 *
 * This decides which app Xroga suggests, narrows a tool search to, or offers to connect. It never grants
 * anything: tenant identity, connection state and approvals stay with the server's own checks.
 */

/** Verbs that ask for work in an app. */
const OPERATION_VERBS = [
  'send', 'post', 'read', 'check', 'find', 'search', 'list', 'show', 'get', 'fetch', 'pull', 'retrieve', 'look', 'open',
  'use', 'create', 'add', 'update', 'edit', 'change', 'delete', 'remove', 'archive', 'schedule', 'book', 'share',
  'upload', 'download', 'save', 'put', 'move', 'copy', 'sync', 'export', 'import', 'reply', 'respond', 'draft', 'email',
  'message', 'text', 'dm', 'notify', 'invite', 'forward', 'summarize', 'summarise', 'review', 'organize', 'organise',
  'label', 'tag', 'assign', 'log', 'record', 'track', 'connect', 'reconnect', 'authorize', 'authorise', 'link',
  'publish', 'tweet', 'pay', 'refund', 'transfer', 'cancel', 'set', 'mark', 'star', 'pin', 'append', 'insert', 'fill',
  'go', 'browse', 'scan', 'monitor', 'watch', 'analyze', 'analyse', 'count', 'compile', 'gather', 'collect', 'sort',
  'filter', 'clean', 'close', 'reschedule', 'invoice', 'charge', 'ping', 'announce', 'attach', 'pull up', 'grab',
];
/** Verbs that usually make text about a subject. An app is their target only when it is "my X" or "to/into/in X". */
const AUTHORING_VERBS = ['write', 'explain', 'describe', 'compare', 'tell', 'translate', 'rewrite', 'define', 'make', 'give'];

const VERB = `(?:${[...OPERATION_VERBS, ...AUTHORING_VERBS].map(verb => verb.replace(/ /g, '\\s+')).join('|')})`;
/** Where a command can start in a sentence: its beginning, after a comma, or after a polite or chaining word. */
const REQUEST = new RegExp(
  `(?:^|,\\s*|\\b(?:and|then|also|please|pls|kindly|you|let'?s|lets|now|first|next|finally)\\s+|\\b(?:want|need|like|trying|try|going|have)\\s+(?:you\\s+)?to\\s+)(?:please\\s+)?(${VERB})\\b`,
  'giu',
);
const AUTHORING = new Set(AUTHORING_VERBS);
/** Words just before a name that make the app the subject of the text rather than the place of the work. */
const TOPICAL = /\b(?:about|regarding|comparing|compare|compared|versus|vs|between|than|such as|unlike|similar to|alternatives? to|history of|reviewing|explaining|describing|of how)\s+(?:\S+\s+){0,2}$/u;
const NEGATED = /\b(?:not|never|without|don'?t|do not|instead of|rather than)\s+(?:\S+\s+){0,3}$/u;
const TARGETED = /\b(?:my|our|to|into|in|on|from|via|through|using|with)\s+(?:(?:my|our|the|this|that)\s+)?$/u;

export const foldText = (text: string) => text.toLowerCase().normalize('NFKD').replace(/\p{M}+/gu, '').replace(/[’`]/g, "'");
const words = (text: string) => foldText(text).replace(/[^a-z0-9']+/g, ' ').replace(/\s+/g, ' ').trim();

/** Sentences of a message. A dot inside a name such as Cal.com does not end a sentence. */
export function requestSentences(message: string): string[] {
  return foldText(message).split(/[.!?;:]+(?=\s|$)|\n+/u).map(part => part.trim()).filter(Boolean);
}

/** The command verbs a sentence contains, in order; empty when the sentence asks for nothing. */
export function requestVerbs(sentence: string): string[] {
  return [...sentence.matchAll(REQUEST)].map(match => match[1]!.replace(/\s+/g, ' '));
}

/** Where a name appears in a sentence, as character offsets of the folded sentence. */
function mentions(sentence: string, names: readonly string[]): number[] {
  const found: number[] = [];
  for (const raw of names) {
    const name = words(raw);
    if (name.replace(/ /g, '').length < 3) continue;
    // "A Google Doc" is Google Docs. Without it "a Google Doc of my Gmail subjects" named Gmail alone, and became a mail draft (live, 2026-12-24).
    const oneOrMany = (text: string) => name.length >= 5 && name.endsWith('s') ? `${text}?` : text;
    const spaced = new RegExp(`(?:^|[^a-z0-9])(${oneOrMany(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[\\s_.-]*'))})(?=$|[^a-z0-9])`, 'gu');
    for (const match of sentence.matchAll(spaced)) found.push(match.index! + match[0].length - match[1]!.length);
    // "googlesheets" and "google sheets" are the same app.
    const compact = name.replace(/ /g, '');
    if (compact.length >= 6 && name.includes(' ')) {
      for (const match of sentence.matchAll(new RegExp(`(?:^|[^a-z0-9])(${oneOrMany(compact)})(?=$|[^a-z0-9])`, 'gu'))) {
        found.push(match.index! + match[0].length - match[1]!.length);
      }
    }
  }
  return found;
}

/**
 * True when the message asks for work in the app known by any of `names` (its slug, its display name).
 * The app must be named inside a request sentence, not as the topic of the text, and not negated.
 */
export function wantsApp(message: string, names: readonly string[]): boolean {
  for (const sentence of requestSentences(message)) {
    const verbs = requestVerbs(sentence);
    if (!verbs.length) continue;
    const onlyAuthoring = verbs.every(verb => AUTHORING.has(verb));
    for (const at of mentions(sentence, names)) {
      const before = sentence.slice(0, at).replace(/[^a-z0-9'\s]+/g, ' ').replace(/\s+/g, ' ');
      const lead = before.endsWith(' ') || !before ? before : before + ' ';
      if (TOPICAL.test(lead) || NEGATED.test(lead)) continue;
      if (onlyAuthoring && !TARGETED.test(lead)) continue;
      return true;
    }
  }
  return false;
}

/** The apps, out of `apps`, the message asks to work in. Order follows `apps`. */
export function intendedApps<T>(message: string, apps: readonly T[], namesOf: (app: T) => readonly (string | undefined)[]): T[] {
  return apps.filter(app => wantsApp(message, namesOf(app).filter((name): name is string => typeof name === 'string')));
}
