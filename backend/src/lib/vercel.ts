import { getSecret } from '../config/envSecrets.js';
import { randomUUID } from 'node:crypto';
import { containsCredentialSecretText } from '../security/egress/dataClassification.js';
import { pollTiming, pollUntil } from './pollUntil.js';
import {publishingProviderRequest as fetch,PublishingUnavailable,RELEASE_MARK,snapshotPublishingSource} from './publishingProviderRequest.js';

interface VercelDeployment {
  id: string;
  url: string;
  readyState: string;
  alias?: string[];
  aliasAssigned?: number | boolean | null;
  aliasError?: unknown;
  errorMessage?: string | null;
}

/**
 * A release that may exist or may still go live, but could not be confirmed. The caller must not publish again:
 * that could put a second copy live.
 */
export class VercelReleaseUnresolved extends Error {
  constructor(message: string, readonly deployUrl = '', readonly deploymentId?: string) {
    super(message);
    this.name = 'VercelReleaseUnresolved';
  }
}

const https = (url: string) => (url.startsWith('http') ? url : `https://${url}`);
const RECONCILE_MS = 10_000;
/** A finished build whose public address does not yet point at it is given this long. */
const ALIAS_WAIT_MS = 30_000;

export interface VercelFile {
  file: string;
  data: string;
}

export type VercelFramework = 'nextjs' | 'vite' | 'null' | null;

export interface DeploySiteOptions {
  /** Prefer user's personal account — only pass teamId when known for that user. */
  teamId?: string | null;
  framework?: VercelFramework;
  /** When true, upload full source tree (framework build). */
  sourceDeploy?: boolean;
  /** Production updates the project alias; preview returns an isolated deployment URL. */
  target?: 'production' | 'preview';
}

/**
 * Xroga's shared preview project must stay public because its generated deployment
 * URLs are the customer-facing result. Keep this separate from user-owned projects:
 * their deployment-protection policy is never changed by Xroga.
 */
export async function ensureManagedVercelProjectPublic(projectName: string): Promise<void> {
  const token = getSecret('VERCEL_API_KEY');
  if (!token) throw new Error('VERCEL_API_KEY not configured');

  const query = teamQuery(process.env.VERCEL_TEAM_ID ?? undefined);
  const response = await fetch(
    `https://api.vercel.com/v9/projects/${encodeURIComponent(projectName)}${query}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ssoProtection: null }),
    },
  );

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 200);
    throw new Error(
      `Vercel managed preview publishing setup failed: ${response.status}${detail ? ` ${detail}` : ''}`,
    );
  }

  const project = (await response.json()) as { ssoProtection?: unknown };
  if (project.ssoProtection != null) {
    throw new Error('Vercel managed preview publishing setup did not disable deployment protection');
  }
}

function teamQuery(teamId?: string): string {
  return teamId ? `?teamId=${encodeURIComponent(teamId)}` : '';
}

export async function deployStaticSite(
  projectName: string,
  files: VercelFile[],
  opts?: DeploySiteOptions,
): Promise<{ deployUrl: string; deploymentId: string }> {
  const token = getSecret('VERCEL_API_KEY');
  if (!token) {
    throw new Error('VERCEL_API_KEY not configured');
  }
  return deployStaticSiteWithToken(projectName, files, token, {
    ...opts,
    // Platform key may use platform team
    teamId: opts?.teamId ?? process.env.VERCEL_TEAM_ID ?? null,
  });
}

/** Deploy through the user's Vercel App OAuth authorization (their account/project). */
export async function deployStaticSiteWithToken(
  projectName: string,
  files: VercelFile[],
  token: string,
  opts?: DeploySiteOptions,
): Promise<{ deployUrl: string; deploymentId: string }> {
  files=snapshotPublishingSource(files.map(file=>({path:file.file,content:file.data}))).map(file=>({file:file.path,data:file.content}));
  // Do NOT fall back to process.env.VERCEL_TEAM_ID for user tokens —
  // that is the Xroga platform team and breaks personal-account deploys.
  const teamId = opts?.teamId || undefined;
  const query = teamQuery(teamId);
  const mark = randomUUID();
  const framework =
    opts?.framework === 'null' || opts?.framework === null || opts?.framework === undefined
      ? null
      : opts.framework;

  const body: Record<string, unknown> = {
    name: projectName,
    files,
    meta: { [RELEASE_MARK]: mark },
    projectSettings: {
      framework,
      ...(framework === 'nextjs'
        ? {
            buildCommand: 'npm run build',
            installCommand: 'npm install',
            outputDirectory: '.next',
          }
        : framework === 'vite'
          ? { buildCommand: 'npm run build', installCommand: 'npm install' }
          : {}),
    },
    // Vercel creates a Preview deployment when target is omitted. This matters for
    // Xroga's shared managed project because one build must never replace another.
    ...(opts?.target === 'preview' ? {} : { target: 'production' }),
  };

  let response: Response;
  try {
    response = await fetch(`https://api.vercel.com/v13/deployments${query}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch (error) {
    if (!(error instanceof PublishingUnavailable)) throw error;
    const found = await findRelease(token, mark, teamId);
    if (found) return found;
    throw new Error('Vercel deploy failed: Vercel did not answer, and no release was created.');
  }
  // A gateway can fail after Vercel accepted the files.
  if (response.status >= 500) {
    const found = await findRelease(token, mark, teamId);
    if (found) return found;
  }

  if (!response.ok) {
    const errText = await response.text();
    // Next/Vite: do NOT silently fall back to static — that ships a fake "live" site.
    if (framework === 'nextjs' || framework === 'vite') {
      throw new Error(
        `Vercel ${framework} deploy failed (no silent static fallback): ${response.status} ${errText.slice(0, 280)}`,
      );
    }
    throw new Error(`Vercel deploy failed: ${response.status} ${errText.slice(0, 200)}`);
  }

  const deployment = (await response.json().catch(() => null)) as VercelDeployment | null;
  if (typeof deployment?.id === 'string' && typeof deployment.url === 'string') return { deployUrl: https(deployment.url), deploymentId: deployment.id };
  // Accepted, but the reply cannot be read: the release exists somewhere and must not be made again.
  const found = await findRelease(token, mark, teamId);
  if (found) return found;
  throw new VercelReleaseUnresolved('Vercel accepted the release but its reply could not be read. Check your Vercel project before publishing again.');
}

/** Finds the release a lost reply belonged to. Null: Vercel answered and has none. Throws when that cannot be told. */
async function findRelease(token: string, mark: string, teamId?: string): Promise<{ deployUrl: string; deploymentId: string } | null> {
  let answered = false;
  const found = await pollUntil(async () => {
    try {
      const res = await fetch(`https://api.vercel.com/v6/deployments?meta-${RELEASE_MARK}=${mark}${teamId ? `&teamId=${encodeURIComponent(teamId)}` : ''}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const list = (res.ok ? await res.json().catch(() => null) : null) as { deployments?: Array<{ uid?: string; url?: string; meta?: Record<string, unknown> }> } | null;
      answered = Array.isArray(list?.deployments);
      if (!answered) return undefined;
      // The mark is checked here too: a filter the provider ignored must not hand back someone's other release.
      return list!.deployments!.find((one) => one.meta?.[RELEASE_MARK] === mark && one.uid && one.url);
    } catch (error) {
      if (!(error instanceof PublishingUnavailable)) throw error;
      answered = false;
      return undefined;
    }
  }, RECONCILE_MS);
  if (found) return { deployUrl: https(found.url!), deploymentId: found.uid! };
  if (!answered) throw new VercelReleaseUnresolved('Vercel did not confirm whether the release was created. Check your Vercel project before publishing again.');
  return null;
}

/**
 * Waits for the build to finish and returns its address. Throws with Vercel's own reason when the build failed or was
 * cancelled, and `VercelReleaseUnresolved` when it is still building or can no longer be read.
 */
export async function pollDeploymentReady(
  deploymentId: string,
  fallbackUrl: string,
  authToken?: string,
  maxWaitMs = 180_000,
  teamId?: string | null,
): Promise<string> {
  const token = authToken ?? getSecret('VERCEL_API_KEY');
  const resolvedTeam =
    teamId ?? (authToken ? undefined : process.env.VERCEL_TEAM_ID) ?? undefined;
  if (!token) return fallbackUrl;

  const query = teamQuery(resolvedTeam);
  let built: VercelDeployment | undefined;
  const check = async (): Promise<string | undefined> => {
    let res: Response;
    try {
      res = await fetch(`https://api.vercel.com/v13/deployments/${deploymentId}${query}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (error) {
      // One missed answer says nothing about the build, so it is asked again.
      if (error instanceof PublishingUnavailable) return undefined;
      throw error;
    }
    if (res.status === 401 || res.status === 403) {
      throw new VercelReleaseUnresolved(`The release was created, but Vercel refused to show its status (${res.status}).`, fallbackUrl, deploymentId);
    }
    if (!res.ok) return undefined;
    const dep = (await res.json().catch(() => null)) as VercelDeployment | null;
    if (!dep || typeof dep.url !== 'string') return undefined;
    if (['ERROR', 'CANCELED', 'DELETED'].includes(dep.readyState)) {
      const reason = typeof dep.errorMessage === 'string' ? dep.errorMessage.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
      const what = dep.readyState === 'ERROR' ? 'the build failed' : dep.readyState === 'CANCELED' ? 'the build was cancelled' : 'the release was deleted';
      throw new Error(`Vercel deploy failed: ${what}${reason && !containsCredentialSecretText(reason) ? `: ${reason}` : '.'}`);
    }
    if (dep.readyState !== 'READY') return undefined;
    built = dep;
    const alias = dep.alias?.[0];
    if (!alias || dep.aliasError) return https(dep.url);
    // Until the address points at this release it still serves the one before.
    return dep.aliasAssigned === null || dep.aliasAssigned === false ? undefined : https(alias);
  };

  const started = pollTiming.now();
  const url = await pollUntil(async () => {
    const ready = await check();
    if (ready) return ready;
    return built ? '' : undefined;
  }, maxWaitMs);
  if (url) return url;
  if (built) return (await pollUntil(check, Math.min(ALIAS_WAIT_MS, Math.max(0, maxWaitMs - (pollTiming.now() - started))))) ?? https(built.url);
  throw new VercelReleaseUnresolved('Vercel is still building this release, so it has not been checked yet.', fallbackUrl, deploymentId);
}
