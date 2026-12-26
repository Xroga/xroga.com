/**
 * Incremental decoder for an OpenAI-compatible streaming chat completion (the configured provider route's wire format).
 * It accumulates tool-call fragments per provider index and reports a call the moment its arguments are COMPLETE valid JSON, so an
 * independent call can start while the rest of the response is still arriving. A JSON object that parses is closed: no further characters
 * can extend it, so an early parse is never a partial call. Incomplete or malformed arguments are never reported as ready.
 * reasoning_content is kept for protocol continuity (the next request must echo it) and is never returned through a log-safe field.
 */
export interface ReadyToolCall { index: number; id: string; name: string; arguments: Record<string, unknown>; raw: string }
export interface StreamEnd { finishReason: string | null; content: string; reasoningContent: string; calls: Array<{ index: number; id: string; name: string; raw: string; valid: boolean }> }

export class ToolCallStream {
  private decoder = new TextDecoder('utf-8');
  private pending = '';
  private calls = new Map<number, { id: string; name: string; raw: string; done: boolean }>();
  private content = '';
  private reasoning = '';
  private finish: string | null = null;
  private ended = false;
  private seen = new Set<string>();
  constructor(private readonly onReady: (call: ReadyToolCall) => void) {}

  /** Feed any slice of the byte stream: a slice may end inside a UTF-8 character, an SSE line or a JSON string. */
  push(chunk: Uint8Array | string): void {
    this.pending += typeof chunk === 'string' ? chunk : this.decoder.decode(chunk, { stream: true });
    let nl: number;
    while ((nl = this.pending.search(/\r?\n/)) >= 0) {
      const line = this.pending.slice(0, nl);
      this.pending = this.pending.slice(nl + (this.pending[nl] === '\r' ? 2 : 1));
      this.line(line);
    }
  }
  private line(line: string): void {
    if (!line.startsWith('data:')) return;
    const data = line.slice(5).trim();
    if (!data) return;
    if (data === '[DONE]') { this.ended = true; return; }
    let event: { choices?: Array<{ delta?: { content?: string; reasoning_content?: string; tool_calls?: Array<{ index?: number; id?: string; function?: { name?: string; arguments?: string } }> }; finish_reason?: string | null }> };
    try { event = JSON.parse(data); } catch { return; } // a malformed event is ignored; it can never become a call
    for (const choice of event.choices ?? []) {
      const d = choice.delta;
      if (d?.content) this.content += d.content;
      if (d?.reasoning_content) this.reasoning += d.reasoning_content;
      for (const t of d?.tool_calls ?? []) {
        const index = typeof t.index === 'number' ? t.index : 0;
        const c = this.calls.get(index) ?? { id: '', name: '', raw: '', done: false };
        if (t.id) c.id = t.id;
        if (t.function?.name) c.name += t.function.name;
        if (t.function?.arguments) c.raw += t.function.arguments;
        this.calls.set(index, c);
        this.tryReady(index, c);
      }
      if (choice.finish_reason) this.finish = choice.finish_reason;
    }
  }
  private tryReady(index: number, c: { id: string; name: string; raw: string; done: boolean }): void {
    if (c.done || !c.id || !c.name) return;
    const raw = c.raw.trim() === '' ? '' : c.raw;
    if (raw === '') return; // arguments have not started: never run a call on empty arguments
    let value: unknown;
    try { value = JSON.parse(raw); } catch { return; }
    if (!value || typeof value !== 'object' || Array.isArray(value)) return;
    if (this.seen.has(c.id)) return; // a replayed fragment never dispatches the same call twice
    c.done = true; this.seen.add(c.id);
    this.onReady({ index, id: c.id, name: c.name, arguments: value as Record<string, unknown>, raw });
  }
  /** Call when the stream closes (or is cut). Reports everything that arrived, including calls that never became valid. */
  end(): StreamEnd {
    this.push(this.decoder.decode());
    if (this.pending.trim()) { this.line(this.pending); this.pending = ''; }
    return { finishReason: this.finish, content: this.content, reasoningContent: this.reasoning,
      calls: [...this.calls.entries()].sort((a, b) => a[0] - b[0]).map(([index, c]) => {
        let valid = false; try { const v = JSON.parse(c.raw); valid = !!v && typeof v === 'object' && !Array.isArray(v); } catch { /* invalid */ }
        return { index, id: c.id, name: c.name, raw: c.raw, valid };
      }) };
  }
  get streamEnded(): boolean { return this.ended; }
}
