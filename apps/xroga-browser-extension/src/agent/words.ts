const SEGMENTER = new Intl.Segmenter(undefined, { granularity: 'word' });
// Chinese and Japanese are written without spaces and often split into single characters, so they are matched by pairs.
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+/gu;

/** The words of a text in any language, lower-cased. Latin words under three letters are dropped as filler; in other
 * scripts two letters can already be a whole word. */
export function wordsIn(text: string): string[] {
  const out: string[] = [];
  const rest = text.toLowerCase().replace(/[-_]+/g, ' ').replace(UNSPACED, run => {
    for (let i = 0; i + 1 < run.length; i++) out.push(run.slice(i, i + 2));
    return ' ';
  });
  for (const part of SEGMENTER.segment(rest)) {
    if (part.isWordLike && part.segment.length >= (/^[a-z0-9']+$/.test(part.segment) ? 3 : 2)) out.push(part.segment);
  }
  return out;
}
