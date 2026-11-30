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

const later = new RegExp(`^([^\\x60]*?\\S[ \\t]+)\\{\\s*([a-z][a-z0-9-]{1,40})[\\s,]+(${ANSWER_TONES.join('|')})\\s*\\}([\\s\\S]*)$`);

/** A mark written after words. It needs its colour, so placeholders such as "{user}" stay as written. */
export function splitLaterMark(text: string): { before: string; icon: string; tone: AnswerTone; after: string } | null {
  const found = later.exec(text);
  return found ? { before: found[1]!, icon: found[2]!, tone: found[3] as AnswerTone, after: found[4]! } : null;
}

const laterAnywhere = new RegExp(`[ \\t]+\\{\\s*[a-z][a-z0-9-]{1,40}[\\s,]+(?:${ANSWER_TONES.join('|')})\\s*\\}`, 'g');

/** A paragraph that opens with a bold name and goes on: one item of several, shown as a point. */
export const leadParagraph = (text: string): boolean => /^\s*(?:\{[a-z0-9 -]+\}\s*)?\*\*[^*\n]{2,90}\*\*(?![\s:]*$)/.test(text);

/** "Day 1: Old City" or "Week 2-3: Launch": one word and a number before a colon, in any script, shown as a badge.
 * Names written with capitals inside, such as product names, are not periods. */
export function periodLead(text: string): { badge: string; rest: string } | null {
  const found = /^\s*((?!\p{L}*\p{Ll}\p{Lu})\p{L}[\p{L}\p{M}]{0,11}\.?\s?\d{1,3}(?:\s?(?:-|\u2013|to|&)\s?\d{1,3})?)\s*(?::\s*|\u00b7\s*|$)([\s\S]*)$/u.exec(text);
  return found && /:|\u00b7/.test(text) ? { badge: found[1]!, rest: found[2]!.trim() } : null;
}

/** "{=Beginner}" or "{=High risk red}": any short value the answer sets apart, on any subject, shown as a badge. */
export const BADGE = new RegExp(`\\{=\\s*([^{}=|\\x60\\n]{1,48}?)(?:\\s+(${ANSWER_TONES.join('|')}))?\\s*\\}`, 'g');

export function splitBadges(text: string): Array<string | { badge: string; tone?: AnswerTone }> {
  const out: Array<string | { badge: string; tone?: AnswerTone }> = [];
  let from = 0;
  for (const found of text.matchAll(BADGE)) {
    if (found.index > from) out.push(text.slice(from, found.index));
    out.push({ badge: found[1]!, ...(found[2] ? { tone: found[2] as AnswerTone } : {}) });
    from = found.index + found[0].length;
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}

/** The words of a drawn block without any written mark left inside them, wherever it stands. */
export function plainOfMarks(text: string): string {
  if (!text.includes('{')) return text;
  return text.replace(BADGE, '$1')
    .replace(new RegExp(`\\{\\s*(?:(?:[a-z][a-z0-9-]{1,40}[\\s,]+)?(?:${ANSWER_TONES.join('|')})|[a-z]+(?:-[a-z0-9]+)+)\\s*\\}[ \\t]*`, 'g'), '').trim();
}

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
    return fence && literal ? line : line.replace(BADGE, '$1').replace(accentAnywhere, '$1').replace(markInLine, '$1').replace(laterAnywhere, '');
  }).join('\n');
}
