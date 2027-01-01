/** Product findings derived only from counted records. No model call, no estimate beyond the stated numbers. */
export interface FeatureRow {
  feature: string; users: number; operations: number; succeeded: number; failed: number; cancelled: number; needsInput: number;
  everUsers: number; repeatUsers: number; maturedUsers: number; usedOnceUsers: number; returningUsers: number; adoptionPercent: number | null;
}
export interface FunnelStep { step: string; users: number }
export interface ErrorRow { category: string; status: string; count: number; users: number; costUsd: number }
export interface Insight {
  finding: string; metrics: string; feature: string; affectedUsers: number; impact: string; recommendation: string;
  confidence: 'high' | 'medium' | 'low';
}

const confidence = (sample: number): Insight['confidence'] => (sample >= 50 ? 'high' : sample >= 15 ? 'medium' : 'low');
const percent = (part: number, whole: number) => (whole > 0 ? Math.round((100 * part) / whole) : 0);
const name = (feature: string) => feature.replaceAll('_', ' ');

export function buildInsights(features: FeatureRow[], funnel: FunnelStep[], errors: ErrorRow[]): Insight[] {
  const found: Array<Insight & { weight: number }> = [];

  for (const f of features) {
    const finished = f.succeeded + f.failed;
    const failRate = percent(f.failed, finished);
    if (f.failed >= 3 && failRate >= 10) {
      found.push({ weight: failRate * f.users, feature: f.feature, affectedUsers: f.users,
        finding: `${name(f.feature)} fails often`, metrics: `${f.failed} of ${finished} finished operations failed (${failRate}%)`,
        impact: 'People who hit failures get no result from this feature.',
        recommendation: 'Group the failed records by error, fix the largest group first, then compare this rate a week later.',
        confidence: confidence(finished) });
    }
    const onceRate = percent(f.usedOnceUsers, f.maturedUsers);
    if (f.maturedUsers >= 5 && onceRate >= 50) {
      found.push({ weight: onceRate * f.usedOnceUsers, feature: f.feature, affectedUsers: f.usedOnceUsers,
        finding: `Most people try ${name(f.feature)} on one day only`, metrics: `${f.usedOnceUsers} of ${f.maturedUsers} who first used it over a week ago (${onceRate}%)`,
        impact: 'The feature is discovered but does not bring people back.',
        recommendation: 'Review what the first result looked like and what it offers as a next step.',
        confidence: confidence(f.maturedUsers) });
    }
    const unfinished = f.cancelled + f.needsInput;
    const unfinishedRate = percent(unfinished, f.operations);
    if (unfinished >= 5 && unfinishedRate >= 25) {
      found.push({ weight: unfinishedRate * f.users, feature: f.feature, affectedUsers: f.users,
        finding: `${name(f.feature)} is often left unfinished`, metrics: `${f.cancelled} cancelled and ${f.needsInput} waiting on the person, of ${f.operations} (${unfinishedRate}%)`,
        impact: 'Work starts and does not end in a result.',
        recommendation: 'Check how long these ran before stopping, and what the person was asked to provide.',
        confidence: confidence(f.operations) });
    }
  }

  for (let i = 1; i < funnel.length; i += 1) {
    const before = funnel[i - 1]!, step = funnel[i]!, lost = before.users - step.users;
    const rate = percent(lost, before.users);
    if (lost >= 3 && rate >= 25) {
      found.push({ weight: rate * lost, feature: 'onboarding', affectedUsers: lost,
        finding: `Drop between "${before.step}" and "${step.step}"`, metrics: `${lost} of ${before.users} (${rate}%) did not reach the next step`,
        impact: 'These accounts never get further into the product.',
        recommendation: `Walk the path from "${before.step}" as a new account and remove what stands in the way.`,
        confidence: confidence(before.users) });
    }
  }

  const failedErrors = errors.filter((e) => e.status === 'failed').sort((a, b) => b.count - a.count)[0];
  if (failedErrors && failedErrors.count >= 5) {
    found.push({ weight: failedErrors.count, feature: 'ai', affectedUsers: failedErrors.users,
      finding: `The most common model failure is "${failedErrors.category}"`,
      metrics: `${failedErrors.count} calls, ${failedErrors.users} people, $${Number(failedErrors.costUsd).toFixed(4)} metered`,
      impact: 'Each of these is a request that did not return an answer.',
      recommendation: failedErrors.category === 'rate_limit'
        ? 'Check provider rate limits and request pacing at the busiest hours.'
        : 'Trace a sample of these calls in the server logs and fix the shared cause.',
      confidence: confidence(failedErrors.count) });
  }

  return found.sort((a, b) => b.weight - a.weight).slice(0, 20).map(({ weight: _weight, ...insight }) => insight);
}
