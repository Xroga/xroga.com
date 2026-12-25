/**
 * Which chat belongs to this browser tab. The last chat is remembered once for the whole browser, so a second tab used to open the
 * chat that was already open in the first one: two tabs then worked in one conversation, and each save erased what the other had
 * written. A reload still brings back the tab's own chat; a new tab starts with a chat of its own.
 */
const KEY = 'xroga-tab-chat';
const lockOf = (id: string) => `xroga-chat-open:${id}`;
type Locks = Pick<LockManager, 'request' | 'query'>;
const locksHere = (): Locks | undefined => (typeof navigator === 'undefined' ? undefined : navigator.locks);

export const ownChat = (): string | undefined => { try { return sessionStorage.getItem(KEY) || undefined; } catch { return undefined; } };
export const forgetOwnChat = (): void => { try { sessionStorage.removeItem(KEY); } catch { /* Storage is off: nothing was remembered. */ } };

let held: { id: string; drop: () => void } | undefined;
/** Says that this tab shows that chat, until it shows another one. */
export function showsChat(id: string, locks: Locks | undefined = locksHere()): void {
  try { sessionStorage.setItem(KEY, id); } catch { /* A reload then opens the last chat of the browser. */ }
  if (held?.id === id) return;
  held?.drop();
  let drop: () => void = () => undefined;
  const until = new Promise<void>((done) => { drop = done; });
  held = { id, drop };
  // Shared: a chat opened on purpose in two tabs is held by both.
  void locks?.request(lockOf(id), { mode: 'shared' }, () => until).catch(() => undefined);
}

/** Whether another tab of this browser shows that chat now. */
export async function openInAnotherTab(id: string, locks: Locks | undefined = locksHere()): Promise<boolean> {
  if (!locks) return false;
  const mine = held?.id === id ? 1 : 0;
  try { return ((await locks.query()).held?.filter((lock) => lock.name === lockOf(id)).length ?? 0) > mine; } catch { return false; }
}

/** The messages this tab has shown of each chat. One it never showed was written elsewhere; one it showed and no longer has was taken out here. */
const seen = new Map<string, Set<string>>();
export function sawMessages(chat: string, messages: ReadonlyArray<{ id?: string }>): void {
  const ids = seen.get(chat) ?? new Set<string>();
  for (const message of messages) if (message.id) ids.add(message.id);
  seen.set(chat, ids);
}

/** This tab's messages together with those that another tab or device wrote in the same chat, each after the message it followed. */
export function withMessagesFromElsewhere<T extends { id?: string }>(chat: string, mine: readonly T[], stored: unknown): T[] {
  if (!Array.isArray(stored) || !stored.length) return [...mine];
  const known = seen.get(chat), here = new Set(mine.map((message) => message.id)), result = [...mine];
  let after = -1;
  for (const message of stored as T[]) {
    if (!message?.id) continue;
    if (here.has(message.id)) { after = result.findIndex((one) => one.id === message.id); continue; }
    if (known?.has(message.id)) continue;
    // Nothing of this chat was shown here yet: it cannot be told whether a message was taken out, so the tab's own list stands.
    if (!known) continue;
    result.splice(after + 1, 0, message);
    after += 1;
  }
  return result;
}
