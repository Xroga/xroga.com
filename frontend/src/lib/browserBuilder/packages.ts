/** The packages a build adds or changes, looked up beside the other checks so that they add no wait of their own. */
import { packagesOf, type WantedPackage } from '../../../../backend/src/ai/packagesAdded';
import type { BuildFiles, CheckResult } from './loop';

export { packagesOf, type WantedPackage };

export interface PackageReport { problems: string[]; notes: string[]; checked: number; nested?: number; unchecked: string[] }
export type AskPackages = (packages: WantedPackage[], signal?: AbortSignal) => Promise<PackageReport>;

const MOST = 150;
/** How long the finished check may still wait for an answer about packages. */
const PATIENCE_MS = 2_500;

/** Starts the lookup; the returned call gives what is known once the other checks are over. */
export function lookUpPackages(files: BuildFiles, base: BuildFiles | undefined, ask: AskPackages | undefined, signal?: AbortSignal, patience = PATIENCE_MS): () => Promise<CheckResult> {
  const nothing = { failures: [], checked: [], unchecked: [] };
  const wanted = ask ? packagesOf(files, base) : [];
  if (!ask || !wanted.length) return async () => nothing;
  const asked = ask(wanted.slice(0, MOST), signal).catch(() => undefined);
  return async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const report = await Promise.race([asked, new Promise<undefined>((done) => { timer = setTimeout(() => done(undefined), patience); })]);
    clearTimeout(timer);
    const missed = report ? [...report.unchecked, ...wanted.slice(MOST).map((item) => item.name)] : wanted.map((item) => item.name);
    const names = `${missed.slice(0, 6).join(', ')}${missed.length > 6 ? ` and ${missed.length - 6} more` : ''}`;
    return {
      failures: report?.problems ?? [],
      checked: report?.checked ? [`Looked up ${report.checked} ${report.checked === 1 ? 'package' : 'packages'}${report.nested ? ` and the ${report.nested} behind ${report.checked === 1 ? 'it' : 'them'}` : ''} for known security problems`] : [],
      unchecked: [...(report?.notes ?? []), ...(missed.length ? [`Known security problems could not be looked up for: ${names}`] : [])],
    };
  };
}
