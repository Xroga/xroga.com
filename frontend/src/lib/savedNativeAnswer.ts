/**
 * A chat saved on the server keeps only the answer's text. When that text uses the Workspace's own marks, it must be
 * drawn by the same renderer that drew it live, or the reader sees the notation itself.
 */
const FENCE = /(```[\s\S]*?(?:```|$))/;
const MARK = /(?:^|\n)[ \t]{0,3}(?:#{1,4}[ \t]+|[-*][ \t]+|\d+\.[ \t]+|\|[ \t]*)?\{(?:icon-[a-z0-9-]+|tag|check|=)[a-z0-9 =-]*[^{}\n]{0,48}\}/i;
const BLOCK = /(?:^|\n)[ \t]{0,8}```(?:cards|pictures|places|videos|stats|bars|timeline|checklist|progress|flow|calculator|chart)\b/i;

export function usesWorkspaceMarks(text: string): boolean {
  return BLOCK.test(text) || MARK.test(text.split(FENCE).filter((_, index) => index % 2 === 0).join('\n'));
}

/** Numbered source marks mean nothing once their sources are gone, so they are not shown. Code is left as written. */
export function withoutOrphanCitations(text: string): string {
  return text.split(FENCE).map((part, index) => index % 2 ? part : part.replace(/[ \t]+(?:\[\d{1,3}\])+(?=[ \t]*(?:[.,;:!?|)]|$))/gm, '')).join('');
}
