import { Router } from 'express';
import { z } from 'zod';
import { refuseSecret } from '../ai/userMemory.js';
import type { AuthRequest } from '../middleware/auth.js';
import { getTenantSupabaseAdmin } from '../security/serviceRoleGuard.js';
import { requireTenantContext, type TenantContext } from '../security/tenantContext.js';

const router = Router();
const lease = z.object({ resource: z.string().min(1).max(300), holder: z.string().min(8).max(64), label: z.string().max(120).default('') });

/** The person comes from the verified server identity, never from the request. */
router.use((req: AuthRequest, res, next) => {
  try { req.userId = requireTenantContext(req.tenantContext).userId; next(); }
  catch { res.status(401).json({ error: 'Sign in again and retry.' }); }
});
const tenant = (req: AuthRequest): TenantContext => requireTenantContext(req.tenantContext);

router.post('/take', async (req: AuthRequest, res) => {
  const parsed = lease.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'This request is not valid.' });
  try {
    const context = tenant(req), { resource, holder, label } = parsed.data;
    const { data, error } = await getTenantSupabaseAdmin(context).rpc('xroga_take_work_lease',
      // A line with a key or password in it is never kept, even for a moment.
      { p_user: context.userId, p_resource: resource, p_holder: holder, p_label: refuseSecret(label) ? '' : label });
    if (error) throw error;
    const now = (data as Array<{ holder: string; label: string }> | null)?.[0];
    return res.json({ held: now?.holder === holder, by: now?.holder === holder ? undefined : now?.label ?? '' });
  } catch { return res.status(502).json({ error: 'The lock could not be taken.' }); }
});

router.post('/release', async (req: AuthRequest, res) => {
  const parsed = lease.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'This request is not valid.' });
  try {
    const context = tenant(req);
    const { error } = await getTenantSupabaseAdmin(context).from('xroga_work_leases').delete()
      .eq('user_id', context.userId).eq('resource', parsed.data.resource).eq('holder', parsed.data.holder);
    if (error) throw error;
    return res.status(204).end();
  } catch { return res.status(502).json({ error: 'The lock could not be released.' }); }
});

router.get('/', async (req: AuthRequest, res) => {
  try {
    const context = tenant(req);
    const { data, error } = await getTenantSupabaseAdmin(context).from('xroga_work_leases').select('resource,holder,label')
      .eq('user_id', context.userId).gt('expires_at', new Date().toISOString()).limit(50);
    if (error) throw error;
    return res.json({ working: data ?? [] });
  } catch { return res.status(502).json({ error: 'The list could not be read.' }); }
});

export default router;
