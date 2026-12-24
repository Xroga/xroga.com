/**
 * What running a change does not show: values a person sends that reach a command, a page or an address, protections turned
 * off, and packages that are invented or known to be unsafe. Used by every way Xroga builds on the server.
 */
import { packageReport, type PackageReport, type WantedPackage } from './packageAdvisories.js';
import { packagesOf } from './packagesAdded.js';
import { newPastedSql, newWeakSpots } from './weakSpots.js';

type Files = readonly { path: string; content: string | null }[];
/** problems can be mended in the files; notes are told to the person. */
export interface BuildInspection { problems: string[]; notes: string[] }
export type InspectBuild = (files: Files, base?: Files) => Promise<BuildInspection>;

const MOST = 150;
const record = (files: Files) => Object.fromEntries(files.flatMap((file) => (typeof file.content === 'string' ? [[file.path, file.content] as const] : [])));

export async function inspectBuild(files: Files, base: Files = [], look: (wanted: readonly WantedPackage[]) => Promise<PackageReport> = packageReport): Promise<BuildInspection> {
  const now = record(files), before = record(base), failed: string[] = [];
  // A check that fails on an odd file is said and never stops a build.
  const safely = <T>(what: string, run: () => T[]): T[] => { try { return run(); } catch { failed.push(`${what} could not be checked`); return []; } };
  const wanted = safely('Packages', () => packagesOf(now, before));
  const report = wanted.length ? await Promise.resolve().then(() => look(wanted.slice(0, MOST))).catch(() => undefined) : undefined;
  const missed = report ? [...report.unchecked, ...wanted.slice(MOST).map((item) => item.name)] : wanted.map((item) => item.name);
  const weak = safely('Weak places in the code', () => [...newWeakSpots(now, before), ...newPastedSql(now, before)]);
  return {
    problems: [...weak, ...(report?.problems ?? [])].slice(0, 12),
    notes: [...failed, ...(report?.notes ?? []), ...(missed.length ? [`Known security problems could not be looked up for: ${missed.slice(0, 6).join(', ')}${missed.length > 6 ? ` and ${missed.length - 6} more` : ''}`] : [])],
  };
}
