import type { TenantContext } from '../security/tenantContext.js';

export interface BrowserSearchResult { title: string; url: string; snippet: string; date?: string }
export type BrowserSearch = (context: TenantContext, query: string) => Promise<BrowserSearchResult[]>;

/** Snippets are long enough to carry the contact details a results page shows, which is often all a lead task needs. */
const SNIPPET_CHARS = 1_500;

export function browserSearchResults(results: readonly { url: string; title?: string; publish_date: string | null; excerpts: string[] }[]): BrowserSearchResult[] {
  return results.flatMap((item) => {
    if (!/^https?:\/\//i.test(item.url)) return [];
    return [{ title: (item.title ?? '').trim().slice(0, 300), url: item.url, snippet: item.excerpts.join('\n').slice(0, SNIPPET_CHARS),
      ...(item.publish_date ? { date: item.publish_date } : {}) }];
  });
}

/** The same admitted, reserved and settled public search the Workspace uses. Results are untrusted web text. */
export const defaultBrowserSearch: BrowserSearch = async (context, query) => {
  const { executeWorkspacePublicSearch } = await import('../ai/parallelApproval.js');
  const found = await executeWorkspacePublicSearch({ context, userId: context.userId, connectedAccountId: 'platform' },
    query, false, undefined, query, [], false);
  const results = (found?.result as { results?: Parameters<typeof browserSearchResults>[0] } | undefined)?.results;
  return results ? browserSearchResults(results) : [];
};
