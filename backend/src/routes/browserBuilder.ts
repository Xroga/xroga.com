import { Router } from 'express';
import { authMiddleware, type AuthRequest } from '../middleware/auth.js';
import { requireTenantContext } from '../security/tenantContext.js';
import { chatCompletionStream, type ChatMessage } from '../ai/openaiCompat.js';
import { withTenantModelReservation } from '../ai/tenantModelDispatch.js';
import { assertCanUseModel } from '../ai/quota.js';
import { publicRuntimeFailure } from '../ai/universal/runtimeFailure.js';
import { builderStepLimits, builderStepMessages, builderStepSchema, readBuilderStep } from '../ai/browserBuilderStep.js';

const modelId = 'deepseek_v4_1_flash_1017';
const router = Router();
/** Open to every signed-in account, paid from its own plan balance. `XROGA_BROWSER_BUILDER=off` closes it. */
const closed = () => process.env.XROGA_BROWSER_BUILDER?.trim().toLowerCase() === 'off';
const unavailable = { error: 'The browser builder is unavailable.' };

router.post('/step', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  if (closed()) return res.status(404).json(unavailable);
  next();
}, authMiddleware, async (req: AuthRequest, res) => {
  const body = builderStepSchema.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'This builder step is not valid.' });

  const controller = new AbortController();
  const cancel = () => { if (!res.writableEnded) controller.abort(); };
  res.once('close', cancel);
  try {
    const context = requireTenantContext(req.tenantContext);
    await assertCanUseModel(context.userId, modelId);
    const messages: ChatMessage[] = builderStepMessages(body.data);
    const limits = builderStepLimits(body.data);
    // The plan balance is reserved before the call and settled from the provider's receipt by the existing ledger.
    const result = await withTenantModelReservation({
      scope: {
        context, userId: context.userId, connectedAccountId: 'platform',
        revalidateBeforeDispatch: async () => {
          if (controller.signal.aborted || closed()) throw new Error('The builder step was cancelled or closed');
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
