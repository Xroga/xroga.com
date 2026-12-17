// `web_search` answered by a search service where there is one, and by the browser's own results pages where there is not.
import type { SearchHit } from '@src/browser-control/probe/source';
import { describeHits } from '@src/browser-control/core/tools/web-search';
import type { LayerPort } from './ports';

export type Search = (query: string, signal?: AbortSignal) => Promise<SearchHit[] | undefined>;

export function withServerSearch(layer: LayerPort, search: Search): LayerPort {
  return {
    ...layer,
    call: async (tool, args, signal) => {
      const query = tool === 'web_search' ? String(args.query ?? '').trim() : '';
      const hits = query ? await search(query, signal) : undefined;
      if (!hits?.length) return layer.call(tool, args, signal);
      const shown = hits.slice(0, Number(args.limit) || 10);
      const [head, ...rest] = describeHits('Xroga search', query, shown);
      return {
        ok: true,
        data: { engine: 'xroga', query, hits: shown },
        text: `${head}\n${layer.wrap(rest.join('\n'), { site: 'web search' })}`,
      };
    },
  };
}
