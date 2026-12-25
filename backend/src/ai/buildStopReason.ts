/** What a reader is told when a build cannot go on: the cause in plain words, never a raw provider message. */
import { classifyBuilderFailure, BUILDER_FAILURE_LABEL } from './builderAttempt.js';

const KNOWN: Record<string, string> = {
  OUT_OF_TOKENS: 'Your AI token allowance ran out.',
  PAID_PROVIDER_CAPACITY_UNAVAILABLE: 'The AI capacity for this build ran out.',
  PROVIDER_RESERVATION_DENIED: 'The AI budget for this build could not be reserved.',
};
const KEPT = 'Saved progress is kept. You can retry this build.';

export function buildStopReason(error: unknown): { code: string; message: string } {
  const code = (error as { code?: unknown } | undefined)?.code;
  if (typeof code === 'string' && KNOWN[code]) return { code, message: `${KNOWN[code]} ${KEPT}` };
  const failure = classifyBuilderFailure(error);
  return {
    code: 'BUILD_INTERRUPTED',
    message: failure === 'unknown' || failure === 'cancelled'
      ? `The build worker stopped. ${KEPT}`
      : `The build stopped at an AI model step (${BUILDER_FAILURE_LABEL[failure]}). ${KEPT}`,
  };
}
