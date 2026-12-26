/**
 * Reads an EPUB book in the page: the zip is opened with the browser's own inflate, and each chapter is rebuilt from
 * plain elements only, so nothing a book carries can run.
 */
import { h } from './dom';

export type Book = { title: string; chapters: Array<{ path: string; text: () => Promise<string> }>; file: (path: string) => Promise<Uint8Array | undefined> };

function unzip(bytes: Uint8Array): Map<string, () => Promise<Uint8Array>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), out = new Map<string, () => Promise<Uint8Array>>();
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error('This is not an EPUB file.');
  let at = view.getUint32(end + 16, true);
  for (let count = view.getUint16(end + 10, true); count > 0; count -= 1) {
    const method = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true), length = view.getUint16(at + 28, true), local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + length));
    at += 46 + length + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    out.set(name, async () => {
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true), data = bytes.slice(start, start + size);
      if (method === 0) return data;
      return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    });
  }
  return out;
}

/** "a/b/../c" from the folder of `from`, without what follows a #. */
const join = (from: string, to: string) => {
  const parts = from.split('/').slice(0, -1);
  for (const part of decodeURIComponent(to.split('#')[0]!).split('/')) if (part === '..') parts.pop(); else if (part && part !== '.') parts.push(part);
  return parts.join('/');
};

export async function readEpub(bytes: Uint8Array): Promise<Book> {
  const files = unzip(bytes), file = async (path: string) => files.get(path)?.();
  const xml = async (path: string) => new DOMParser().parseFromString(new TextDecoder().decode((await file(path)) ?? new Uint8Array()), 'application/xml');
  const root = (await xml('META-INF/container.xml')).getElementsByTagName('rootfile')[0]?.getAttribute('full-path');
  if (!root) throw new Error('This is not an EPUB file.');
  const opf = await xml(root), items = new Map([...opf.getElementsByTagName('item')].map((item) => [item.getAttribute('id'), item.getAttribute('href') ?? '']));
  const chapters = [...opf.getElementsByTagName('itemref')].map((ref) => items.get(ref.getAttribute('idref'))).filter((href): href is string => !!href).map((href) => {
    const path = join(root, href);
    return { path, text: async () => new TextDecoder().decode((await file(path)) ?? new Uint8Array()) };
  });
  return { title: opf.getElementsByTagName('dc:title')[0]?.textContent ?? '', chapters, file };
}

const KEPT = new Set('p h1 h2 h3 h4 h5 h6 ul ol li em strong b i u sup sub blockquote pre code br hr table thead tbody tr td th caption figure figcaption dl dt dd div section span img ruby rt'.split(' '));

/** The words and pictures of a chapter, with no attribute a book brought along. */
export async function chapter(book: Book, at: number): Promise<HTMLElement> {
  const one = book.chapters[at]!, parsed = new DOMParser().parseFromString(await one.text(), 'text/html'), out = h('div', { class: 'chapter' });
  const walk = async (from: Node, to: HTMLElement) => {
    for (const node of [...from.childNodes]) {
      if (node.nodeType === 3) to.append(node.textContent ?? '');
      if (node.nodeType !== 1) continue;
      const element = node as Element, name = element.localName;
      if (['script', 'style', 'iframe', 'object'].includes(name)) continue;
      if (!KEPT.has(name)) { await walk(element, to); continue; }
      if (name === 'img') {
        const src = element.getAttribute('src') ?? '', kind = /\.(png|jpe?g|gif|webp)$/i.exec(src)?.[1]?.toLowerCase(), data = kind ? await book.file(join(one.path, src)) : undefined;
        if (data) to.append(h('img', { src: URL.createObjectURL(new Blob([data.slice()], { type: `image/${kind === 'jpg' ? 'jpeg' : kind}` })), alt: element.getAttribute('alt') ?? '', style: 'max-width:100%' }));
        continue;
      }
      const made = h(name);
      to.append(made);
      await walk(element, made);
    }
  };
  await walk(parsed.body, out);
  return out;
}
