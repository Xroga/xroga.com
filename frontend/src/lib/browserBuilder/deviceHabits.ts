import { messageOf } from './places';
/** How this person likes work done, learned from their own builds. Kept only on their device, one list for each account. */
export interface Habit { id: string; text: string }
export interface Learned { note: string; replaces?: string }
type Disk = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const HABIT_ROOM = 40;
const key = (account: string) => `xroga.learned-habits.${account}`;
const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function readHabits(account: string, disk: Disk = window.localStorage): Habit[] {
  try {
    const list: unknown = JSON.parse(disk.getItem(key(account)) ?? '[]');
    return Array.isArray(list) ? list.filter((one): one is Habit => typeof one?.id === 'string' && typeof one?.text === 'string' && one.text.length <= 500).slice(0, HABIT_ROOM) : [];
  } catch { return []; }
}

const write = (account: string, list: Habit[], disk: Disk) => {
  try { if (list.length) disk.setItem(key(account), JSON.stringify(list)); else disk.removeItem(key(account)); } catch { /* A full or closed store keeps what it had. */ }
};

/** Keeps a habit once; a correction takes the place of the one it names, and the oldest makes room for a new one. */
export function keepHabit(account: string, learned: Learned, disk: Disk = window.localStorage): void {
  if (!learned?.note || learned.note.length > 500) return;
  const list = readHabits(account, disk);
  if (list.some((one) => plain(one.text) === plain(learned.note))) return;
  const rest = learned.replaces ? list.filter((one) => plain(one.text) !== plain(learned.replaces!)) : list;
  write(account, [{ id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, text: learned.note }, ...rest].slice(0, HABIT_ROOM), disk);
}

export const removeHabit = (account: string, id: string, disk: Disk = window.localStorage) => write(account, readHabits(account, disk).filter((one) => one.id !== id), disk);
export const clearHabits = (account: string, disk: Disk = window.localStorage) => write(account, [], disk);

/** Whose list this is: the signed-in account, or nobody. */
export async function habitAccount(): Promise<string | undefined> {
  try {
    const { createClient } = await import('@/lib/supabase/client');
    return (await createClient().auth.getSession()).data.session?.user.id;
  } catch { return undefined; }
}

const LESSONS = 'Mistakes earlier builds here had to repair, so write these right the first time: ';

/** One note, kept like any other, of what a build here had to repair. Addresses are left out; the newest come first. */
export function keepLessons(account: string, failures: readonly string[], disk: Disk = window.localStorage): void {
  const found = failures.map((failure) => messageOf(failure).replace(/\b(?:https?|blob|xroga):\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, 110)).filter(Boolean);
  const before = readHabits(account, disk).find((habit) => habit.text.startsWith(LESSONS))?.text;
  const all = [...new Set([...found, ...(before?.slice(LESSONS.length).split(' | ') ?? [])])];
  while (all.length && LESSONS.length + all.join(' | ').length > 500) all.pop();
  if (found.length && all.length) keepHabit(account, { note: LESSONS + all.join(' | '), ...(before ? { replaces: before } : {}) }, disk);
}
