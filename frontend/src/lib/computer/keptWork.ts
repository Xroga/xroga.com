import type { ChatMessage } from '@/context/TerminalChatContext';
import { LEFT } from '@/lib/chatRunControl';

/**
 * Work on the computer that goes on when its chat is left. An ordinary answer is finished by the server after the browser
 * lets go; a task on the person's own computer is driven by this page, so opening another chat used to end it halfway
 * (live, 2026-12-24). The work keeps what it would have shown, and shows it again when its chat is opened.
 */
export interface Screen {
  event(name: string, payload: Record<string, unknown>): void;
  thought(text: string): void;
  content(text: string): void;
  /** The work ended while this screen showed it, first the ending and then what it leaves in the conversation. */
  ended?(stopped: boolean): void;
  settled?(reply: ChatMessage, conversation: ChatMessage[]): void;
}
type Frame = [name: string, payload: Record<string, unknown>];

const going = new Map<string, KeptWork>();
/** The work still going on in a chat. */
export const workIn = (sessionId: string): KeptWork | undefined => going.get(sessionId);
/** Another account is signed in, or nobody: nothing goes on for the one before. */
export function stopKeptWork(): void { for (const work of [...going.values()]) work.stop(); }

export class KeptWork {
  readonly startedAt = Date.now();
  readonly frames: Frame[] = [];
  text = '';
  /** Its chat was left at least once, so the message that asked for it no longer waits for the answer. */
  wasLeft = false;
  /** It has started acting, so more words from the person belong to it. */
  taking = false;
  private added: string[] = [];
  private readonly seen = new Set<string>();
  private finish: () => void = () => undefined;
  /** Settles when the work is over. */
  readonly done = new Promise<void>(resolve => { this.finish = resolve; });
  private saying = '';
  private screen?: Screen;
  private readonly own = new AbortController();
  private readonly leaving: Promise<never>;
  private leave: (reason: unknown) => void = () => undefined;

  constructor(readonly sessionId: string, readonly assistantId: string, chat: AbortSignal, screen: Screen, private readonly stays = true) {
    this.leaving = new Promise<never>((_, reject) => { this.leave = reject; });
    this.leaving.catch(() => undefined);
    going.set(sessionId, this);
    this.show(screen, chat);
  }
  /** Ends the work itself, not only what is shown of it. */
  get signal(): AbortSignal { return this.own.signal; }
  get shown(): boolean { return Boolean(this.screen); }

  /** Shows the work in its open chat until that chat is left (it goes on) or the person presses Stop (it ends). */
  show(screen: Screen, chat: AbortSignal): void {
    this.screen = screen;
    if (this.wasLeft) {
      for (const [name, payload] of this.frames) screen.event(name, payload);
      if (this.saying) screen.thought(this.saying);
      if (this.text) screen.content(this.text);
    }
    const gone = () => {
      if (chat.reason !== LEFT || !this.stays) { this.stop(chat.reason); return; }
      this.wasLeft = true;
      if (this.screen === screen) this.screen = undefined;
      this.leave(LEFT);
    };
    if (chat.aborted) gone(); else chat.addEventListener('abort', gone, { once: true });
  }
  /** More words for the running task. False when it already has these. */
  add(words: string): boolean {
    const same = words.replace(/\s+/g, ' ').trim().toLowerCase();
    if (!same || this.seen.has(same)) return false;
    this.seen.add(same);
    this.added.push(words);
    this.every.push(words);
    return true;
  }
  takeAdded(): string[] { return this.added.splice(0); }
  private readonly every: string[] = [];
  /** Everything added, read or not: for a task that hands the message back. */
  allAdded(): string[] { this.added.length = 0; return this.every.splice(0); }
  hasAdded(): boolean { return this.added.length > 0; }
  stop(reason?: unknown): void { this.own.abort(reason); }
  /** The work is over; the chat no longer has any going on. */
  end(): void {
    if (going.get(this.sessionId) === this) going.delete(this.sessionId);
    this.finish();
  }

  event(name: string, payload: Record<string, unknown>): void { this.frames.push([name, payload]); this.screen?.event(name, payload); }
  thought(text: string): void { this.saying = text; this.screen?.thought(text); }
  content(text: string): void { this.text = text; this.screen?.content(text); }

  /** Told to the screen that shows it now: the one that started it may be gone, when another section was opened meanwhile. */
  ended(stopped: boolean): void { this.screen?.ended?.(stopped); }
  settled(reply: ChatMessage, conversation: ChatMessage[]): void { this.screen?.settled?.(reply, conversation); }

  /** The result, for as long as the chat that asked is open. Leaving it ends the wait and not the work. */
  whileOpen<T>(run: Promise<T>): Promise<T> { return Promise.race([run, this.leaving]); }
}

/** The conversation with this work's reply in its place, added when the saved copy never had it. */
export function withReply<M extends { id: string }>(messages: M[], reply: M): M[] {
  return messages.some(message => message.id === reply.id)
    ? messages.map(message => (message.id === reply.id ? { ...message, ...reply } : message))
    : [...messages, reply];
}
