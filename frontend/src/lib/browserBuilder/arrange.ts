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

type Read = (source: string) => PageBlock[];

export function moveBlock(html: string, from: number, to: number, read: Read = pageBlocks): string {
  const blocks = read(html);
  if (from === to || !blocks[from] || !blocks[to]) return html;
  const order = blocks.map((block) => html.slice(block.start, block.end));
  order.splice(to, 0, ...order.splice(from, 1));
  return order.reduceRight((page, text, i) => page.slice(0, blocks[i]!.start) + text + page.slice(blocks[i]!.end), html);
}

/** Ready-made blocks a person can drag into a page. Plain markup that takes the page's own styles. */
export const BLOCKS: ReadonlyArray<{ name: string; html: string }> = [
  { name: 'Heading and text', html: '<section>\n  <h2>New heading</h2>\n  <p>Say what this part is about.</p>\n</section>' },
  { name: 'Button', html: '<section>\n  <p><a href="#" role="button">Get started</a></p>\n</section>' },
  { name: 'Three cards', html: '<section style="display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr))">\n  <article><h3>First</h3><p>A short line.</p></article>\n  <article><h3>Second</h3><p>A short line.</p></article>\n  <article><h3>Third</h3><p>A short line.</p></article>\n</section>' },
  { name: 'Two columns', html: '<section style="display:grid;gap:2rem;grid-template-columns:repeat(auto-fit,minmax(18rem,1fr))">\n  <div><h2>Left</h2><p>Text.</p></div>\n  <div><h2>Right</h2><p>Text.</p></div>\n</section>' },
  { name: 'Questions and answers', html: '<section>\n  <h2>Questions</h2>\n  <details><summary>A common question</summary><p>The answer.</p></details>\n  <details><summary>Another question</summary><p>The answer.</p></details>\n</section>' },
  { name: 'Contact form', html: '<section>\n  <h2>Contact</h2>\n  <form action="mailto:you@example.com" method="post" enctype="text/plain">\n    <p><label>Name <input name="name" required></label></p>\n    <p><label>Email <input type="email" name="email" required></label></p>\n    <p><label>Message <textarea name="message" rows="4"></textarea></label></p>\n    <button>Send</button>\n  </form>\n</section>' },
];

/** Puts a block before the one at `at`, or after the last when `at` is past the end. */
export function insertBlock(html: string, at: number, block: string, read: Read = pageBlocks): string {
  const blocks = read(html);
  if (!blocks.length) return html;
  const next = blocks[at], place = next ? next.start : blocks.at(-1)!.end;
  return html.slice(0, place) + (next ? block + '\n' : '\n' + block) + html.slice(place);
}

export const duplicateBlock = (html: string, at: number, read: Read = pageBlocks): string => {
  const block = read(html)[at];
  return block ? insertBlock(html, at + 1, html.slice(block.start, block.end), read) : html;
};

export function removeBlock(html: string, at: number, read: Read = pageBlocks): string {
  const block = read(html)[at];
  return block ? html.slice(0, block.start) + html.slice(block.end).replace(/^\r?\n/, '') : html;
}
