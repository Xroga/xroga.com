import type { SwarmTodoItem } from '@/lib/swarm';
import { getSelectedRepoContext } from '@/lib/repoContext';

export interface BuildTodoDef {
  id: string;
  label: string;
}

function isUpdatePrompt(prompt: string): boolean {
  return /\b(update|change|fix|modify|edit|adjust|tweak|add\s+a|remove|replace)\b/i.test(prompt);
}

/**
 * Compact real job statuses — no theater labels (Convert request / File plan / etc.).
 * Ids stay aligned to backend pipeline mapping in mergeBuildTodos.
 */
export function buildTodosForPrompt(userPrompt: string, opts?: { hasSelectedRepo?: boolean }): BuildTodoDef[] {
  const hasSelectedRepo =
    opts?.hasSelectedRepo ?? Boolean(getSelectedRepoContext()?.repo?.includes('/'));
  const update = isUpdatePrompt(userPrompt.trim());

  return [
    { id: 'github', label: hasSelectedRepo ? 'Open your project' : 'Understand your request' },
    { id: 'analyze', label: update ? 'Find what to change' : 'Work out what to build' },
    { id: 'plan', label: update ? 'Read the affected files' : 'Design the pages and files' },
    { id: 'code-gen', label: update ? 'Change the code' : 'Write the code' },
    { id: 'verify', label: 'Review and test' },
    { id: 'github-push', label: 'Save to GitHub if asked' },
    { id: 'live-deploy', label: 'Publish if asked' },
  ];
}

export function seedBuildTodos(userPrompt = ''): SwarmTodoItem[] {
  const hasSelectedRepo = Boolean(getSelectedRepoContext()?.repo?.includes('/'));
  const defs = buildTodosForPrompt(userPrompt, { hasSelectedRepo });
  const firstActiveId = hasSelectedRepo
    ? defs.find((x) => x.id !== 'github')?.id
    : defs[0]?.id;
  return defs.map((d) => {
    if (d.id === 'github' && hasSelectedRepo) {
      return { id: d.id, label: d.label, status: 'done' as const };
    }
    return {
      id: d.id,
      label: d.label,
      status: d.id === firstActiveId ? ('active' as const) : ('pending' as const),
    };
  });
}

/** @deprecated Use buildTodosForPrompt */
export const BUILD_DEFAULT_TODO_DEFS = buildTodosForPrompt('');
