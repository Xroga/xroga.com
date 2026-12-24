/**
 * What a person said once and meant for good: "never use red", "always answer in Hindi", "no libraries from now on".
 * When a long chat is shortened, these sentences are kept word for word; a rule that is dropped or paraphrased is
 * broken later without anyone noticing. Only surface words are read, so it costs no model call. Keeping one sentence too
 * many costs a line; missing one costs the person their rule. The frontend holds an identical copy.
 */
const ENGLISH = /\b(?:never|always|from now on|going forward|at all times|every time|must(?:n['’]?t)?|(?:do not|don['’]?t)(?! (?:know|think|see|understand|have|remember|mind|worry|get|you)\b)|should(?: not|n['’]?t)|(?:only|stop|avoid|without) (?:use |using |any |a |an |the )?\w+|make sure|on (?:every|all|each) (?:page|screen|file)s?|not allowed|no longer)\b/i;
const ROMAN = /\b(?:hamesha|kabhi (?:bhi )?(?:nahi|nahin|nhi|mat|na)|mat (?:kar|karo|karna|use|lagao|lagana|banao|banana|likho|likhna|daal|dalo|rakho|rakhna)\w*|(?:ab|aage|aaj) se|sirf|zaroor|(?:nahi|nahin|nhi) (?:chahiye|karna|hona)|nunca|siempre|no (?:uses|usar)|a partir de ahora|niemals|immer|ab (?:jetzt|sofort)|nicht (?:verwenden|benutzen)|jamais|toujours|désormais|sempre)(?![\p{L}\p{N}])/iu;
const SCRIPT = /हमेशा|कभी (?:भी )?(?:नहीं|मत|न)|(?:^|\s)मत(?:\s|$|[।,.!])|(?:अब|आगे|आज) से|सिर्फ|केवल|ज़रूर|जरूर|नहीं (?:चाहिए|करना|होना)|ہمیشہ|کبھی (?:بھی )?(?:نہیں|مت|نہ)|(?:اب|آج) سے|آئندہ|صرف|(?:^|\s)مت(?:\s|$)|نہیں چاہی|دائما|دائمًا|أبدا|أبدًا|لا تستخدم/u;

/** The longest one sentence may be; past that it is a pasted text, not a rule. */
const LONGEST = 400;

export const isRule = (text: string): boolean => ENGLISH.test(text) || ROMAN.test(text) || SCRIPT.test(text);

/** The sentences of a message that set a rule. Code and quoted material set none, and neither does a question. */
export function rulesIn(text: string): string[] {
  return text.slice(0, 40_000).replace(/```[\s\S]*?(?:```|$)/g, '\n').replace(/^[^\S\n]*>.*$/gm, '')
    .split(/\n+|(?<=[.!?।۔؟])\s+/)
    .map((sentence) => sentence.replace(/^[\s\-*•\d.)]+/, '').trim())
    .filter((sentence) => sentence.length > 5 && sentence.length <= LONGEST && !/[?؟]$/.test(sentence) && isRule(sentence));
}

/** The rules of several messages, each once, in the order given; the newest are kept when there is not room for all. */
export function standingRules(messages: readonly string[], room = 4_000): string[] {
  const all = new Map<string, string>();
  for (const rule of messages.flatMap(rulesIn)) { const key = rule.toLowerCase().replace(/\s+/g, ' '); all.delete(key); all.set(key, rule); }
  const kept: string[] = [];
  let used = 0;
  for (const rule of [...all.values()].reverse()) { if (used + rule.length > room) break; used += rule.length; kept.unshift(rule); }
  return kept;
}

export const RULES_NOTE = 'What the person asked for that holds until they say otherwise, in their own words (a later message wins over an earlier one):';
