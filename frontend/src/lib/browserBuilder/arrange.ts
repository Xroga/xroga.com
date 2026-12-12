/** The blocks of a page that can be put in another order, read straight from its source so nothing else is rewritten. */
export interface PageBlock { start: number; end: number; label: string }

const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/i;
const BLOCK = /^(header|nav|main|section|article|aside|footer|div|form|figure|ul|ol|table|h[1-6])$/i;

function children(html: string, from: number, to: number): Array<PageBlock & { tag: string; open: number; close: number }> {
  const tags = /<!--[\s\S]*?-->|<(script|style|textarea)\b[^>]*>[\s\S]*?<\/\1\s*>|<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
  tags.lastIndex = from;
  const found: Array<PageBlock & { tag: string; open: number; close: number }> = [];
  let depth = 0, start = 0, open = 0, tag = '';
  for (let hit = tags.exec(html); hit && hit.index < to; hit = tags.exec(html)) {
    const [whole, , closing, name, rest] = hit;
    if (!name || VOID.test(name) || rest?.endsWith('/')) continue;
    if (!closing) {
      if (!depth) { start = hit.index; open = tags.lastIndex; tag = name.toLowerCase(); }
      depth += 1;
    } else if (depth && !--depth) {
      const inner = html.slice(open, hit.index);
      const heading = /<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i.exec(html.slice(start, tags.lastIndex))?.[1];
      const words = (heading ?? inner).replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
      if (BLOCK.test(tag)) found.push({ start, end: start + (tags.lastIndex - start), label: words || tag, tag, open, close: tags.lastIndex - whole.length });
    }
  }
  return found;
}

/** Steps into the page's single wrapper (main or a div), so what is offered are the sections a reader sees. */
export function pageBlocks(html: string): PageBlock[] {
  const body = /<body\b[^>]*>/i.exec(html);
  if (!body) return [];
  const from = body.index + body[0].length;
  let to = html.lastIndexOf('</body>');
  if (to < from) to = html.length;
  let found = children(html, from, to);
  while (found.length) {
    const main = found.find((block) => block.tag === 'main') ?? (found.length === 1 ? found[0] : undefined);
    const inner = main ? children(html, main.open, main.close) : [];
    if (inner.length < 2) break;
    found = inner;
  }
  return found.length > 1 ? found.map(({ start, end, label }) => ({ start, end, label })) : [];
}

export function moveBlock(html: string, from: number, to: number): string {
  const blocks = pageBlocks(html);
  if (from === to || !blocks[from] || !blocks[to]) return html;
  const order = blocks.map((block) => html.slice(block.start, block.end));
  order.splice(to, 0, ...order.splice(from, 1));
  return order.reduceRight((page, text, i) => page.slice(0, blocks[i]!.start) + text + page.slice(blocks[i]!.end), html);
}
