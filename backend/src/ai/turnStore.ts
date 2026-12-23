import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import { getGlobalSupabaseAdmin, getTenantSupabaseAdmin } from '../security/serviceRoleGuard.js';
import type { TenantContext } from '../security/tenantContext.js';
import type { TurnEvent } from './turnRelay.js';

/**
 * A chat turn as every server sees it, so a reconnect or a Stop that reaches another server still finds the answer
 * being written. `turnRelay.ts` stays the fast path inside one server; this is what the others read.
 *
 * It never holds an answer up: the server writing the answer reports in the background, and only a reconnect waits
 * for a read. Without the table, or when the database is unreachable, everything works as it did before.
 *
 * What is written so far is sealed with a key made from the turn id. The table keeps only a hash of that id.
 */
export interface StoredTurn { events: TurnEvent[]; finished: boolean; alive: boolean }
export interface TurnStore {
  /** Reports this turn as running, with what is new. True when Stop was pressed on another server. */
  beat(turn: string, events: TurnEvent[] | undefined, finished: boolean): Promise<boolean>;
  read(turn: string): Promise<StoredTurn | undefined>;
  stop(turn: string): Promise<boolean>;
}

export type TurnCall = (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;

/** The most that is kept of one answer; a larger one is known to its own server only. */
const MOST = 3_000_000;
const hash = (user: string, turn: string) => createHash('sha256').update(`xroga-turn\u0000${user}\u0000${turn}`).digest('hex');
const keyFor = (user: string, turn: string) => Buffer.from(hkdfSync('sha256', turn, user, 'xroga chat turn', 32));

export function sealTurn(user: string, turn: string, events: TurnEvent[]): string | undefined {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFor(user, turn), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(events), 'utf8'), cipher.final()]);
  const sealed = Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
  return sealed.length <= MOST ? sealed : undefined;
}

export function openTurn(user: string, turn: string, sealed: string): TurnEvent[] {
  const raw = Buffer.from(sealed, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', keyFor(user, turn), raw.subarray(0, 12), { authTagLength: 16 });
  decipher.setAuthTag(raw.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8')) as TurnEvent[];
}

export function createTurnStore(user: string, call: TurnCall): TurnStore {
  const ask = async (name: string, turn: string, args: Record<string, unknown> = {}) => {
    const { data, error } = await call(name, { p_user: user, p_turn: hash(user, turn), ...args });
    if (error) throw Object.assign(new Error('The shared chat turn is unavailable.'), { missing: ['PGRST202', '42883'].includes(String((error as { code?: unknown }).code)) });
    return data;
  };
  return {
    async beat(turn, events, finished) {
      const sealed = events ? sealTurn(user, turn, events) : undefined;
      return (await ask('xroga_beat_chat_turn', turn, { p_sealed: sealed ?? null, p_finished: finished })) === true;
    },
    async read(turn) {
      const row = (await ask('xroga_read_chat_turn', turn) as Array<{ sealed: string | null; finished: boolean; alive: boolean }> | null)?.[0];
      if (!row) return undefined;
      return { events: row.sealed ? openTurn(user, turn, row.sealed) : [], finished: row.finished, alive: row.alive };
    },
    stop: async (turn) => (await ask('xroga_stop_chat_turn', turn)) === true,
  };
}

/** The store for a verified person; none where there is no database, as in local development. */
export function turnStoreFor(context: TenantContext | undefined): TurnStore | undefined {
  if (!context || !process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return undefined;
  return createTurnStore(context.userId, (name, args) => getTenantSupabaseAdmin(context).rpc(name, args));
}

/** Removes answers past their ten minutes. One maintenance step; returns how many. */
export async function sweepChatTurns(call: TurnCall = (name, args) => getGlobalSupabaseAdmin('chat_turn_sweep').rpc(name, args)): Promise<number> {
  const { data, error } = await call('xroga_sweep_chat_turns', {});
  if (error) throw new Error('The chat turn sweep is unavailable.');
  return Number(data ?? 0);
}

/** How often a running turn reports itself, and how often a server carrying it on looks again. Tests replace these. */
export const sharingTiming = { beatMs: 2_000, followMs: 600, lookMs: 3_000, hungMs: 10_000 };
/** How many times the finished answer is offered to the store before it is left to its own server. */
const FINISH_TRIES = 5;
/** How many times a reconnect looks before the request runs here: one failed read must not pay for the answer twice. */
const LOOK_TRIES = 3;

const pause = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms).unref?.(); });

/**
 * Reports a running turn until it ends, always behind the answer and never in its way. `state` gives what a person
 * joining now should see. Returns the call that reports the finished answer.
 *
 * A report that fails or hangs is only a missed one: the next says everything again, so a short database fault does
 * not make the other servers think the answer is dead (and run, and charge, it again).
 */
export function shareTurn(store: TurnStore, turn: string, state: () => TurnEvent[] | undefined, onStop: () => void): { finish(): void } {
  let sent = '';
  let over = false;
  let last: Promise<void> = Promise.resolve();
  const beat = async (events: TurnEvent[] | undefined, finished: boolean) => {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const hung = new Promise<never>((_, fail) => { timeout = setTimeout(() => fail(new Error('The shared chat turn did not answer.')), sharingTiming.hungMs); timeout.unref?.(); });
    try { return await Promise.race([store.beat(turn, events, finished), hung]); }
    finally { clearTimeout(timeout); }
  };
  const report = (finished: boolean) => {
    last = last.then(async () => {
      if (over) return;
      if (finished) over = true;
      const events = state();
      // Given up by its own server: it goes quiet here too, and a reconnect elsewhere runs the request again.
      if (!events) { over = true; clearInterval(timer); return; }
      if (finished) {
        for (let tries = 1; ; tries++) {
          try { await beat(events, true); return; }
          catch (error) { if (tries >= FINISH_TRIES) throw error; }
          await pause(sharingTiming.beatMs);
        }
      }
      const now = JSON.stringify(events);
      const stop = await beat(now !== sent ? events : undefined, false);
      sent = now;
      if (stop) onStop();
    }).catch(() => undefined);
  };
  let waiting = false;
  const timer = setInterval(() => {
    // One report at a time: a slow database gets fewer reports, not a queue of them.
    if (waiting) return;
    waiting = true;
    report(false);
    void last.finally(() => { waiting = false; });
  }, sharingTiming.beatMs);
  timer.unref?.();
  report(false);
  return { finish() { clearInterval(timer); report(true); } };
}

/**
 * Carries on an answer another server is writing: shows what is there, then what is added, to the end. False when
 * there is no such answer, or its server has gone quiet, so the request should run here instead.
 */
export async function followTurn(store: TurnStore, turn: string, show: (event: TurnEvent) => void, open: () => boolean): Promise<boolean> {
  // Looking must not hold the answer up for long: past this the request simply runs here.
  const look = async () => {
    for (let tries = 1; ; tries++) {
      try { return await store.read(turn); }
      // Where the table was never made, looking again cannot help.
      catch (error) { if (tries >= LOOK_TRIES || (error as { missing?: unknown } | null)?.missing === true) throw error; }
      await pause(sharingTiming.followMs);
    }
  };
  let current = await Promise.race([look(), pause(sharingTiming.lookMs)]);
  // A server failure that was already over is not an answer to give again: trying again is what the person wants.
  if (current?.finished && current.events.some((event) => Number((event.data as { status?: unknown } | null)?.status) >= 500 && event.event === 'result')) return false;
  const shown = new Set<string>();
  let misses = 0;
  for (;;) {
    if (!current || !current.alive) return false;
    for (const event of current.events) {
      const line = JSON.stringify(event);
      if (shown.has(line)) continue;
      shown.add(line);
      show(event);
    }
    if (current.finished) return current.events.some((event) => event.event === 'result');
    if (!open()) return true;
    await pause(sharingTiming.followMs);
    try { current = await store.read(turn); misses = 0; }
    catch (error) { if (++misses >= 5) throw error; }
  }
}
