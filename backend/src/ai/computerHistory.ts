import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

/** One step of a computer task, as it is kept: what kind of work, a plain name for it, how it ended, when and how long. */
const operation = z.object({
  seq: z.number().int().nonnegative().max(10_000_000), name: z.string().regex(/^[a-z][a-z_.]{0,59}$/), what: z.string().max(200),
  state: z.enum(['done', 'failed', 'stopped']), at: z.number().int().positive().max(8_000_000_000_000), ms: z.number().int().nonnegative().max(2_000_000_000),
}).strict();
export const historySchema = z.object({ run: z.string().uuid(), operations: z.array(operation).min(1).max(500) }).strict();
export type Operation = z.infer<typeof operation>;
export interface HistoryRun { run: string; at: number; ms: number; operations: Operation[] }

export interface HistoryStore {
  add(userId: string, run: string, operations: Operation[]): Promise<void>;
  /** The newest rows first. */
  recent(userId: string, limit: number): Promise<Array<Operation & { run: string }>>;
  clear(userId: string): Promise<void>;
}

const must = <T extends { error: unknown }>(answer: T): T => { if (answer.error) throw new Error('computer history storage failed'); return answer; };

/** Every query names the person: the server key is not limited by row security. */
export function supabaseHistoryStore(db: SupabaseClient): HistoryStore {
  const table = () => db.from('xroga_computer_operations');
  return {
    // The same step sent twice, after a lost answer, is one row.
    add: async (userId, run, operations) => { must(await table().upsert(operations.map(item => ({ user_id: userId, run_id: run, seq: item.seq, name: item.name, what: item.what, state: item.state, started_at: new Date(item.at).toISOString(), ms: item.ms })), { onConflict: 'user_id,run_id,seq' })); },
    recent: async (userId, limit) => (must(await table().select('run_id,seq,name,what,state,started_at,ms').eq('user_id', userId).order('started_at', { ascending: false }).order('seq', { ascending: false }).limit(limit)).data ?? [])
      .map(row => ({ run: row.run_id, seq: row.seq, name: row.name, what: row.what, state: row.state, at: Date.parse(row.started_at), ms: row.ms })),
    clear: async userId => { must(await table().delete().eq('user_id', userId)); },
  };
}

/** The newest tasks first, each with its steps in the order they happened. A task whose beginning is not among the rows read is left out. */
export function runsOf(rows: Array<Operation & { run: string }>): HistoryRun[] {
  const runs = new Map<string, Operation[]>();
  for (const { run, ...item } of rows) { const list = runs.get(run) ?? []; list.push(item); runs.set(run, list); }
  return [...runs].map(([run, list]) => {
    const operations = list.sort((a, b) => a.seq - b.seq);
    const at = Math.min(...operations.map(item => item.at));
    return { run, at, ms: Math.max(...operations.map(item => item.at + item.ms)) - at, operations };
  }).filter((run, index, all) => all.length === 1 || index < all.length - 1 || run.operations[0]!.seq === 0).sort((a, b) => b.at - a.at);
}
