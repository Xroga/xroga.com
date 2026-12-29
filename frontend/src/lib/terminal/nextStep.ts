/**
 * The one next step an answer offers, on its own line "Next step: ...". Only the newest answer's offer is shown: once the
 * person has written again, the earlier one is out of date.
 */
export function nextStepOf(messages: ReadonlyArray<{ role: string; content?: string }>): string {
  const last = messages[messages.length - 1];
  if (!last || last.role !== 'assistant') return '';
  const line = /^[ \t]*(?:\*\*)?Next step:(?:\*\*)?[ \t]*(.+)$/im.exec(last.content ?? '');
  return line ? line[1]!.replace(/\*\*/g, '').trim().slice(0, 300) : '';
}
