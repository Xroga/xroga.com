/** What the model cannot know by itself: today's date, and the script the question is mostly written in. */
const SCRIPTS = ['Devanagari', 'Arabic', 'Bengali', 'Gurmukhi', 'Gujarati', 'Tamil', 'Telugu', 'Kannada', 'Malayalam',
  'Sinhala', 'Thai', 'Lao', 'Myanmar', 'Khmer', 'Georgian', 'Armenian', 'Ethiopic', 'Hebrew', 'Greek', 'Cyrillic', 'Hangul',
  'Hiragana', 'Katakana', 'Han'] as const;
const MATCHERS = SCRIPTS.map(name => [name, new RegExp(`\\p{Script=${name}}`, 'gu')] as const);
/** Technical words are often typed in English inside another language, so under half is enough. */
const SHARE = 0.3;

export const todayRule = (now: Date = new Date()) =>
  `Today's date is ${now.toISOString().slice(0, 10)}. Treat older figures as older, and prefer the newest available.`;

export function scriptRule(message: string): string {
  // Only the words the person typed now count, not remembered conversation wrapped around them.
  const typed = (message.split(/\[Current message\]\s*/i).pop() ?? message).slice(0, 4_000);
  const letters = typed.match(/\p{L}/gu)?.length ?? 0;
  const found = MATCHERS.map(([name, matcher]) => [name, typed.match(matcher)?.length ?? 0] as const)
    .sort((a, b) => b[1] - a[1])[0]!;
  if (found[1] < 8 || found[1] / Math.max(letters, 1) < SHARE) return '';
  return `The question is written mainly in ${found[0]} script, with any English words mixed in. Write your whole answer in that same language and script, unless the person asks for another language. Only names, code and text to be handed to someone else may stay in the language they need.`;
}
