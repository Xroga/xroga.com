// Knowledge repositories on real pages: two live Wikipedia articles are read from their tabs, kept in a named repository on this device, and found again by what a passage says.
import { loadKnowledge, runKnowledge, saveKnowledge, KNOWLEDGE_KEY } from '../../agent/knowledge-store';
import { defineScenario, outcome } from './registry';

defineScenario({
  id: 'S7-knowledge',
  set: 'C',
  title: 'two real articles are kept in a repository and found again by their words',
  covers: 'knowledge tool: add from the open page (article text), BM25 search across passages, persistence in chrome.storage, replace by address, remove',
  async run(ctx) {
    await chrome.storage.local.remove(KNOWLEDGE_KEY);
    const map = await loadKnowledge();
    const keep = async (url: string) => {
      const tabId = await ctx.open(url);
      await new Promise(r => setTimeout(r, 1500));
      const got = await ctx.call('read', { format: 'article' });
      const tab = await chrome.tabs.get(tabId);
      return runKnowledge({ action: 'add', repo: 'animals', from: 'page' }, { map, page: async () => (got.ok ? { title: tab.title ?? url, url: tab.url ?? url, text: got.text } : undefined) });
    };
    const a = await keep('https://en.wikipedia.org/wiki/African_elephant');
    const b = await keep('https://en.wikipedia.org/wiki/Giraffe');
    await saveKnowledge(map);
    const fresh = await loadKnowledge();
    const tusk = await runKnowledge({ action: 'search', query: 'tusks ivory poaching', repo: 'animals', limit: 3 }, { map: fresh });
    const neck = await runKnowledge({ action: 'search', query: 'seven cervical vertebrae neck', limit: 3 }, { map: fresh });
    const again = await keep('https://en.wikipedia.org/wiki/Giraffe?oldid=1');
    const docs = fresh.animals?.length ?? 0;
    const checks: Record<string, boolean> = {
      kept: !a.isError && !b.isError && (fresh.animals?.length ?? 0) === 2,
      manyPassages: (fresh.animals ?? []).every(d => d.chunks.length >= 10),
      tuskFound: !tusk.isError && /elephant/i.test(tusk.hits?.[0]?.doc.title ?? '') && /tusk|ivory/i.test(tusk.hits?.[0]?.text ?? ''),
      neckFound: !neck.isError && /giraffe/i.test(neck.hits?.[0]?.doc.title ?? ''),
      persisted: docs === 2,
      replaced: /replaced the earlier copy/.test(again.text),
    };
    await chrome.storage.local.remove(KNOWLEDGE_KEY);
    return outcome(
      'both articles kept as many passages, tusks found in the elephant article, the neck in the giraffe one, the same address replaced not duplicated',
      JSON.stringify({ failed: Object.entries(checks).filter(([, v]) => !v).map(([k]) => k), passages: (fresh.animals ?? []).map(d => [d.title, d.chunks.length]), tusk: tusk.hits?.[0]?.doc.title, neck: neck.hits?.[0]?.doc.title, again: again.text.slice(0, 160) }),
      Object.values(checks).every(Boolean),
    );
  },
});
