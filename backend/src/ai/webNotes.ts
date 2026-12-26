/** Xroga's own web search, as notes for a model at work: the Builder and the computer's lead both look things up here instead of opening a browser. */
import type { TenantContext } from '../security/tenantContext.js';

export async function searchWebNotes(context: TenantContext, list: readonly string[]): Promise<string> {
  if (!list.length) return '';
  const [{ executeWorkspacePublicSearch }, { presentResearchResult }] = await Promise.all([import('./parallelApproval.js'), import('../services/integrations/researchResult.js')]);
  // Each search takes three questions at once, so more questions are more searches side by side.
  const groups = Array.from({ length: Math.ceil(list.length / 3) }, (_, index) => list.slice(index * 3, index * 3 + 3));
  const seen = new Set<string>();
  const answers = await Promise.all(groups.map((group) => executeWorkspacePublicSearch({ context, userId: context.userId, connectedAccountId: 'platform' }, group[0]!, false, undefined, group[0], group.slice(1), false).catch(() => undefined)));
  return answers.map((searched, index) => {
    const asked = groups[index]!.map((item) => `“${item}”`).join(', ');
    if (!searched) return `The web search for ${asked} did not work, so nothing is known from it.`;
    // A page found by two searches is given once.
    const sources = presentResearchResult({ ok: true, operation: 'search', result: searched.result }, undefined).sources.filter((source) => !seen.has(source.url) && seen.add(source.url)).slice(0, 6);
    return sources.map((source) => `${source.title} (${source.url})\n${source.snippet.slice(0, 1_200)}`).join('\n\n').slice(0, 9_000);
  }).filter(Boolean).join('\n\n');
}
