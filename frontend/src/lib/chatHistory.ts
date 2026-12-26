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

const UNANSWERED = '[Xroga note: this message was not answered yet; the person wrote the next one first.]';

/** Where a stopped reply ended and what it had done, so that "continue" goes on from there and does nothing twice. */
function stoppedNote(message: ChatHistoryMessage): string {
  const done = [...new Set((message.executionActivity ?? []).filter((step) => step.status === 'complete' && !step.note)
    .map((step) => [step.label, step.detail].filter(Boolean).join(': ').trim()).filter(Boolean))];
  return `[Xroga note: this reply was stopped here, so it is not finished.${done.length
    ? ` Already done before the stop:\n${done.map((step) => `- ${step}`).join('\n')}\nA step that was running at the stop may or may not have happened: check it before doing it again.` : ''}]`;
}

const BUILD_MARK = /```xroga-build\s*([^\s`]*)\s*```/g;
/**
 * A build stands in the chat as a mark with its number. The model is told in words what was built: shown the bare mark, it
 * copied it as its answer to the next request, and the person got the earlier build again (live, 2026-12-25).
 */
const buildsInWords = (content: string, describe?: (id: string) => string | undefined) =>
  content.replace(BUILD_MARK, (_all, id: string) => `[Xroga note: ${describe?.(id) ?? 'Xroga built something here with its builder'}]`);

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
    const content = buildsInWords(message.content?.trim() ?? '', describeBuild);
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
