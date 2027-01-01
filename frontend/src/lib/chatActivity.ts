/**
 * What each chat is doing, for the list of chats: how many commands are running in it and how the last one ended.
 * Work goes on when its chat is left, so the list is where a person sees it. Kept in this browser.
 */
export type Ending = 'done' | 'failed' | 'stopped';
/** A build runs in this browser, a task is driven by this page, an answer may be finished by the server. */
export type JobKind = 'build' | 'task' | 'answer' | 'side';
export interface Job { kind: JobKind; at: number; /** Its chat was left, or the page was reloaded: ask the server. */ away?: boolean }
export interface ChatState { jobs: Record<string, Job>; ended?: Ending }
export interface ChatMarks { running: number; ended?: Ending }

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const KEY = 'xroga_chat_activity';
/** An answer or a task that has said nothing for this long is over; a build says so itself. */
export const ANSWER_LASTS_MS = 15 * 60_000;
const MOST_CHATS = 60;

export function createChatActivity(storage: () => Store | undefined, now: () => number = Date.now) {
  let chats: Record<string, ChatState> | undefined;
  const listeners = new Set<() => void>();
  const read = (): Record<string, ChatState> => {
    try { const value = JSON.parse(storage()?.getItem(KEY) ?? '{}') as unknown; return value && typeof value === 'object' ? value as Record<string, ChatState> : {}; } catch { return {}; }
  };
  const load = () => {
    if (chats) return chats;
    chats = read();
    // What was running when the page last closed: a server answer is asked about, the rest was lost with the page.
    for (const chat of Object.values(chats)) for (const [id, job] of Object.entries(chat.jobs)) {
      if (job.kind === 'answer') job.away = true;
      else if (job.kind !== 'build') delete chat.jobs[id];
    }
    return chats;
  };
  const save = () => {
    const kept = Object.entries(load()).filter(([, chat]) => chat.ended || Object.keys(chat.jobs).length).slice(-MOST_CHATS);
    chats = Object.fromEntries(kept);
    try { storage()?.setItem(KEY, JSON.stringify(chats)); } catch { /* a full or closed storage only loses the marks */ }
    listeners.forEach((tell) => tell());
  };
  const over = (job: Job) => job.kind !== 'build' && now() - job.at > ANSWER_LASTS_MS;
  return {
    began(chat: string, id: string, kind: JobKind) {
      if (!chat || !id) return;
      const state = load()[chat] ?? { jobs: {} };
      delete load()[chat];
      load()[chat] = { jobs: { ...state.jobs, [id]: { kind, at: now() } } };
      save();
    },
    /** One command is over. With others still running in the chat, it keeps running. */
    ended(chat: string, id: string, how: Ending, unseen = true) {
      const state = load()[chat];
      if (!state?.jobs[id]) return;
      delete state.jobs[id];
      if (unseen && !Object.keys(state.jobs).length) state.ended = how;
      save();
    },
    away(chat: string, id: string) {
      const job = load()[chat]?.jobs[id];
      if (job && !job.away) { job.away = true; save(); }
    },
    /** The person is looking at the chat, so its ending has been seen. */
    seen(chat: string) {
      const state = load()[chat];
      if (state?.ended) { delete state.ended; save(); }
    },
    marks(): Map<string, ChatMarks> {
      return new Map(Object.entries(load()).map(([chat, state]) => {
        const running = Object.values(state.jobs).filter((job) => !over(job)).length;
        return [chat, { running, ...(running || !state.ended ? {} : { ended: state.ended }) }];
      }));
    },
    jobs(): Array<{ chat: string; id: string; job: Job }> {
      return Object.entries(load()).flatMap(([chat, state]) => Object.entries(state.jobs).map(([id, job]) => ({ chat, id, job })));
    },
    /** Another tab changed the record. */
    reread() { const mine = chats; chats = read(); if (JSON.stringify(mine) !== JSON.stringify(chats)) listeners.forEach((tell) => tell()); },
    subscribe(tell: () => void) { listeners.add(tell); return () => { listeners.delete(tell); }; },
  };
}

export const chatActivity = createChatActivity(() => (typeof localStorage === 'undefined' ? undefined : localStorage));
