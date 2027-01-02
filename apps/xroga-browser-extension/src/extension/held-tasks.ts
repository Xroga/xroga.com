// Tasks the person stopped, paused or closed. Their next message is a new command: the old task is not carried into it unless the message asks to go on.
const KEY = 'xroga_held_tasks';

interface Store {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}
const defaultStore = (): Store => chrome.storage.local as unknown as Store;

async function read(store: Store): Promise<string[]> {
  const raw = (await store.get(KEY))[KEY];
  return Array.isArray(raw) ? (raw as string[]) : [];
}

export async function hold(conversationId: string, store: Store = defaultStore()): Promise<void> {
  const ids = await read(store);
  if (!ids.includes(conversationId)) await store.set({ [KEY]: [...ids.slice(-199), conversationId] });
}

export async function release(conversationId: string, store: Store = defaultStore()): Promise<void> {
  const ids = await read(store);
  if (ids.includes(conversationId)) await store.set({ [KEY]: ids.filter(id => id !== conversationId) });
}

export async function isHeld(conversationId: string, store: Store = defaultStore()): Promise<boolean> {
  return (await read(store)).includes(conversationId);
}

const GO_ON = /\b(continue|resume|carry on|keep going|go on|same task|previous task|earlier task|left off|where (you|it) stopped|jari rakho)\b|जारी|कंटिन्यू|रिज़्यूम|पहले वाला|پچھلا|جاری/i;

/** Whether the words ask to take the stopped task up again. */
export const asksToGoOn = (text: string): boolean => GO_ON.test(text);
