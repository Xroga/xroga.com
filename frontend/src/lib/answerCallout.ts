/**
 * A passage that opens with a warning or a note label is shown as one, whatever the answer is about.
 * This reads only the leading label the writer chose; it never changes the words.
 */
export type CalloutTone = 'danger' | 'note';

const LABEL = /^[\s*_>\u26A0\uFE0F\u{1F6A8}\u{1F4A1}]*([\p{L}][\p{L}\p{M} ]{1,24}?)\s*[*_]*\s*[:：!]/u;
const DANGER = new Set(['warning', 'danger', 'caution', 'urgent', 'safety warning', 'emergency', 'चेतावनी', 'सावधानी', 'خبردار', 'انتباہ']);
const NOTE = new Set(['note', 'tip', 'pro tip', 'key takeaway', 'takeaway', 'important', 'good to know', 'नोट', 'सुझाव', 'نوٹ']);

export function calloutTone(text: string): CalloutTone | undefined {
  const label = LABEL.exec(text.slice(0, 80))?.[1]?.trim().toLowerCase();
  if (!label) return undefined;
  return DANGER.has(label) ? 'danger' : NOTE.has(label) ? 'note' : undefined;
}

type TextNode = { value?: unknown; children?: unknown };

/** The words of a parsed Markdown node. */
export function nodeText(node: unknown): string {
  const item = node as TextNode | undefined;
  if (typeof item?.value === 'string') return item.value;
  return Array.isArray(item?.children) ? item.children.map(nodeText).join('') : '';
}

const TITLE_LINE = /^([ \t]*(?:(?:\d{1,3}\.|[-*+])[ \t]+)?\*\*[^\n*]+\*\*)[ \t]*\n(?=[ \t]*(?![-*+>#|]|\d{1,3}\.[ \t])[\p{L}\p{N}"'“(])/gmu;

/**
 * A bold line followed directly by its explanation is a title and its text. Markdown would run them
 * together into one sentence, so the line break the writer made is kept. Code is left untouched.
 */
export function keepTitleLines(markdown: string): string {
  return markdown.split(/(^[ \t]*(?:```|~~~)[^\n]*\n[\s\S]*?(?:^[ \t]*(?:```|~~~)[ \t]*$|(?![\s\S])))/m)
    .map((part, index) => (index % 2 ? part : part.replace(TITLE_LINE, '$1  \n')))
    .join('');
}
