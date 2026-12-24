/**
 * The connected-app part of a job (RFC-003). The lead hands it to the same planner and the same chat route an ordinary
 * message uses, so permissions, approvals, connection cards and billing are exactly the ones chat has.
 */
import type { ChatAttachment } from '../api';
import type { ToolAnswer } from './agent';
import type { Attached } from './attached';

type Turn = { role: 'user' | 'assistant'; content: string };

export interface Apps {
  plan(message: string, history: Turn[], signal: AbortSignal): Promise<{ goalContract: { requiredCapabilities: string[] }; blockers?: string[] }>;
  chat(body: { message: string; history: Turn[]; goalContract: unknown; attachments?: ChatAttachment[] }, signal: AbortSignal): Promise<{ response?: string; intent?: string; connectRequired?: unknown; businessActionConfirmationRequired?: unknown }>;
}

export interface AppLink {
  history?: Turn[];
  attached?: Attached;
  /** A card only the person can act on (connect, choose, approve); it is shown in the answer. */
  onCard?(markdown: string): void;
}

export async function runAppTool(args: Record<string, unknown>, link: AppLink, signal: AbortSignal, apps: Apps): Promise<ToolAnswer> {
  const task = String(args.task ?? '').trim().slice(0, 40_000);
  if (!task) return { ok: false, error: 'Say in task what to read or do in the connected apps.' };
  const history = (link.history ?? []).slice(-6);
  try {
    signal.throwIfAborted();
    const plan = await apps.plan(task, history, signal);
    signal.throwIfAborted();
    if (plan.blockers?.length) return { ok: false, error: plan.blockers.join(' ') };
    if (!plan.goalContract.requiredCapabilities.some(capability => capability.startsWith('business.'))) {
      return { ok: false, error: 'This was not understood as work in a connected app. Name the app and say what to read or do there.' };
    }
    // What the person attached goes with an action that may send or use it; the route takes none for a read.
    const needs = plan.goalContract.requiredCapabilities;
    const files = needs.includes('business.action') && !needs.includes('business.read') ? link.attached?.files ?? [] : [];
    const reply = await apps.chat({ message: task, history, goalContract: plan.goalContract, ...(files.length ? { attachments: [...files] } : {}) }, signal);
    signal.throwIfAborted();
    const response = reply.response?.trim();
    if (!response) return { ok: false, error: 'The connected app gave no answer.' };
    if (reply.connectRequired || reply.businessActionConfirmationRequired || /_(required|choice)$/.test(reply.intent ?? '')) {
      link.onCard?.(response);
      // The model must say the right thing: approving an action is not the same as connecting an app.
      const needed = reply.businessActionConfirmationRequired || /confirmation_required$/.test(reply.intent ?? '') ? 'approve this exact action'
        : reply.connectRequired || /connection_required$/.test(reply.intent ?? '') ? 'connect the app' : 'choose which app to use';
      return { ok: true, result: { done: false, waiting: `Nothing was done yet: the person has to ${needed}, on the card shown to them in this answer. Do not repeat this call; carry on with what does not depend on it, then end with status question and ask them to use the card.` } };
    }
    return { ok: true, result: response.slice(0, 40_000) };
  } catch (error) {
    if (signal.aborted) throw error;
    return { ok: false, error: error instanceof Error ? error.message : 'The connected app could not be reached.' };
  }
}
