/**
 * The plan a build shows is written by the model in the same reply that writes the files, as a `PLAN:` list ahead of
 * everything else. No call is spent on it. It is read here for the person's card and removed from the words that are
 * shown as the answer, so it is never printed twice.
 */
const BLOCK = /^[ \t\r\n]*PLAN:[ \t]*\r?\n((?:[ \t]*[-*•][ \t]+[^\r\n]+\r?\n?){1,8})/;

const clean = (line: string) => line.replace(/^[ \t]*[-*•][ \t]+/, '').replace(/\s+/g, ' ').trim().replace(/[*`_]/g, '');

/** The steps once the list is complete (a line after it has started), else none. */
export function planFrom(text: string): string[] {
  const match = BLOCK.exec(text);
  if (!match) return [];
  const rest = text.slice(match[0].length);
  if (!rest.trim()) return [];
  const steps = match[1]!.split(/\r?\n/).map(clean).filter(Boolean).map((step) => (step.length > 110 ? step.slice(0, 109).trimEnd() + '…' : step));
  return steps.length >= 2 ? [...new Set(steps)].slice(0, 6) : [];
}

export const withoutPlan = (text: string): string => text.replace(BLOCK, '').trimStart();
