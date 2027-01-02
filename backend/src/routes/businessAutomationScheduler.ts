import type { StorageService } from '../storage/storageService.js';
import {verifyGoogleServiceToken} from '../lib/googleServiceToken.js';
import { Router, type Request, type Response } from 'express';
import { processDueBusinessAutomations } from '../services/integrations/businessAutomations.js';
import { processDueScheduledTasks } from '../services/integrations/scheduledPrompts.js';
import { processDueWorkforce } from '../services/workforce/production.js';
import {googleBackgroundSelected} from '../workers/googleSwarmQueue.js';
import {maintainGoogleDeliveries,tidyAfterTick} from '../workers/googleDeliveryMaintenance.js';

const router = Router();
export const verifyBusinessAutomationSchedulerToken=verifyGoogleServiceToken;

/** What one tick of the clock does: app automations, the tasks people set in chat and AI employees' schedules, at the same time. Trouble in one never holds back the other. */
export const DUE_WORK = [processDueBusinessAutomations, processDueScheduledTasks, processDueWorkforce, () => cleanStorage()];

const CLEAN_EVERY_MS = 6 * 60 * 60_000;
let cleanedAt = 0;
/**
 * Removes uploads that were never finished and gives back the room they held, on the first tick of a process and every six hours. A
 * finished file is not looked at here, so a wrong reading can never hide one. Trouble is written to the log and tried again later.
 */
export async function cleanStorage(drive: () => Promise<Pick<StorageService, 'reconcile'> | null> = async () => (await import('../storage/runtime.js')).getStorageService(), now = Date.now()): Promise<boolean> {
  if (now - cleanedAt < CLEAN_EVERY_MS) return false;
  cleanedAt = now;
  try {
    const report = await (await drive())?.reconcile({ limit: 200, scanOrphans: false, checkReady: false });
    if (report && (report.abandonedCleaned || report.deletionsFinished || report.expiredReservations || report.errors.length)) {
      console.info(`[storage] clean-up: ${report.abandonedCleaned} unfinished uploads, ${report.deletionsFinished} deletions, ${report.expiredReservations} reservations, ${report.errors.length} left for later`);
    }
    return Boolean(report);
  } catch (error) {
    console.warn('[storage] clean-up failed:', error instanceof Error ? error.message : 'unknown');
    return false;
  }
}
export async function runEverythingDue(work: ReadonlyArray<() => Promise<unknown>> = DUE_WORK): Promise<void> {
  const failed = (await Promise.allSettled(work.map((run) => run()))).find((run) => run.status === 'rejected');
  if (failed) throw failed.reason;
}

router.post('/tick', async (req: Request, res: Response) => {
  if (process.env.XROGA_AUTOMATION_SCHEDULER_MODE !== 'cloud') {
    return res.status(503).json({ error: 'Cloud scheduler is not enabled.' });
  }
  const authorized = await verifyBusinessAutomationSchedulerToken(req.get('authorization'), {
    audience: process.env.XROGA_AUTOMATION_SCHEDULER_AUDIENCE?.trim() ?? '',
    serviceAccountEmail: process.env.XROGA_AUTOMATION_SCHEDULER_SERVICE_ACCOUNT?.trim() ?? '',
  });
  if (!authorized) return res.status(401).json({ error: 'Unauthorized.' });
  try {
    try {
      if(googleBackgroundSelected())await maintainGoogleDeliveries();
      await runEverythingDue();
    } finally { await tidyAfterTick(); }
    return res.status(204).end();
  } catch (error) {
    console.warn('[businessAutomations] Cloud scheduler cycle failed:', error instanceof Error ? error.message : 'unknown');
    return res.status(503).json({ error: 'Scheduled automations could not be processed.' });
  }
});

export default router;
