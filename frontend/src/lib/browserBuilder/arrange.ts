/**
 * Moving, adding, copying and removing the parts of a page without asking the model (the direct editing of visual
 * builders such as Onlook; the code is Xroga's own). The part is found in the page's own source and only its text is
 * moved, so the rest of the file stays exactly as written. A part drawn by a script is not in the source, and nothing
 * is changed.
 */
interface Node { tag: string; id: string; start: number; end: number; parent?: Node; children: Node[] }

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const TOKEN = /<!--[\s\S]*?-->|<(script|style|textarea|title)\b(?:"[^"]*"|'[^']*'|[^'">])*>[\s\S]*?<\/\1\s*>|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
/** Tags that end the one before them when it was left open. */
const CLOSES_SELF = new Set(['li', 'p', 'option', 'tr', 'td', 'th', 'dt', 'dd']);

function read(html: string): Node {
  const root: Node = { tag: '', id: '', start: 0, end: html.length, children: [] };
  let open = root;
  for (const match of html.matchAll(TOKEN)) {
    const at = match.index, after = at + match[0].length;
    if (match[1]) { open.children.push({ tag: match[1].toLowerCase(), id: '', start: at, end: after, parent: open, children: [] }); continue; }
    if (match[2]) {
      const tag = match[2].toLowerCase();
      let node: Node | undefined = open;
      while (node && node !== root && node.tag !== tag) node = node.parent;
      if (!node || node === root) continue;
      for (let inner = open; inner !== node; inner = inner.parent!) inner.end = at;
      node.end = after;
      open = node.parent!;
      continue;
    }
    if (!match[3]) continue;
    const tag = match[3].toLowerCase(), attributes = match[4] ?? '';
    if (CLOSES_SELF.has(tag) && open.tag === tag) { open.end = at; open = open.parent!; }
    const node: Node = { tag, id: /(?:^|\s)id\s*=\s*["']([^"']*)["']/i.exec(attributes)?.[1] ?? '', start: at, end: after, parent: open, children: [] };
    open.children.push(node);
    if (!VOID.has(tag) && !attributes.trimEnd().endsWith('/')) { node.end = html.length; open = node; }
  }
  return root;
}

const all = (node: Node): Node[] => [node, ...node.children.flatMap(all)];

/** The element a selector from the preview names: "#id" or "body", then "tag:nth-of-type(n)" steps. */
function find(root: Node, selector: string): Node | undefined {
  const [first, ...steps] = selector.split(' > ');
  const nodes = all(root);
  let node = first!.startsWith('#') ? nodes.find((item) => item.id === first!.slice(1)) : first === 'body' ? nodes.find((item) => item.tag === 'body') : undefined;
  for (const step of steps) {
    const wanted = /^([\w:-]+):nth-of-type\((\d+)\)$/.exec(step);
    if (!node || !wanted) return;
    node = node.children.filter((child) => child.tag === wanted[1])[Number(wanted[2]) - 1];
  }
  return node;
}

/** What can be added after a part. Plain elements, so the page's own styles dress them. */
export const ADDABLE = {
  Heading: '<h2>New heading</h2>', Text: '<p>New text. Point at it to change the words.</p>', Button: '<button type="button">New button</button>',
  Line: '<hr>', Section: '<section>\n  <h2>New section</h2>\n  <p>Say what this section is about.</p>\n</section>',
} as const;

export type Arrange =
  | { do: 'up' | 'down' | 'copy' | 'delete' }
  | { do: 'add'; what: keyof typeof ADDABLE }
  | { do: 'drop'; onto: string; after: boolean };

export function arrange(files: Record<string, string>, page: string, selector: string, change: Arrange): Record<string, string> | undefined {
  const html = files[page];
  if (html === undefined) return;
  const root = read(html);
  const node = find(root, selector);
  if (!node || node.tag === 'body' || node.tag === 'html' || !node.parent) return;
  const own = html.slice(node.start, node.end);
  const done = (next: string) => ({ ...files, [page]: next });
  const insert = (text: string, at: number, piece: string) => text.slice(0, at) + piece + text.slice(at);
  if (change.do === 'delete') return done(html.slice(0, node.start) + html.slice(node.end));
  if (change.do === 'copy') return done(insert(html, node.end, '\n' + own.replace(/\sid\s*=\s*(["'])[^"']*\1/g, '')));
  if (change.do === 'add') return done(insert(html, node.end, '\n' + ADDABLE[change.what]));
  let other: Node | undefined, after: boolean;
  if (change.do === 'drop') { other = find(root, change.onto); after = change.after; }
  else {
    const beside = node.parent.children.filter((child) => !['script', 'style'].includes(child.tag));
    other = beside[beside.indexOf(node) + (change.do === 'up' ? -1 : 1)];
    after = change.do === 'down';
  }
  // A part cannot be put inside itself, and putting it next to something around it would split that.
  if (!other || other.tag === 'body' || (other.start < node.end && node.start < other.end)) return;
  const at = after ? other.end : other.start;
  const without = html.slice(0, node.start) + html.slice(node.end);
  return done(insert(without, at > node.start ? at - own.length : at, after ? '\n' + own : own + '\n'));
}
