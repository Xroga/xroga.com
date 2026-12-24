import { Router } from 'express';
import { z } from 'zod';
import { MAX_ACTIVE_ITEMS, memoryItemSchema, memoryPatchSchema, refuseSecret, sameNote } from '../ai/userMemory.js';
import { listMemory, memoryEnabled } from '../ai/userMemoryStore.js';
import type { AuthRequest } from '../middleware/auth.js';
import { getTenantSupabaseAdmin } from '../security/serviceRoleGuard.js';
import { requireTenantContext, type TenantContext } from '../security/tenantContext.js';

const router = Router();
const idSchema = z.string().uuid();
const COLUMNS = 'id,text,kind,importance,scope,updated_at';

/** The person comes from the verified server identity, never from the request. */
router.use((req: AuthRequest, res, next) => {
  try { req.userId = requireTenantContext(req.tenantContext).userId; next(); }
  catch { res.status(401).json({ error: 'Sign in again and retry.' }); }
});
const tenant = (req: AuthRequest): TenantContext => requireTenantContext(req.tenantContext);

router.get('/', async (req: AuthRequest, res) => {
  try {
    const context = tenant(req);
    const [enabled, items] = await Promise.all([memoryEnabled(context), listMemory(context)]);
    res.json({ enabled, items });
  } catch { res.status(502).json({ error: 'Your saved notes could not be loaded.' }); }
});

router.post('/', async (req: AuthRequest, res) => {
  const parsed = memoryItemSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'A note is 1 to 500 characters.' });
  const refused = refuseSecret(parsed.data.text);
  if (refused) return res.status(422).json({ error: refused });
  try {
    const context = tenant(req);
    const items = await listMemory(context), there = sameNote(items, parsed.data.text);
    if (there) return res.json(there);
    if (items.length >= MAX_ACTIVE_ITEMS) return res.status(409).json({ error: `You can keep up to ${MAX_ACTIVE_ITEMS} notes. Delete one to add another.` });
    const { data, error } = await getTenantSupabaseAdmin(context).from('user_memory_items').insert({ ...parsed.data, user_id: context.userId, source: 'user' }).select(COLUMNS).single();
    if (error) throw error;
    return res.status(201).json(data);
  } catch { return res.status(502).json({ error: 'The note could not be saved.' }); }
});

router.patch('/:id', async (req: AuthRequest, res) => {
  const id = idSchema.safeParse(req.params.id);
  const parsed = memoryPatchSchema.safeParse(req.body);
  if (!id.success || !parsed.success || !Object.keys(parsed.data).length) return res.status(400).json({ error: 'This change is not valid.' });
  if (parsed.data.text !== undefined) { const refused = refuseSecret(parsed.data.text); if (refused) return res.status(422).json({ error: refused }); }
  try {
    const context = tenant(req);
    const { data, error } = await getTenantSupabaseAdmin(context).from('user_memory_items').update({ ...parsed.data, updated_at: new Date().toISOString() })
      .eq('id', id.data).eq('user_id', context.userId).is('archived_at', null).select(COLUMNS).maybeSingle();
    if (error) throw error;
    return data ? res.json(data) : res.status(404).json({ error: 'That note was not found.' });
  } catch { return res.status(502).json({ error: 'The note could not be changed.' }); }
});

router.delete('/:id', async (req: AuthRequest, res) => {
  const id = idSchema.safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ error: 'This note is not valid.' });
  try {
    const context = tenant(req);
    const { error } = await getTenantSupabaseAdmin(context).from('user_memory_items').delete().eq('id', id.data).eq('user_id', context.userId);
    if (error) throw error;
    return res.status(204).end();
  } catch { return res.status(502).json({ error: 'The note could not be deleted.' }); }
});

/** Delete everything the person has saved. */
router.delete('/', async (req: AuthRequest, res) => {
  try {
    const context = tenant(req);
    const { error } = await getTenantSupabaseAdmin(context).from('user_memory_items').delete().eq('user_id', context.userId);
    if (error) throw error;
    return res.status(204).end();
  } catch { return res.status(502).json({ error: 'Your notes could not be deleted.' }); }
});

router.put('/settings', async (req: AuthRequest, res) => {
  const parsed = z.object({ enabled: z.boolean() }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'This setting is not valid.' });
  try {
    const context = tenant(req);
    const { error } = await getTenantSupabaseAdmin(context).from('user_memory_settings').upsert({ user_id: context.userId, enabled: parsed.data.enabled, updated_at: new Date().toISOString() });
    if (error) throw error;
    return res.json({ enabled: parsed.data.enabled });
  } catch { return res.status(502).json({ error: 'The setting could not be saved.' }); }
});

export default router;
