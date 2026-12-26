/**
 * A project from the person's computer handed to Xroga's own GitHub publishing (the one Builder uses). Nothing is written to GitHub here:
 * the exact files, repository and branch are sealed into the review the person approves, and only that is then pushed and checked.
 */
import { z } from 'zod';
import type { TenantContext } from '../security/tenantContext.js';
import type { GitHubPushOptions, GitHubPushResult, ProjectFile } from '../services/integrations/githubDeploy.js';

export const githubSchema = z.object({
  name: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{1,60}$/),
  /** An existing repository as owner/name. Without it a new one is made. */
  repository: z.string().regex(/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9_.-]{1,100}$/).optional(),
  public: z.boolean().optional(),
  files: z.array(z.object({ path: z.string().min(1).max(260), content: z.string() }).strict()).min(1).max(1000),
}).strict();
export type GithubRequest = z.infer<typeof githubSchema>;

export class GithubRefused extends Error {}
export interface GithubDeps {
  connected(userId: string): Promise<boolean>;
  /** The project the sealed source is kept in; a review alone holds only small ones. */
  project(context: TenantContext, name: string): Promise<string>;
  push(userId: string, files: ProjectFile[], options: GitHubPushOptions): Promise<GitHubPushResult>;
}

export async function handToGithub(context: TenantContext, body: GithubRequest, deps: GithubDeps) {
  if (!await deps.connected(context.userId)) throw new GithubRefused('GitHub is not connected to Xroga yet. The person connects it once in Connect Apps (GitHub), then this works.');
  const projectId = await deps.project(context, body.name);
  let result: GitHubPushResult;
  try {
    result = await deps.push(context.userId, body.files, { tenantContext: context, projectId, slug: body.name, visibility: body.public ? 'public' : 'private',
      ...(body.repository ? { targetRepo: body.repository, allowEmptyBootstrap: true } : { newRepository: true }) });
  } catch (error) {
    const code = (error as { code?: string } | null)?.code ?? (error instanceof Error ? error.message : '');
    if (/SECRET_EGRESS/.test(code)) throw new GithubRefused('A key or password is written in these files, so they were not sent. Move it to a .env file or a setting, then try again.');
    if (/GITHUB_PUBLICATION/.test(code)) throw new GithubRefused(body.repository ? `${body.repository} cannot be written to with this GitHub connection, or its main branch could not be read.` : 'GitHub did not allow this account to prepare the repository. Reconnect GitHub in Connect Apps.');
    throw error;
  }
  return { repository: result.repoName, address: result.repoUrl, branch: result.branch, review: result.needsConfirmation ? (result as { reviewUrl?: string }).reviewUrl : undefined };
}
