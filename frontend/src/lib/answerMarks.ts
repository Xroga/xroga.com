/** An icon the answer chose for a heading, step or card: "{rocket green} Title". The tone carries meaning. */
export const ANSWER_TONES = ['blue', 'green', 'orange', 'red', 'yellow', 'violet', 'teal', 'pink'] as const;
export type AnswerTone = (typeof ANSWER_TONES)[number];
export interface AnswerMark { icon?: string; tone?: AnswerTone }

const mark = new RegExp(`^\\{\\s*([a-z][a-z0-9-]{1,40})(?:[\\s,]+(${ANSWER_TONES.join('|')}))?\\s*\\}\\s*`);

export function takeMark(text: string): AnswerMark & { text: string } {
  const found = mark.exec(text);
  if (!found || found[0].length === text.length) return { text };
  return { text: text.slice(found[0].length), icon: found[1], ...(found[2] ? { tone: found[2] as AnswerTone } : {}) };
}

const accent = new RegExp(`^\\s*\\{\\s*(${ANSWER_TONES.join('|')})\\s*\\}\\s*`);

/** A colour alone, "**{blue} Book early**", marks one of the few lines an answer wants noticed. */
export function takeAccent(text: string): { text: string; accent?: AnswerTone } {
  const found = accent.exec(text);
  return found ? { text: text.slice(found[0].length), accent: found[1] as AnswerTone } : { text };
}

const accentAnywhere = new RegExp(`(\\*\\*)\\{\\s*(?:${ANSWER_TONES.join('|')})\\s*\\}[ \\t]*|\\{\\s*(?:${ANSWER_TONES.join('|')})\\s*\\}[ \\t]*(?=\\*\\*)`, 'g');

const anywhere = `\\{\\s*[a-z][a-z0-9-]{1,40}(?:[\\s,]+(?:${ANSWER_TONES.join('|')}))?\\s*\\}[ \\t]*`;
// At the start of a line, heading, list item, table cell, side-by-side step or bold lead.
const markInLine = new RegExp(`(^[ \\t]*(?:#{1,6}[ \\t]+|(?:[-*]|\\d{1,3}[.)])[ \\t]+)?(?:\\*\\*)?|\\|{1,2}[ \\t]*(?:\\*\\*)?)${anywhere}(?=[^\\s*|])`, 'g');
const drawn = new Set(['flow', 'chart', 'stats', 'bars', 'cards', 'timeline', 'places', 'calculator']);

/** Icons are for the screen. Copied and downloaded answers keep only the words; code is left exactly as written. */
export function withoutAnswerMarks(text: string): string {
  let fence = '', literal = false;
  return text.split('\n').map(line => {
    const edge = /^[ \t]*(`{3,}|~{3,})[ \t]*([\w-]*)/.exec(line);
    if (edge && !fence) { fence = edge[1]!; literal = !drawn.has(edge[2]!.toLowerCase()); return line; }
    if (edge && edge[1]!.startsWith(fence) && !edge[2]) { fence = ''; return line; }
    return fence && literal ? line : line.replace(accentAnywhere, '$1').replace(markInLine, '$1');
  }).join('\n');
}
