/**
 * Closing a streamed request is not a reliable way to stop the model call behind it: the connection passes through a
 * host that does not always report the close, and a stopped build kept running and was charged in full. So a request that
 * is aborted also asks the server, by the attempt id it was sent with, to stop that call. Best effort and silent: the
 * request is already abandoned, so a failed notice changes nothing the person sees.
 */
export function stopOnServerWhenAborted(attempt: unknown, signal: AbortSignal | undefined, tell: (attempt: string) => Promise<unknown>): () => void {
  if (typeof attempt !== 'string' || !signal) return () => {};
  const stop = () => { void tell(attempt).catch(() => {}); };
  if (signal.aborted) { stop(); return () => {}; }
  signal.addEventListener('abort', stop, { once: true });
  return () => signal.removeEventListener('abort', stop);
}
