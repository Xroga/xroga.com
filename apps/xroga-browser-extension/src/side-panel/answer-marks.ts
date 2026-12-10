// The Xroga Workspace's answer marks, read from the Markdown an answer is written in, so the side panel can show an answer the way the Workspace does
// (source: frontend/src/lib/answerMarks.ts at release 89075d63c, and the rules the Workspace gives its model in backend/src/ai/nativeOpenUiPrompt.ts):
//
//   ## {tag blue} Price today        an icon (a Lucide name) and a colour before a heading, a step or a card
//   **{blue} The iPhone 17 wins.**   a colour on a bold lead: the few words the answer wants noticed
//   {=Beginner}  {=High risk red}    a short value shown as a badge
//   {check green}                    an icon written after words, such as the better value in a comparison
//
// Nothing here fetches anything: an icon is a name that is looked up on the device, and a mark with an unknown name is shown as a plain dot, never as its markup.

export const ANSWER_TONES = ['blue', 'green', 'orange', 'red', 'yellow', 'violet', 'teal', 'pink'] as const;
export type AnswerTone = (typeof ANSWER_TONES)[number];

const TONES = ANSWER_TONES.join('|');
const LEAD_MARK = new RegExp(`^\\{\\s*([a-z][a-z0-9-]{1,40})(?:[\\s,]+(${TONES}))?\\s*\\}\\s*`);
const ACCENT = new RegExp(`^\\s*\\{\\s*(${TONES})\\s*\\}\\s*`);
const LATER_MARK = new RegExp(`\\{\\s*([a-z][a-z0-9-]{1,40})[\\s,]+(${TONES})\\s*\\}`, 'g');
const BADGE = new RegExp(`\\{=\\s*([^{}=|\`\\n]{1,48}?)(?:\\s+(${TONES}))?\\s*\\}`, 'g');

export interface Mark { icon?: string; tone?: AnswerTone }

/** A mark at the very start of a text: "{rocket green} Title". The mark must leave some text behind it. */
export function takeMark(text: string): Mark & { text: string } {
  const found = LEAD_MARK.exec(text);
  if (!found || found[0].length === text.length) return { text };
  return { text: text.slice(found[0].length), icon: found[1], ...(found[2] ? { tone: found[2] as AnswerTone } : {}) };
}

/** A colour alone before bold words: "{blue} Book early". */
export function takeAccent(text: string): { text: string; accent?: AnswerTone } {
  const found = ACCENT.exec(text);
  return found ? { text: text.slice(found[0].length), accent: found[1] as AnswerTone } : { text };
}

export type Piece = string | { kind: 'badge'; text: string; tone?: AnswerTone } | { kind: 'icon'; icon: string; tone?: AnswerTone };

/** The pieces of a text: plain words, badges "{=value}", and icons written after words "{check green}" (they need their colour, so "{user}" stays as written). */
export function splitInline(text: string): Piece[] {
  if (!text.includes('{')) return [text];
  const hits: Array<{ index: number; length: number; piece: Piece }> = [];
  for (const m of text.matchAll(BADGE)) hits.push({ index: m.index!, length: m[0].length, piece: { kind: 'badge', text: m[1]!.trim(), ...(m[2] ? { tone: m[2] as AnswerTone } : {}) } });
  for (const m of text.matchAll(LATER_MARK)) {
    if (m[0].startsWith('{=')) continue;
    if (hits.some(h => m.index! >= h.index && m.index! < h.index + h.length)) continue;
    hits.push({ index: m.index!, length: m[0].length, piece: { kind: 'icon', icon: m[1]!, tone: m[2] as AnswerTone } });
  }
  if (!hits.length) return [text];
  hits.sort((a, b) => a.index - b.index);
  const out: Piece[] = [];
  let from = 0;
  for (const h of hits) {
    if (h.index > from) out.push(text.slice(from, h.index));
    out.push(h.piece);
    from = h.index + h.length;
  }
  if (from < text.length) out.push(text.slice(from));
  return out.filter(p => p !== '');
}

// ---- a remark plugin: marks become small elements the renderer styles (no HTML is ever produced from the text) ----

interface MdNode {
  type: string;
  value?: string;
  depth?: number;
  children?: MdNode[];
  data?: { hName?: string; hProperties?: Record<string, unknown> };
}

const el = (name: string, props: Record<string, unknown>, children: MdNode[] = []): MdNode => ({ type: 'answerMark', data: { hName: name, hProperties: props }, children });
const text = (value: string): MdNode => ({ type: 'text', value });

function pieceNodes(pieces: Piece[]): MdNode[] {
  return pieces.map(p => (typeof p === 'string' ? text(p)
    : p.kind === 'badge' ? el('span', { className: ['nb-badge'], dataTone: p.tone ?? '' }, [text(p.text)])
      : el('span', { className: ['nb-mark'], dataIcon: p.icon, dataTone: p.tone ?? '' })));
}

function plain(node: MdNode): string {
  return node.value ?? (node.children ?? []).map(plain).join('');
}

function walk(node: MdNode, inHeading: boolean): void {
  const kids = node.children;
  if (!kids) return;
  // a heading, or a bold lead, may open with a mark
  if ((node.type === 'heading' || node.type === 'strong' || node.type === 'listItem' || node.type === 'tableCell') && kids[0]?.type === 'text') {
    const first = kids[0]!;
    if (node.type === 'strong') {
      const a = takeAccent(first.value ?? '');
      if (a.accent && (a.text || kids.length > 1)) {
        first.value = a.text;
        node.data = { ...node.data, hProperties: { ...(node.data?.hProperties ?? {}), dataAccent: a.accent } };
      }
    } else {
      const m = takeMark(first.value ?? '');
      if (m.icon && (m.text || kids.length > 1 || node.type === 'tableCell')) {
        first.value = m.text;
        kids.unshift(el('span', { className: ['nb-mark'], dataIcon: m.icon, dataTone: m.tone ?? '', dataLead: 'true' }));
      }
    }
  }
  for (let i = 0; i < kids.length; i++) {
    const child = kids[i]!;
    if (child.type === 'text' && child.value && child.value.includes('{')) {
      const nodes = pieceNodes(splitInline(child.value));
      if (nodes.length !== 1 || nodes[0]!.type !== 'text') {
        kids.splice(i, 1, ...nodes);
        i += nodes.length - 1;
        continue;
      }
    }
    if (child.type === 'code' || child.type === 'inlineCode') continue;
    walk(child, inHeading || child.type === 'heading');
  }
}

/** For react-markdown's remarkPlugins. */
export function remarkAnswerMarks() {
  return (tree: MdNode) => walk(tree, false);
}

/** The text of a node without its marks, for places that show only words. */
export function withoutMarks(value: string): string {
  return splitInline(takeMark(value).text).map(p => (typeof p === 'string' ? p : p.kind === 'badge' ? p.text : '')).join('').replace(/\s{2,}/g, ' ').trim();
}

export { plain as plainText };
