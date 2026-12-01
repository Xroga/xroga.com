import { Router } from 'express';
import { authMiddleware, type AuthRequest } from '../middleware/auth.js';
import { requireTenantContext } from '../security/tenantContext.js';
import { createSupabaseClient } from '../config/supabase.js';
import { chatCompletionStream, type ChatMessage } from '../ai/openaiCompat.js';
import { withTenantModelReservation } from '../ai/tenantModelDispatch.js';
import { assertCanUseModel } from '../ai/quota.js';
import { publicRuntimeFailure } from '../ai/universal/runtimeFailure.js';
import { builderStepLimits, builderStepMessages, builderStepSchema, readBuilderStep } from '../ai/browserBuilderStep.js';

const modelId = 'deepseek_v4_1_flash_1017';
const router = Router();
/** Off unless the server names the one account that may try it (RFC-001, phase 1). */
const allowedAccount = () => process.env.XROGA_BROWSER_BUILDER_OWNER?.trim() || '';

router.post('/step', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!allowedAccount()) return res.status(404).json({ error: 'The browser builder is unavailable.' });
  next();
}, authMiddleware, async (req: AuthRequest, res) => {
  const owner = allowedAccount();
  if (!owner || req.userId !== owner) return res.status(404).json({ error: 'The browser builder is unavailable.' });
  const body = builderStepSchema.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'This builder step is not valid.' });

  const controller = new AbortController();
  const cancel = () => { if (!res.writableEnded) controller.abort(); };
  res.once('close', cancel);
  try {
    const context = requireTenantContext(req.tenantContext);
    const token = req.accessToken;
    if (!token) return res.status(404).json({ error: 'The browser builder is unavailable.' });
    // Founder preview: confirmed founder address, server-owned owner role and a second factor, read with the caller's own session.
    const supabase = createSupabaseClient(token);
    const verifyFounder = async () => {
      const identity = await supabase.auth.getUser(token);
      const user = identity.data.user;
      if (identity.error || user?.id !== context.userId || !user.email_confirmed_at || user.email?.toLowerCase() !== 'hello@xroga.com') return false;
      const [assurance, profile] = await Promise.all([
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(token),
        supabase.rpc('current_community_role'),
      ]);
      return !assurance.error && assurance.data.currentLevel === 'aal2' && !profile.error && profile.data === 'owner';
    };
    if (!await verifyFounder()) return res.status(404).json({ error: 'The browser builder is unavailable.' });
    await assertCanUseModel(context.userId, modelId);
    const messages: ChatMessage[] = builderStepMessages(body.data);
    const limits = builderStepLimits(body.data);
    // The plan balance is reserved before the call and settled from the provider's receipt by the existing ledger.
    const result = await withTenantModelReservation({
      scope: {
        context, userId: context.userId, connectedAccountId: 'platform',
        revalidateBeforeDispatch: async () => {
          if (controller.signal.aborted || allowedAccount() !== context.userId || !await verifyFounder()) throw new Error('Builder access expired or was revoked');
        },
      },
      modelId, payload: { messages }, idempotencyKey: body.data.attempt,
      estimatedInputTokens: Buffer.byteLength(JSON.stringify(messages), 'utf8'),
      maximumOutputTokens: limits.maxTokens,
      execute: dispatch => chatCompletionStream(modelId, dispatch.payload.messages as ChatMessage[], {
        maxTokens: limits.maxTokens, temperature: 0.3, reasoningMode: limits.reasoningMode,
        beforeDispatch: dispatch.beforeDispatch, signal: controller.signal,
        credentialOverride: dispatch.credentialOverride,
      }),
    });
    const read = result.finishReason === 'stop' ? readBuilderStep(body.data.step, result.text) : undefined;
    if (!read) return res.status(502).json({ error: 'The builder step returned nothing usable. Try it again.' });
    return res.json(read);
  } catch (error) {
    if (controller.signal.aborted || res.destroyed) return;
    const failure = publicRuntimeFailure(error);
    return res.status(failure.status).json(failure.body);
  } finally {
    res.removeListener('close', cancel);
  }
});

export default router;
