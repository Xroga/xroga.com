import { executeWorkspacePublicSearch } from './parallelApproval.js';
import { presentResearchResult } from '../services/integrations/researchResult.js';
import type { TenantContext } from '../security/tenantContext.js';

/**
 * One bounded public web search for the names that still have no photo. It uses the same admission, privacy checks and
 * spending record as the answer's own search; only the page addresses are used.
 */
export function pictureSearch(context: TenantContext, userId: string, onPages?: (pages: Array<{ url: string; title: string }>) => void) {
  return async (names: string[], signal: AbortSignal): Promise<string[]> => {
    const [first, ...rest] = names;
    if (!first) return [];
    try {
      const searched = await executeWorkspacePublicSearch({ context, userId, connectedAccountId: 'platform' },
        first, false, signal, first, rest, false);
      const sources = searched ? presentResearchResult({ ok: true, operation: 'search', result: searched.result }, undefined).sources : [];
      onPages?.(sources.map(source => ({ url: source.url, title: source.title })));
      return sources.map(source => source.url);
    } catch (error) {
      console.warn('[picture-search] unavailable:', error instanceof Error ? error.name : 'unknown');
      return [];
    }
  };
}
