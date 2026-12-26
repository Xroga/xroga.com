/**
 * One chat open in two tabs, windows or devices. Each saved its own copy of the whole conversation, so the last save erased
 * what the other had added. A save now adds the messages it never had, and still leaves out those that were removed here.
 */
type Row = { id?: unknown; createdAt?: unknown };
const row = (value: unknown): Row | null => (value && typeof value === 'object' && !Array.isArray(value) ? value as Row : null);
const idOf = (value: unknown): string | undefined => { const id = row(value)?.id; return typeof id === 'string' && id ? id : undefined; };
const madeAt = (value: unknown): number => { const at = Number(row(value)?.createdAt); return Number.isFinite(at) ? at : 0; };

const held = new Map<string, Set<string>>();
/** This page shows or saves these messages of the chat: one that is missing later was removed here. */
export function noteHeld(chat: string, messages: readonly unknown[]): void {
  const ids = held.get(chat) ?? new Set<string>();
  for (const message of messages) { const id = idOf(message); if (id) ids.add(id); }
  held.set(chat, ids);
}

/** The outgoing conversation with the stored messages this page never had, each at its place in time. */
export function withMissing<T>(chat: string, outgoing: readonly T[], stored: unknown): T[] {
  const here = new Set(outgoing.map(idOf)), known = held.get(chat);
  const missing = (Array.isArray(stored) ? stored as T[] : []).filter((message) => { const id = idOf(message); return id && !here.has(id) && !known?.has(id); });
  if (!missing.length) return [...outgoing];
  const all = [...outgoing];
  for (const message of missing) {
    const before = all.findIndex((other) => madeAt(other) > madeAt(message));
    all.splice(before < 0 ? all.length : before, 0, message);
  }
  return all;
}
