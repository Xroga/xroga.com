/** What the model cannot know by itself: today's date, and the script the question is mostly written in. */
const SCRIPTS = ['Devanagari', 'Arabic', 'Bengali', 'Gurmukhi', 'Gujarati', 'Tamil', 'Telugu', 'Kannada', 'Malayalam',
  'Sinhala', 'Thai', 'Lao', 'Myanmar', 'Khmer', 'Georgian', 'Armenian', 'Ethiopic', 'Hebrew', 'Greek', 'Cyrillic', 'Hangul',
  'Hiragana', 'Katakana', 'Han'] as const;
const MATCHERS = SCRIPTS.map(name => [name, new RegExp(`\\p{Script=${name}}`, 'gu')] as const);
/** Technical words are often typed in English inside another language, so under half is enough. */
const SHARE = 0.3;

export const todayRule = (now: Date = new Date()) =>
  `Today's date is ${now.toISOString().slice(0, 10)}. Treat older figures as older, and prefer the newest available.`;

/** Languages people ask for by name, with the ways the name is often written in other scripts. */
const LANGUAGES: ReadonlyArray<readonly [string, string]> = [
  ['English', 'english|इंग्लिश|इंगलिश|अंग्रेज़ी|अंग्रेजी|انگلش|انگریزی|الإنجليزية|الانجليزية'], ['Urdu', 'urdu|उर्दू|اردو'], ['Hindi', 'hindi|हिंदी|हिन्दी|ہندی'],
  ['Arabic', 'arabic|अरबी|عربی|العربية'], ['Spanish', 'spanish|español|espanol'], ['French', 'french|français|francais'], ['German', 'german|deutsch'],
  ['Portuguese', 'portuguese|português|portugues'], ['Italian', 'italian|italiano'], ['Turkish', 'turkish|türkçe|turkce'], ['Chinese', 'chinese|mandarin|中文'],
  ['Japanese', 'japanese|日本語'], ['Korean', 'korean|한국어'], ['Russian', 'russian|русск(?:ий|ом)'], ['Bengali', 'bengali|bangla|বাংলা'],
  ['Punjabi', 'punjabi|پنجابی|ਪੰਜਾਬੀ'], ['Indonesian', 'indonesian|bahasa indonesia'], ['Persian', 'persian|farsi|فارسی'], ['Pashto', 'pashto|پښتو'],
];

/**
 * The language the person asked to be answered in, wherever in the message they asked. Only a request about the
 * reply counts, so asking for an email or a translation in some language does not change the whole answer.
 */
export function requestedLanguage(message: string): string | undefined {
  let found: { name: string; at: number } | undefined;
  for (const [name, written] of LANGUAGES) {
    const asks = new RegExp([
      `\\b(?:speak|talk|reply|answer|respond)(?:\\s+(?:to\\s+)?me)?(?:\\s+(?:only|back|please|always))?\\s+in\\s+(?:${written})(?![\\p{L}])`,
      `(?:^|[.!?\\n]\\s*)(?:please\\s+)?in\\s+(?:${written})(?:\\s+(?:please|only))\\b`,
      `(?:स्पीक|रिप्लाई|आंसर|رپلائی|سپیک)\\s+(?:इन|ان)\\s+(?:${written})`,
      `(?:${written})\\s+(?:में|मे|میں|mein|me)\\s+(?:बोल|जवाब|बात|रिप्लाई|بول|جواب|بات|bolo|bol|jawab|jawaab|baat|reply)`,
    ].join('|'), 'iu').exec(message);
    // The latest request in the message wins.
    if (asks && (!found || asks.index >= found.at)) found = { name, at: asks.index };
  }
  return found?.name;
}

/**
 * An explicit language request is a setting of the whole conversation: it holds until the person asks for another.
 * Their own earlier messages are checked newest first; the assistant's words never set it.
 */
export function standingLanguage(typed: string, history: ReadonlyArray<{ role: string; content: string }> = []): string | undefined {
  const now = requestedLanguage(typed);
  if (now) return now;
  for (let index = history.length - 1; index >= 0; index--) {
    const entry = history[index]!;
    if (entry.role !== 'user') continue;
    const before = requestedLanguage((entry.content.split(/\[Current message\]\s*/i).pop() ?? entry.content).slice(0, 4_000));
    if (before) return before;
  }
  return undefined;
}

export function scriptRule(message: string, history: ReadonlyArray<{ role: string; content: string }> = []): string {
  // Only the words the person typed now count, not remembered conversation wrapped around them.
  const typed = (message.split(/\[Current message\]\s*/i).pop() ?? message).slice(0, 4_000);
  const asked = standingLanguage(typed, history);
  if (asked) return `The person asked to be answered in ${asked}, and that holds for the whole conversation until they ask for another language, whatever language or script their messages are written in. Write your whole answer in ${asked}, including headings, tables, captions and card text. Only names, code and text to be handed to someone else may stay in the language they need. When they ask for some text in a language written in Latin letters (for example Roman Urdu or Hinglish), write that text in Latin letters, never in the language's own script.`;
  const letters = typed.match(/\p{L}/gu)?.length ?? 0;
  const found = MATCHERS.map(([name, matcher]) => [name, typed.match(matcher)?.length ?? 0] as const)
    .sort((a, b) => b[1] - a[1])[0]!;
  if (found[1] < 8 || found[1] / Math.max(letters, 1) < SHARE) return '';
  return `The question is written mainly in ${found[0]} script, with any English words mixed in. Write your whole answer in that same language and script, unless the person asks for another language. Only names, code and text to be handed to someone else may stay in the language they need.`;
}
