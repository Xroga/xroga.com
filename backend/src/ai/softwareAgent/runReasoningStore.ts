/**
 * Provider `reasoning_content` that must travel back with an assistant tool call (DeepSeek thinking mode refuses the
 * next request with a 400 otherwise).
 *
 * Entries belong to one run and are keyed by run id + tool-call id, so two runs that receive the same provider id
 * never see each other's text. There is no entry count: a run's entries live until the run ends (`evict`), and what a
 * resumed run needs is exported into the run's durable checkpoint (`snapshot`) and restored with `hydrate`.
 * The text is never logged or shown.
 */
export class RunReasoningStore {
  private readonly runs = new Map<string, Map<string, string>>();

  keep(runId: string, toolCallIds: Iterable<string>, reasoning: string): void {
    if (!runId || !reasoning) return;
    let run = this.runs.get(runId);
    for (const id of toolCallIds) {
      if (!id) continue;
      if (!run) { run = new Map(); this.runs.set(runId, run); }
      run.set(id, reasoning);
    }
  }

  find(runId: string, toolCalls: readonly { id: string }[]): string | undefined {
    const run = this.runs.get(runId);
    if (!run) return undefined;
    for (const call of toolCalls) {
      const found = run.get(call.id);
      if (found) return found;
    }
    return undefined;
  }

  /** What a resumed run needs, or undefined when nothing was kept. */
  snapshot(runId: string): Record<string, string> | undefined {
    const run = this.runs.get(runId);
    return run?.size ? Object.fromEntries(run) : undefined;
  }

  /** Restores a durable snapshot. Anything that is not a string-to-string record is ignored (degrades to "nothing kept"). */
  hydrate(runId: string, saved: unknown): void {
    if (!runId || !saved || typeof saved !== 'object' || Array.isArray(saved)) return;
    for (const [id, text] of Object.entries(saved as Record<string, unknown>)) {
      if (typeof text === 'string') this.keep(runId, [id], text);
    }
  }

  /** Called when the run is over (its durable checkpoint, not this memory, carries any later resume). */
  evict(runId: string): void {
    this.runs.delete(runId);
  }

  has(runId: string): boolean {
    return this.runs.has(runId);
  }
}

export const runReasoningStore = new RunReasoningStore();

/**
 * Rewrites assistant tool-call rounds that have no `reasoning_content` as plain text, so a provider that insists on
 * the reasoning is never asked for what was lost. The tool calls and their results stay in the conversation as text;
 * only the structured form is dropped. Used for one retry, never repeatedly.
 */
export function flattenUnreasonedToolRounds<M extends { role: string; content?: unknown; tool_calls?: unknown; tool_call_id?: string; reasoning_content?: unknown }>(messages: readonly M[]): M[] {
  const flattened = new Set<string>();
  const out: M[] = [];
  for (const message of messages) {
    if (message.role === 'assistant' && Array.isArray(message.tool_calls) && message.tool_calls.length && !message.reasoning_content) {
      const calls = message.tool_calls as Array<{ id: string; function?: { name?: string; arguments?: string } }>;
      for (const call of calls) flattened.add(call.id);
      const described = calls.map((call) => `Called ${call.function?.name ?? 'tool'}(${call.function?.arguments ?? ''}) [${call.id}]`).join('\n');
      out.push({ role: 'assistant', content: [typeof message.content === 'string' ? message.content : '', described].filter(Boolean).join('\n') } as unknown as M);
      continue;
    }
    if (message.role === 'tool' && message.tool_call_id && flattened.has(message.tool_call_id)) {
      out.push({ role: 'user', content: `Result of ${message.tool_call_id}:\n${typeof message.content === 'string' ? message.content : JSON.stringify(message.content)}` } as unknown as M);
      continue;
    }
    out.push(message);
  }
  return out;
}
