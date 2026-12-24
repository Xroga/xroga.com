/** Scheduled tasks by chat: the message is understood and carried out by the server for the signed-in person, never by the browser. */
import { Router, type Response } from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { requireTenantContext } from '../security/tenantContext.js';
import { handleScheduleMessage } from '../services/integrations/scheduledPrompts.js';

const router = Router();

router.post('/scheduled-tasks/chat', async (req: AuthRequest, res: Response) => {
  // A guest has nobody to notify and nothing to save it under.
  if (!req.userId || !req.tenantContext) return res.status(401).json({ error: 'Sign in required.' });
  const body = req.body as { message?: unknown; history?: unknown; reader?: { timeZone?: unknown } } | undefined;
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  if (!message) return res.status(400).json({ error: 'Say what should happen, and when.' });
  const history = Array.isArray(body?.history) ? body.history.filter((turn): turn is string => typeof turn === 'string') : [];
  const timeZone = typeof body?.reader?.timeZone === 'string' ? body.reader.timeZone : undefined;
  try {
    const { reply, changed } = await handleScheduleMessage(requireTenantContext(req.tenantContext), { message, history, timeZone });
    return res.json({ reply, changed });
  } catch (error) {
    if ((error as { code?: string } | null)?.code === 'OUT_OF_TOKENS') return res.status(402).json({ error: 'Your plan has run out of actions.', code: 'OUT_OF_ACTIONS' });
    console.warn('[scheduledTasks] message failed', error instanceof Error ? error.name : 'unknown');
    return res.status(503).json({ error: 'Your scheduled tasks could not be reached just now.' });
  }
});

export default router;
