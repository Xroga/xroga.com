/**
 * Why the last checks of a branch failed on GitHub: every failing check of its newest commit, with the part of the log
 * that says why. The idea is GitHub's own MCP server (MIT; written here, no code copied): only the failing jobs, only the
 * end that matters. Unlike it, the lines are taken from before the error, because a log goes on with cleaning up.
 */
import { requireResourceOwner, requireTenantContext, type TenantContext } from '../../security/tenantContext.js';
import { boundedPublicGet } from '../../security/boundedPublicGet.js';

export const isChecksLine = (line: string): boolean => /^(?:github\s+)?checks$/i.test(line.trim());

const FAILED = new Set(['failure', 'timed_out', 'startup_failure', 'action_required']);
const LOGS_AT_ONCE = 5;
const STEP_LINES = 80;

/** The errors a job log names and what the failing step printed before the first of them. */
export function failingPart(log: string): string {
  const lines = log.replace(/^\uFEFF/, '').split(/\r?\n/).map((line) => line.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z ?/, '').replace(/\u001b\[[\d;?]*[A-Za-z]/g, '').slice(0, 600));
  const errors = lines.flatMap((line, index) => (line.startsWith('##[error]') ? [index] : []));
  if (!errors.length) return lines.filter((line) => line.trim()).slice(-STEP_LINES).join('\n');
  // The step begins at its own "Run" heading; what was printed before that belongs to a step that passed.
  const end = errors.find((index) => /^##\[error\]Process completed with exit code/.test(lines[index]!)) ?? errors[0]!;
  let start = end;
  while (start > 0 && !lines[start]!.startsWith('##[group]Run ')) start--;
  const command = lines[start]!.startsWith('##[group]Run ') ? `Step: ${lines[start]!.slice(13)}` : '';
  const printedFrom = Math.max(start + 1, end - STEP_LINES);
  const printed = lines.slice(printedFrom, end + 1).filter((line) => line.trim() && !/^##\[(?:group|endgroup)\]/.test(line));
  const elsewhere = errors.filter((index) => index < printedFrom || index > end).map((index) => lines[index]!);
  return [command, ...new Set(elsewhere.slice(0, 40)), ...printed].filter(Boolean).join('\n').replace(/##\[error\]/g, 'error: ');
}

interface CheckRun { id: number; name: string; status?: string; conclusion?: string | null; app?: { slug?: string } | null; output?: { title?: string | null; summary?: string | null; annotations_count?: number } | null }
interface CommitStatus { context: string; state: string; description?: string | null }
export interface ChecksRead { json: (path: string) => Promise<unknown>; jobLog: (id: number) => Promise<string> }

export async function describeChecks(repository: string, branch: string, read: ChecksRead): Promise<string> {
  const at = `/repos/${repository}/commits/${encodeURIComponent(branch)}`;
  // Apps report either way: GitHub Actions as check runs, many hosting services as statuses.
  const [checks, statuses] = await Promise.all([
    read.json(`${at}/check-runs?filter=latest&per_page=100`).then(async (got) => {
      const first = got as { total_count?: number; check_runs?: CheckRun[] };
      // A large project has several hundred checks, and the one that failed may be on any page.
      const pages = await Promise.all(Array.from({ length: Math.min(9, Math.ceil((first.total_count ?? 0) / 100) - 1) }, (_, page) =>
        read.json(`${at}/check-runs?filter=latest&per_page=100&page=${page + 2}`).then((more) => (more as { check_runs?: CheckRun[] }).check_runs ?? []).catch(() => [])));
      return { ...first, check_runs: [...(first.check_runs ?? []), ...pages.flat()] };
    }).catch(() => undefined),
    read.json(`${at}/status?per_page=100`).then((got) => (got as { statuses?: CommitStatus[] }).statuses ?? []).catch(() => undefined),
  ]);
  if (!checks && !statuses) return `The checks of ${repository} (${branch}) could not be read on GitHub, so it is not known what failed. Do not guess; say so.`;
  const runs = checks?.check_runs ?? [];
  const unread = [!checks && 'its check runs', !statuses && 'its commit statuses', checks && (checks.total_count ?? 0) > runs.length && `${checks.total_count! - runs.length} more checks`].filter(Boolean);
  const failed = runs.filter((run) => FAILED.has(run.conclusion ?? ''));
  const failedStatuses = (statuses ?? []).filter((one) => one.state === 'failure' || one.state === 'error');
  const cancelled = runs.filter((run) => run.conclusion === 'cancelled').length;
  const waiting = runs.filter((run) => run.status !== 'completed').length + (statuses ?? []).filter((one) => one.state === 'pending').length;
  const all = runs.length + (statuses ?? []).length;
  const head = `GitHub checks of the newest commit on ${branch}: ${all ? `${failed.length + failedStatuses.length} of ${all} failed${cancelled ? `, ${cancelled} cancelled` : ''}${waiting ? `, ${waiting} still running` : ''}` : 'none were run'}.${unread.length ? ` Could not be read: ${unread.join(', ')}.` : ''}`;
  const told = await Promise.all(failed.map(async (run, index) => {
    const title = `${run.name} (${run.conclusion})`;
    const own = [run.output?.title, run.output?.summary].filter(Boolean).join('\n').slice(0, 3_000);
    if (index >= LOGS_AT_ONCE) return `${title}${own ? `\n${own}` : ': its log was not read here, fix the ones above first'}`;
    const [log, notes] = await Promise.all([
      run.app?.slug === 'github-actions' ? read.jobLog(run.id).then(failingPart).catch(() => 'Its log could not be read.') : '',
      run.output?.annotations_count ? read.json(`/repos/${repository}/check-runs/${run.id}/annotations?per_page=50`).then((got) => (got as Array<{ path?: string; start_line?: number; annotation_level?: string; message?: string }>)
        .filter((one) => one.annotation_level === 'failure' && !/^Process completed with exit code/.test(one.message ?? ''))
        .map((one) => `${one.path ?? ''}${one.start_line ? `:${one.start_line}` : ''} ${(one.message ?? '').slice(0, 500)}`).join('\n')).catch(() => '') : '',
    ]);
    return [title, own, notes, log.length > 8_000 ? `…${log.slice(-8_000)}` : log].filter(Boolean).join('\n');
  }));
  return [head, ...told, ...failedStatuses.map((one) => `${one.context} (${one.state})${one.description ? `: ${one.description}` : ''}`)].join('\n\n');
}

/** Read with the person's own GitHub connection; nothing is started, repeated or changed there. */
export async function readRepositoryChecks(userId: string, repoName: string, branch: string, tenantContext?: TenantContext): Promise<string> {
  requireResourceOwner(requireTenantContext(tenantContext), userId);
  const [{ createGitHubSourceReader }, { getGitHubToken }] = await Promise.all([import('./githubSourceRead.js'), import('./githubAuth.js')]);
  const token = await getGitHubToken(userId);
  if (!token) return 'GitHub is not connected, so its checks could not be read.';
  // One refused read ends a reader for good, so a log that may not be read must not take the other answers with it.
  const reader = () => createGitHubSourceReader(userId, token, repoName, tenantContext);
  return describeChecks(repoName, branch, {
    json: async (path) => {
      const response = await (await reader()).request(token, path);
      if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
      return response.json();
    },
    jobLog: async (id) => {
      const address = await (await reader()).jobLogAddress(token, id);
      return (await boundedPublicGet(address, { maxBytes: 32 * 1024 * 1024, timeoutMs: 20_000, maxRedirects: 0 })).bytes.toString('utf8');
    },
  });
}
