export interface ChatHistoryMessage {
  role: string;
  content?: string;
  /** The person pressed Stop on this reply, or the connection to it was lost. */
  stopped?: boolean;
  /** The recorded steps of this reply; the finished ones are told to the model when the reply was stopped. */
  executionActivity?: ReadonlyArray<{ label: string; detail?: string; status: string; note?: boolean }>;
}

export interface CompletedChatHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

/** The mark that puts a build into a chat. Only the page writes it. */
const BUILD_MARK = /```xroga-build\s*([^\s`]*)\s*```/g;
/** A reply the model wrote never carries that mark: copied from an earlier turn, it showed an old build as the answer to a new request. */
export const withoutBuildMarks = (text: string): string => text.replace(BUILD_MARK, '').replace(/\n{3,}/g, '\n\n').trim();
/** The same turns for the model, with each build said in words instead of its mark. */
export const buildsInWords = <T extends { content: string }>(turns: readonly T[], built?: (id: string) => string | undefined): T[] =>
  turns.map((turn) => (turn.content.includes('```xroga-build') ? { ...turn, content: turn.content.replace(BUILD_MARK, (_all, id: string) => `(${built?.(id) ?? 'Xroga built software here for that request; it is shown in the chat'})`).trim() } : turn));

const UNANSWERED = '[Xroga note: this message was not answered yet; the person wrote the next one first.]';

/** Where a stopped reply ended and what it had done, so that "continue" goes on from there and does nothing twice. */
function stoppedNote(message: ChatHistoryMessage): string {
  const done = [...new Set((message.executionActivity ?? []).filter((step) => step.status === 'complete' && !step.note)
    .map((step) => [step.label, step.detail].filter(Boolean).join(': ').trim()).filter(Boolean))];
  return `[Xroga note: this reply was stopped here, so it is not finished.${done.length
    ? ` Already done before the stop:\n${done.map((step) => `- ${step}`).join('\n')}\nA step that was running at the stop may or may not have happened: check it before doing it again.` : ''}]`;
}

/**
 * The conversation as the model reads it, always a question followed by its reply. A message that never got a reply stays
 * in it, said as such: leaving it out meant that the model did not know what the person had just asked for. The prompt
 * being sent now travels on its own, so it is left out when `current` names it.
 */
export function buildCompletedChatHistory(
  messages: ChatHistoryMessage[],
  limit = 200,
  current?: string,
  describeBuild?: (id: string) => string | undefined,
): CompletedChatHistoryTurn[] {
  const turns: CompletedChatHistoryTurn[] = [];
  let asked: string | null = null;
  const unanswered = () => {
    if (asked !== null) turns.push({ role: 'user', content: asked }, { role: 'assistant', content: UNANSWERED });
    asked = null;
  };

  for (const message of messages) {
    const content = buildsInWords([{ content: message.content?.trim() ?? '' }], describeBuild)[0]!.content;
    if (message.role === 'user') {
      if (!content) continue;
      unanswered();
      asked = content;
    } else if (message.role === 'assistant' && asked !== null && (content || message.stopped)) {
      turns.push({ role: 'user', content: asked },
        { role: 'assistant', content: message.stopped ? [content, stoppedNote(message)].filter(Boolean).join('\n\n') : content });
      asked = null;
    }
  }
  // The last message without a reply is either the one being sent now or one that was interrupted.
  if (current !== undefined && asked !== null && asked !== current.trim()) unanswered();

  return turns.slice(-Math.max(0, limit));
}
