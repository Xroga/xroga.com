/**
 * Ask again beside a slow request instead of in place of it.
 *
 * A model reply that is late is usually still on its way: aborting it at a fixed time throws away work that was about to
 * arrive and makes the reader wait for a second, equally slow request. Here the first request is never cancelled. When it
 * is still unanswered after `delayMs`, the same request is sent a second time and the first reply to arrive is used; the
 * other is cancelled. A request that fails before the second was sent fails at once, so errors are not held back.
 */
export function hedgedRequest<T>(start: (signal: AbortSignal) => Promise<T>, delayMs: number, outer?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const controllers: AbortController[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    let finished = false;
    let launched = 0;
    let failed = 0;
    const errors = new Map<number, unknown>();
    const stopAll = () => {
      if (timer) clearTimeout(timer);
      for (const controller of controllers) controller.abort();
    };
    const finish = (settle: () => void, winner?: AbortController) => {
      if (finished) return;
      finished = true;
      if (timer) clearTimeout(timer);
      outer?.removeEventListener('abort', stopAll);
      for (const controller of controllers) if (controller !== winner) controller.abort();
      settle();
    };
    const launch = () => {
      if (finished) return;
      const controller = new AbortController();
      controllers.push(controller);
      if (outer?.aborted) controller.abort();
      launched += 1;
      const index = launched;
      let request: Promise<T>;
      try { request = start(controller.signal); } catch (error) { request = Promise.reject(error); }
      request.then(
        value => finish(() => resolve(value), controller),
        error => {
          failed += 1;
          errors.set(index, error);
          // The original request's error is the one that explains the failure.
          if (failed === launched) finish(() => reject(errors.has(1) ? errors.get(1) : error));
        },
      );
    };
    outer?.addEventListener('abort', stopAll, { once: true });
    launch();
    if (!finished) timer = setTimeout(launch, Math.max(0, delayMs));
  });
}

const RECENT_PLANS = 20;
const recentPlanMs: number[] = [];

/** How long a planner reply took, kept for the last few turns of this page. */
export function notePlanLatency(ms: number): void {
  if (!Number.isFinite(ms) || ms < 0) return;
  recentPlanMs.push(ms);
  if (recentPlanMs.length > RECENT_PLANS) recentPlanMs.shift();
}

/**
 * When to ask a second time: the 90th percentile of recent replies once there are enough of them, so the wait follows
 * what this provider is doing now. Before that, the starting estimate.
 */
export function planHedgeDelayMs(recent: readonly number[] = recentPlanMs, prior = 12_000, minimumSamples = 5): number {
  if (recent.length < minimumSamples) return prior;
  const sorted = [...recent].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.9) - 1)]!;
}
