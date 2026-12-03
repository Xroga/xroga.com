// A catalog of public MCP servers that need no key (from mcpHQ/awesome-mcp-servers, MIT; src/agent/data/mcp-catalog-index.json, built by scripts/build-mcp-catalog-index.mjs). It
// answers "does this app or topic already have a tool server I could use instead of driving its screen?". Ranking runs on the device, so no word of the task leaves the browser.
// Discovery only: a server is used after the person approves the mcp add action, and everything it returns is third-party text that grants nothing.
import { tokens } from './aas-skills';

type Row = [name: string, provider: string, description: string, endpoint: string, category: string];
interface Index { repo: string; sha: string; count: number; rows: Row[] }
export interface McpHit { name: string; provider: string; description: string; endpoint: string; score: number }

let loaded: Promise<Index> | undefined;
const load = () => (loaded ??= import('./data/mcp-catalog-index.json').then(m => (m as unknown as { default: Index }).default));
/** Tests give the catalog from memory. */
export function setMcpCatalog(index: Index | undefined): void { loaded = index ? Promise.resolve(index) : undefined; }

/** Servers that fit a request or an app, best first: a clear name or provider hit, or at least two words of the request. */
export async function searchMcpCatalog(query: string, limit = 3): Promise<McpHit[]> {
  const index = await load();
  const words = [...new Set(tokens(query))];
  if (!words.length) return [];
  const df = new Map<string, number>();
  const docs = index.rows.map(r => {
    const name = new Set(tokens(`${r[0]} ${r[1]}`));
    const text = new Set(tokens(`${r[2]} ${r[4]}`));
    for (const t of new Set([...name, ...text])) df.set(t, (df.get(t) ?? 0) + 1);
    return { name, text };
  });
  const scored = index.rows.map((r, i) => {
    let score = 0;
    let matched = 0;
    let nameHit = false;
    for (const w of words) {
      const idf = Math.log(1 + index.rows.length / (df.get(w) ?? index.rows.length));
      if (docs[i]!.name.has(w)) { score += 3 * idf; matched++; if (idf >= 3) nameHit = true; } else if (docs[i]!.text.has(w)) { score += idf; matched++; }
    }
    return { r, score, matched, nameHit };
  });
  return scored
    .filter(x => x.score > 0 && (x.nameHit || x.matched >= 2) && x.score >= 3)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, Math.min(limit, 5)))
    .map(x => ({ name: x.r[0], provider: x.r[1], description: x.r[2], endpoint: x.r[3], score: Math.round(x.score * 100) / 100 }));
}

export const describeMcpHit = (h: McpHit) => `- ${h.name}${h.provider ? ` (${h.provider})` : ''}: ${h.description.slice(0, 160)} Address: ${h.endpoint}`;
