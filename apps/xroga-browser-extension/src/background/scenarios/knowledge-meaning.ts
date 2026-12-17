// Knowledge search by meaning, with the real on-device model (MiniLM): two live Wikipedia articles are kept with their meaning vectors, and questions that share few words with the text find
// the right article and passage anyway.
import { embedOnDevice } from '../../extension/embed';
import { KNOWLEDGE_KEY, loadKnowledge, runKnowledge, saveKnowledge } from '../../agent/knowledge-store';
import { defineScenario, outcome } from './registry';

defineScenario({
  id: 'S8-knowledge-meaning',
  set: 'C',
  title: 'a paraphrased question finds the right passage of a real article by its meaning',
  covers: 'knowledge: MiniLM embeddings in the offscreen document, int8 vectors kept with the passages, cosine plus word ranking fused',
  async run(ctx) {
    await chrome.storage.local.remove(KNOWLEDGE_KEY);
    const map = await loadKnowledge();
    const t0 = Date.now();
    const keep = async (url: string) => {
      const tabId = await ctx.open(url);
      await new Promise(r => setTimeout(r, 1500));
      let got = await ctx.call('read', { format: 'article' });
      // a real article is long: read again until the whole page is there
      for (let i = 0; i < 6 && (got.text?.length ?? 0) < 20_000; i++) {
        await new Promise(r => setTimeout(r, 1500));
        got = await ctx.call('read', { format: 'article' });
      }
      const tab = await chrome.tabs.get(tabId);
      return runKnowledge({ action: 'add', repo: 'animals', from: 'page' }, { map, embed: embedOnDevice, page: async () => (got.ok ? { title: tab.title ?? url, url: tab.url ?? url, text: got.text } : undefined) });
    };
    const a = await keep('https://en.wikipedia.org/wiki/African_elephant');
    const b = await keep('https://en.wikipedia.org/wiki/Giraffe');
    await saveKnowledge(map);
    const fresh = await loadKnowledge();
    const ask = (query: string) => runKnowledge({ action: 'search', query, limit: 3 }, { map: fresh, embed: embedOnDevice });
    const tall = await ask('how high does the tallest land animal grow');
    const teeth = await ask('enormous front teeth that stick out of the mouth');
    const vecs = (fresh.animals ?? []).map(d => [d.title, d.chunks.length, d.vecs?.length ?? 0]);
    await chrome.storage.local.remove(KNOWLEDGE_KEY);
    const meaningUsed = [tall, teeth].some(r => r.hits?.some(h => h.via === 'meaning' || h.via === 'both'));
    const checks: Record<string, boolean> = {
      kept: !a.isError && !b.isError && /searchable by meaning/.test(a.text) && /searchable by meaning/.test(b.text),
      vectorsForEveryPassage: vecs.length === 2 && vecs.every(v => v[1] === v[2] && (v[1] as number) >= 10),
      tallFindsGiraffe: !tall.isError && /giraffe/i.test(tall.hits?.[0]?.doc.title ?? ''),
      teethFindsElephant: !teeth.isError && /elephant/i.test(teeth.hits?.[0]?.doc.title ?? ''),
      meaningUsed,
    };
    return outcome(
      'both articles kept with vectors; the tallest-animal question finds the giraffe article and the teeth question the elephant article, with meaning in the ranking',
      JSON.stringify({ failed: Object.entries(checks).filter(([, v]) => !v).map(([k]) => k), seconds: Math.round((Date.now() - t0) / 1000), vecs, tall: tall.hits?.slice(0, 2).map(h => [h.doc.title, h.via, h.text.slice(0, 90)]), teeth: teeth.hits?.slice(0, 2).map(h => [h.doc.title, h.via, h.text.slice(0, 90)]) }),
      Object.values(checks).every(Boolean),
    );
  },
});
