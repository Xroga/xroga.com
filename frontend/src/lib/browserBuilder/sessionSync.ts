'use client';
/**
 * Builds follow the account, not the browser: each saved build session is copied to the signed-in account and read back on any
 * other device. The browser copy stays the fast one; a failed copy never stops a build.
 */
import { createClient } from '@/lib/supabase/client';
import type { BuildSession } from './loop';

const FINISHED = ['done', 'needs_reader', 'cancelled'];
const LIMIT = 25;
const MAX_BYTES = 4_000_000;
const pending = new Map<string, ReturnType<typeof setTimeout>>();

/** Copies one session to the account. A finished one goes at once; a running one is coalesced. */
export function pushSession(owner: string, session: BuildSession): void {
  if (typeof window === 'undefined' || !owner) return;
  const key = owner + ':' + session.id;
  const earlier = pending.get(key);
  if (earlier) clearTimeout(earlier);
  const send = async () => {
    pending.delete(key);
    try {
      const body = JSON.stringify(session);
      if (body.length > MAX_BYTES) return;
      const client = createClient();
      // A sign-out or account switch can land while the copy waits: never file it under the next account.
      const { data } = await client.auth.getUser();
      if (data.user?.id !== owner) return;
      const { error } = await client.from('xroga_builder_sessions').upsert(
        { user_id: owner, id: session.id, status: session.status, session, updated_at: new Date().toISOString() },
        { onConflict: 'user_id,id' },
      );
      if (error) throw error;
    } catch {
      console.warn('[builder] account copy unavailable');
    }
  };
  if (FINISHED.includes(session.status)) void send();
  else pending.set(key, setTimeout(send, 2500));
}

/** The account's builds, newest first. */
export async function pullSessions(owner: string): Promise<BuildSession[]> {
  if (typeof window === 'undefined' || !owner) return [];
  try {
    const client = createClient();
    const { data: who } = await client.auth.getUser();
    if (who.user?.id !== owner) return [];
    const { data, error } = await client.from('xroga_builder_sessions').select('session').eq('user_id', owner)
      .order('updated_at', { ascending: false }).limit(LIMIT);
    if (error) throw error;
    return (data ?? []).map((row) => row.session as BuildSession).filter((item) => item && typeof item.id === 'string' && typeof item.status === 'string');
  } catch {
    return [];
  }
}
