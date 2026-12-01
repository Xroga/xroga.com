import { staticPreview, type LocalBuild } from './localBuild';

/**
 * Puts a build without a repository into the workspace. A repository project that is open is never overwritten, and
 * a restored task fills only an empty workspace.
 */
export async function showLocalBuild(build: LocalBuild, projectId: string | null, finishedNow: boolean): Promise<void> {
  const { useProjectWorkspaceStore } = await import('@/store/useProjectWorkspaceStore');
  const workspace = useProjectWorkspaceStore.getState();
  if (workspace.activeProjectContext || !finishedNow && (workspace.projectFiles.length || workspace.commitSha || workspace.deployUrl)) return;
  const preview = Boolean(staticPreview(build.files));
  workspace.applyBuild({
    projectId,
    projectName: build.projectName ?? 'Your project',
    html: '',
    css: '',
    js: '',
    projectFiles: build.files.map(file => ({ ...file, flag: 'generated' as const })),
    replaceProjectFiles: true,
    deployUrl: null,
    githubRepoUrl: null,
    commitSha: null,
    reviewBranch: null,
    openPreview: preview,
    terminalLine: build.verified ? 'Files are ready in this browser.' : 'Files are ready in this browser. They are not verified: try them before relying on them.',
  });
  if (!preview) useProjectWorkspaceStore.getState().setActiveTab('files');
}
