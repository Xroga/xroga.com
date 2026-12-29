import { getTenantSupabaseAdmin } from '../security/serviceRoleGuard.js';
import type { TenantContext } from '../security/tenantContext.js';
import { memoryBlock, selectNotes, type MemoryItem, type MemoryScope } from './userMemory.js';

const COLUMNS = 'id,text,kind,importance,scope,source,updated_at';

/** No row means the default, which is on. */
export async function memoryEnabled(context: TenantContext): Promise<boolean> {
  const { data } = await getTenantSupabaseAdmin(context).from('user_memory_settings').select('enabled').eq('user_id', context.userId).maybeSingle();
  return data?.enabled !== false;
}

export async function listMemory(context: TenantContext): Promise<MemoryItem[]> {
  const { data, error } = await getTenantSupabaseAdmin(context).from('user_memory_items').select(COLUMNS)
    .eq('user_id', context.userId).is('archived_at', null).order('importance', { ascending: false }).order('updated_at', { ascending: false }).limit(200);
  if (error) throw new Error('memory list failed');
  return (data ?? []) as MemoryItem[];
}

/**
 * The framed notes block for one request, or '' when memory is off, empty, or unavailable. A failure here never blocks
 * an answer: the request simply goes ahead without notes.
 */
export async function loadMemoryBlock(context: TenantContext, mode: Exclude<MemoryScope, 'all'>, request: string): Promise<string> {
  try {
    const [enabled, items] = await Promise.all([memoryEnabled(context), listMemory(context)]);
    if (!enabled || !items.length) return '';
    const notes = selectNotes(items, mode, request);
    if (notes.length) {
      // Recorded in the background; the answer does not wait for it.
      void Promise.resolve(getTenantSupabaseAdmin(context).from('user_memory_items').update({ last_used_at: new Date().toISOString() })
        .eq('user_id', context.userId).in('id', notes.map((note) => note.id))).catch(() => undefined);
    }
    return memoryBlock(notes);
  } catch {
    return '';
  }
}
