import { foldText, requestVerbs } from './appIntent.js';

const CONNECT_VERB = /^(?:connect|reconnect|authorize|authorise)$/;

/** "Connect with my audience" joins people, not an app, unless Xroga or an account is the object. */
function peopleConnection(sentence: string): boolean {
  return /\b(?:connect|reconnect)\s+with\b/.test(sentence)
    && !/\b(?:connect|reconnect)\s+(?!with\b)/.test(sentence)
    && !/\bwith\s+(?:(?:my|our|the)\s+)?xroga\b/.test(sentence)
    && !/\b(?:accounts?|apps?|plugins?|integrations?)\b/.test(sentence);
}

/** Offsets of each "link" that is an explicit command to link an account or app, or to link something to Xroga. */
function linkCommands(sentence: string): Set<number> {
  // "Link" can request a URL in the answer. Reserve it for an explicit account/app object or Xroga as destination.
  const positions = new Set<number>();
  const linkOpeners = /(?:^|,\s*|\b(?:please|can you|could you|would you|i want to|we want to|and|then)\s+)link\s+/g;
  for (const opener of sentence.matchAll(linkOpeners)) {
    const clause = sentence.slice(opener.index + opener[0].length).split(/[;,.!?\n]/, 1)[0]!;
    const accountObject = /^(?:(?:my|our|the|an?)\s+)?(?:(?!(?:to|with|and|then|or|each|every|both|all)\b)[a-z][a-z0-9_.+-]*\s+){0,4}(?:accounts?|apps?|plugins?|integrations?)(?=$|\s+(?:to|with|so|for|before|now|please|and)\b)/.test(clause);
    const xrogaDestination = /^(?:(?!(?:to|with|and|then|or)\b)[a-z][a-z0-9_.+-]*\s+){1,5}(?:to|with)\s+(?:(?:my|our|the)\s+)?xroga\b/.test(clause);
    if (accountObject || xrogaDestination) positions.add(opener.index + opener[0].lastIndexOf('link'));
  }
  return positions;
}

const STOP = new Set([
  'a', 'an', 'and', 'app', 'apps', 'account', 'accounts', 'authorize', 'authorise', 'automatic', 'automatically',
  'before', 'can', 'connect', 'connection', 'do', 'email', 'emails', 'first', 'for', 'from', 'give', 'help',
  'i', 'invite', 'it', 'link', 'me', 'my', 'now', 'of', 'our', 'please', 'reconnect', 'send', 'so', 'the', 'then',
  'to', 'try', 'us', 'use', 'want', 'we', 'with', 'xroga', 'you', 'your', 'plugin', 'plugins',
]);

/**
 * Recognize an explicit request to connect an app before action-tool discovery.
 *
 * Only a sentence that asks for a connection counts, and the app is looked for in that sentence alone (INV-11):
 * "Our platform helps shops connect with customers", or a long paragraph that happens to mention Slack, is not
 * a request to connect anything, and an app named elsewhere in the message is not a connection target.
 */
export function connectionSearchTerms(message: string): string[] | null {
  const text = foldText(message.trim());
  if (/\b(?:do not|don't|without|never)\s+(?:want(?:ing)?\s+to\s+)?(?:connect|reconnect|link|authorize|authorise)\b/.test(text)) return null;

  const asking: Array<{ sentence: string; links: Set<number> }> = [];
  for (const sentence of text.split(/[.!?;:]+(?=\s|$)|\n+/u).map((part) => part.trim()).filter(Boolean)) {
    const links = linkCommands(sentence);
    const connects = requestVerbs(sentence).some((verb) => CONNECT_VERB.test(verb)) && !peopleConnection(sentence);
    if (links.size || connects) asking.push({ sentence, links });
  }
  if (!asking.length) return null;

  const tokens = asking.flatMap(({ sentence }) => [...sentence.matchAll(/[a-z][a-z0-9_.+-]*/g)]
    .map((match) => match[0].replace(/[.]+$/, ''))
    .filter((word) => word.length >= 3 && !STOP.has(word)));
  if (!tokens.length) return [];

  const anchored: string[] = [];
  for (const { sentence, links } of asking) {
    for (const match of sentence.matchAll(/\b(?:connect|reconnect|link|authorize|authorise)\b\s+(?:(?:my|our|the|to|with|of|an?|app|account|plugin)\s+){0,4}([a-z][a-z0-9_.+-]*(?:\s+[a-z][a-z0-9_.+-]*)?)/g)) {
      if (match[0].startsWith('link') && !links.has(match.index)) continue;
      const parts = match[1]!.split(/\s+/).filter((word) => !STOP.has(word));
      if (parts.length === 2) anchored.push(parts.join(' '));
      if (parts[0]) anchored.push(parts[0]);
    }
  }
  const frequencies = new Map<string, number>();
  for (const token of tokens) frequencies.set(token, (frequencies.get(token) ?? 0) + 1);
  const ranked = [...frequencies.keys()].sort((left, right) =>
    (frequencies.get(right) ?? 0) - (frequencies.get(left) ?? 0));
  const combined = tokens.length >= 2 && tokens[0] !== tokens[1] ? [`${tokens[0]} ${tokens[1]}`] : [];
  return [...new Set([...anchored, ...combined, ...ranked])].slice(0, 5);
}

/** The apps named as a list in one request ("connect Gmail, Slack and Notion"), in order; empty when only one is named. */
export function connectionNamedApps(message: string): string[] {
  const names: string[] = [];
  for (const sentence of foldText(message.trim()).split(/[.!?;:]+(?=\s|$)|\n+/u)) {
    const links = linkCommands(sentence);
    for (const match of sentence.matchAll(/\b(connect|reconnect|link|authorize|authorise)\b\s+(.+)/g)) {
      if (match[1] === 'link' && !links.has(match.index) || peopleConnection(sentence)) continue;
      const list = match[2]!.split(/\s+(?:so|to|for|because|then|before|with|and then)\s+/)[0]!;
      for (const item of list.split(/\s*(?:,|&|\+|\/|\band\b|\bplus\b)\s*/)) {
        const words = item.trim().split(/\s+/).filter((word) => /^[a-z][a-z0-9_.+-]*$/.test(word) && !STOP.has(word));
        if (words.length && words.length <= 3) names.push(words.join(' '));
      }
      break;
    }
  }
  const found = [...new Set(names)];
  return found.length > 1 ? found : [];
}
