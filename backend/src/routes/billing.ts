import { Router, type Response } from 'express';
import { z } from 'zod';
import { BillingService, BillingServiceError } from '../services/BillingService.js';
import type { AuthRequest } from '../middleware/auth.js';
import {requireTenantContext,requireResourceOwner} from '../security/tenantContext.js';
import {createBusinessActionConfirmation,confirmBusinessAction} from '../services/integrations/businessActionConfirmations.js';
import {
  setUsagePacing,
} from '../ai/providerBudget.js';

const router = Router();

const checkoutSchema = z.object({
  planTier: z.literal('spark'),
});

const pacingSchema = z.object({
  pacing: z.enum(['balanced_month', 'full_access']),
  confirmed: z.boolean().default(false),
});

router.get('/plans', (_req, res) => {
  res.json({ plans: BillingService.listPlans() });
});

router.get('/status', async (req: AuthRequest, res) => {
  try {
    res.json(await BillingService.getUserBillingStatus(req.userId!));
  } catch {
    res.status(503).json({ error: 'Billing status is temporarily unavailable', code: 'BILLING_UNAVAILABLE' });
  }
});

router.get('/entitlement', async (req: AuthRequest, res) => {
  try {
    res.json((await BillingService.getUserBillingStatus(req.userId!)).entitlement);
  } catch {
    res.status(503).json({ error: 'Billing entitlement is temporarily unavailable', code: 'BILLING_UNAVAILABLE' });
  }
});

router.post('/promotion/activate', (_req, res) => {
  res.status(410).json({ error: 'Launch promotion activation has ended', code: 'PROMOTION_ENDED' });
});

router.post('/pacing', async (req: AuthRequest, res) => {
  const parsed = pacingSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  if (parsed.data.pacing === 'full_access' && !parsed.data.confirmed) {
    res.status(409).json({ error: 'Full Access requires explicit confirmation', code: 'CONFIRMATION_REQUIRED' });
    return;
  }
  try {
    res.json(await setUsagePacing(req.userId!, parsed.data.pacing, parsed.data.confirmed));
  } catch {
    res.status(409).json({ error: 'Usage pacing could not be updated', code: 'PACING_UPDATE_REJECTED' });
  }
});

/**
 * A second checkout opens a second subscription, and both would charge every month. A plan that is paid, running and
 * will renew is managed, not bought again. One that ended, was cancelled or is about to end can be bought.
 */
const RENEWING_STATUSES = new Set(['active', 'activated', 'trialing', 'past_due', 'payment_failed']);
class AlreadySubscribed extends Error {}
const refusedAsSubscribed = (error: unknown, res: Response): boolean => {
  if (!(error instanceof AlreadySubscribed)) return false;
  res.status(409).json({ error: 'You already have Xroga Pro. Manage it from Billing instead of buying it again.', code: 'already_subscribed' });
  return true;
};
async function refuseSecondSubscription(userId: string): Promise<void> {
  const status = await BillingService.getUserBillingStatus(userId);
  if (status.isPaid && !status.cancelAtPeriodEnd && RENEWING_STATUSES.has(String(status.billingStatus))
    && Date.parse(String(status.renewalPeriodEnd)) > Date.now()) {
    throw new AlreadySubscribed();
  }
}

async function createCheckout(req: AuthRequest, res: Response) {
  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  try {
    const context=requireTenantContext(req.tenantContext);requireResourceOwner(context,req.userId);
    await refuseSecondSubscription(context.userId);
    const plan=await BillingService.prepareCheckoutPlan(context);
    const confirmation=await createBusinessActionConfirmation(context.userId,plan);
    res.json({confirmation});
  } catch (err) {
    if (refusedAsSubscribed(err, res)) return;
    if (err instanceof BillingServiceError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    res.status(500).json({ error: 'Checkout could not be created', code: 'billing_failure' });
  }
}

router.post('/checkout', createCheckout);
router.post('/create-checkout', createCheckout);

router.post('/checkout/:id/confirm',async(req:AuthRequest,res)=>{
  try{
    const context=requireTenantContext(req.tenantContext);requireResourceOwner(context,req.userId);
    await refuseSecondSubscription(context.userId);
    const result=await confirmBusinessAction(context,String(req.params.id??''),{toolkit:'xroga-native-billing',toolSlug:'XROGA_CREATE_CHECKOUT'});
    // The adapter already verified this exact provider receipt. No arbitrary
    // tool output or workflow continuation becomes a checkout destination.
    res.json(JSON.parse(result.execution.resultText));
  }catch(error){
    if(refusedAsSubscribed(error,res))return;
    const status=(error as {status?:unknown}).status;
    res.status(typeof status==='number'&&status>=400&&status<=599?status:503).json({error:'Checkout approval could not complete. Check its status before trying again.',code:'CHECKOUT_CONFIRMATION_FAILED'});
  }
});

async function manageSubscription(req: AuthRequest, res: Response) {
  try {
    res.json(await BillingService.createCustomerPortal(req.userId!));
  } catch (err) {
    if (err instanceof BillingServiceError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    res.status(500).json({ error: 'Subscription management could not be opened', code: 'billing_failure' });
  }
}

router.post('/manage', manageSubscription);
router.post('/portal', manageSubscription);

export default router;
