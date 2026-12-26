// Search over saved conversations: the words of the title and of what was said (the person's messages and the agent's replies), ranked, with prefixes and one-letter
// typos allowed. The title counted only before; "the supplier invoice task" is now found from a word in the conversation. The ranking is MiniSearch's idea (field weights,
// prefix and fuzzy matching, every word must match), written here without a new dependency. Everything stays on this computer.
import type { Conversation } from './types';

const TITLE_WEIGHT = 4;
const BODY_CHARS = 6000;

export interface SearchDoc { id: string; title: string; body: string; updatedAt: string }

export const words = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Whether a and b differ by at most one inserted, deleted or changed letter. */
export function withinOne(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** How well one query word matches a field's words: whole word 3, start of a word 2, inside a word 1, a typo of a word 0.8, none 0. */
export function wordScore(q: string, field: string[]): number {
  let best = 0;
  for (const w of field) {
    if (w === q) return 3;
    if (w.startsWith(q)) best = Math.max(best, 2);
    else if (q.length >= 3 && w.includes(q)) best = Math.max(best, 1);
    else if (q.length >= 5 && withinOne(q, w)) best = Math.max(best, 0.8);
  }
  return best;
}

export function rankDocs(docs: SearchDoc[], query: string): SearchDoc[] {
  const q = words(query);
  if (!q.length) return [...docs].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const scored: Array<{ d: SearchDoc; score: number }> = [];
  for (const d of docs) {
    const title = words(d.title), body = words(d.body);
    let total = 0;
    let all = true;
    for (const w of q) {
      const s = Math.max(wordScore(w, title) * TITLE_WEIGHT, wordScore(w, body));
      if (!s) { all = false; break; }
      total += s;
    }
    if (all) scored.push({ d, score: total });
  }
  return scored.sort((a, b) => b.score - a.score || b.d.updatedAt.localeCompare(a.d.updatedAt)).map(x => x.d);
}

const cache = new Map<string, { updatedAt: string; body: string }>();
export const clearSearchCache = (): void => cache.clear();

/** The text of a conversation worth searching: what the person and the agent wrote, not tool output or the agent's notes. */
async function bodyOf(c: Conversation, entriesOf: (id: string) => Promise<Array<{ type: string; message?: { role: string; parts: Array<{ type: string; text?: string }> }; appOwned?: unknown }>>): Promise<string> {
  const hit = cache.get(c.id);
  if (hit && hit.updatedAt === c.updatedAt) return hit.body;
  let body = '';
  for (const e of await entriesOf(c.id)) {
    if (e.type !== 'message' || e.appOwned || !e.message || (e.message.role !== 'user' && e.message.role !== 'assistant')) continue;
    for (const p of e.message.parts) if (p.type === 'text' && p.text) body += `${p.text}\n`;
    if (body.length >= BODY_CHARS) break;
  }
  body = body.slice(0, BODY_CHARS);
  cache.set(c.id, { updatedAt: c.updatedAt, body });
  return body;
}

export async function searchConversations(all: Conversation[], query: string, entriesOf: Parameters<typeof bodyOf>[1]): Promise<Conversation[]> {
  if (!words(query).length) return all;
  const docs = await Promise.all(all.map(async c => ({ id: c.id, title: c.title, body: await bodyOf(c, entriesOf), updatedAt: c.updatedAt })));
  const order = new Map(rankDocs(docs, query).map((d, i) => [d.id, i]));
  return all.filter(c => order.has(c.id)).sort((a, b) => order.get(a.id)! - order.get(b.id)!);
}
