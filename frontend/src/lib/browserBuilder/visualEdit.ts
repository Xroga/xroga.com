/**
 * Editing a built page by hand, on the page itself: select a part, drag it somewhere else, change its words, insert a new
 * part or delete one. The preview frame only reports what the person did; the change is made here, in the build's own
 * source file, as a small splice that keeps the rest of the file exactly as it was, so it can be undone like any change.
 * A part the source does not hold as written (drawn by the page's script, or reshaped by the browser) is not guessed at:
 * the change goes to Xroga in words instead.
 */

/** Where an element is: its position among element children from <body> down, and the tag at each step. */
export interface Place { path: number[]; tags: string[]; id?: string; className?: string }
export type InsertKind = 'heading' | 'text' | 'button' | 'image' | 'section';
export type VisualEdit =
  | { op: 'text'; at: Place; before: string; text: string }
  | { op: 'remove'; at: Place }
  | { op: 'move'; at: Place; to: Place; where: 'before' | 'after' }
  | { op: 'insert'; at: Place; where: 'before' | 'after'; kind: InsertKind };

interface Node { tag: string; start: number; openEnd: number; closeStart: number; end: number; open: string; children: Node[] }

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style', 'textarea', 'title']);
const SIBLING_CLOSES = new Set(['li', 'p', 'option', 'tr', 'td', 'th', 'dt', 'dd']);

/** The element tree of an HTML source, with the exact offsets of every element. */
export function elementTree(source: string): Node {
  const root: Node = { tag: '#root', start: 0, openEnd: 0, closeStart: source.length, end: source.length, open: '', children: [] };
  const stack: Node[] = [root];
  const close = (node: Node, at: number, end: number) => { node.closeStart = at; node.end = end; };
  let i = 0;
  while (i < source.length) {
    const lt = source.indexOf('<', i);
    if (lt < 0) break;
    if (source.startsWith('<!--', lt)) { const e = source.indexOf('-->', lt + 4); i = e < 0 ? source.length : e + 3; continue; }
    if (source[lt + 1] === '!' || source[lt + 1] === '?') { const e = source.indexOf('>', lt); i = e < 0 ? source.length : e + 1; continue; }
    const closing = source[lt + 1] === '/';
    const name = /^[A-Za-z][A-Za-z0-9-]*/.exec(source.slice(lt + (closing ? 2 : 1), lt + 80))?.[0]?.toLowerCase();
    if (!name) { i = lt + 1; continue; }
    // The end of the tag, past any quoted attribute values.
    let j = lt + 1, quote = '';
    for (; j < source.length; j++) {
      const c = source[j]!;
      if (quote) { if (c === quote) quote = ''; } else if (c === '"' || c === "'") quote = c; else if (c === '>') break;
    }
    const tagEnd = Math.min(j + 1, source.length);
    if (closing) {
      const at = stack.map((node) => node.tag).lastIndexOf(name);
      if (at > 0) { while (stack.length > at) close(stack.pop()!, lt, stack.length === at ? tagEnd : lt); }
      i = tagEnd;
      continue;
    }
    const top = stack[stack.length - 1]!;
    if (SIBLING_CLOSES.has(name) && top.tag === name) close(stack.pop()!, lt, lt);
    const parent = stack[stack.length - 1]!;
    const node: Node = { tag: name, start: lt, openEnd: tagEnd, closeStart: tagEnd, end: tagEnd, open: source.slice(lt, tagEnd), children: [] };
    parent.children.push(node);
    if (VOID.has(name) || source[tagEnd - 2] === '/') { i = tagEnd; continue; }
    if (RAW.has(name)) {
      const e = source.toLowerCase().indexOf('</' + name, tagEnd);
      const after = e < 0 ? source.length : source.indexOf('>', e) + 1 || source.length;
      close(node, e < 0 ? source.length : e, after);
      i = after;
      continue;
    }
    stack.push(node);
    i = tagEnd;
  }
  while (stack.length > 1) close(stack.pop()!, source.length, source.length);
  return root;
}

const find = (tree: Node, tag: string): Node | undefined => {
  for (const child of tree.children) { if (child.tag === tag) return child; const deep = find(child, tag); if (deep) return deep; }
  return undefined;
};
const attribute = (open: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(open)?.slice(1).find((v) => v !== undefined);

/** The source element at a place, only when every step and its name, id and class agree with what the page showed. */
function locate(tree: Node, at: Place): Node | undefined {
  let node = find(tree, 'body') ?? tree;
  for (let step = 0; step < at.path.length; step++) {
    node = node.children[at.path[step]!]!;
    if (!node || node.tag !== at.tags[step]) return undefined;
  }
  if (node === tree || node.tag === 'body') return undefined;
  if ((attribute(node.open, 'id') ?? '') !== (at.id ?? '')) return undefined;
  const classes = (value?: string) => (value ?? '').split(/\s+/).filter(Boolean).sort().join(' ');
  if (classes(attribute(node.open, 'class')) !== classes(at.className)) return undefined;
  return node;
}

const decode = (text: string) => text.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** What a new part starts as. Built here from a fixed list, never from anything the page sent. */
export const INSERTS: Record<InsertKind, string> = {
  heading: '<h2>New heading</h2>',
  text: '<p>New text. Click Edit words to change it.</p>',
  button: '<button type="button">Button</button>',
  image: '<img alt="Replace with your picture" style="display:block;width:100%;aspect-ratio:16/9;background:#e5e7eb;border-radius:12px">',
  section: '<section>\n  <h2>New section</h2>\n  <p>Write what this section says.</p>\n</section>',
};

/** The indentation of the line an offset is on. */
const indentAt = (source: string, at: number) => /[ \t]*/.exec(source.slice(source.lastIndexOf('\n', at - 1) + 1))?.[0] ?? '';
/** An element's range together with the indentation in front of it, so taking it out leaves no blank line. */
const wholeLines = (source: string, node: Node) => {
  const lineStart = source.lastIndexOf('\n', node.start - 1) + 1;
  const onlySpace = /^[ \t]*$/.test(source.slice(lineStart, node.start));
  const next = source.slice(node.end).match(/^[ \t]*\r?\n/);
  return onlySpace && next ? { start: lineStart, end: node.end + next[0].length } : { start: node.start, end: node.end };
};
const placeAt = (source: string, node: Node, where: 'before' | 'after', html: string) => {
  const pad = indentAt(source, node.start);
  const block = html.split('\n').join('\n' + pad);
  return where === 'before'
    ? { at: node.start, text: block + '\n' + pad }
    : { at: node.end, text: '\n' + pad + block };
};

/** The source with the person's change made, or undefined when the source does not hold that part as the page showed it. */
export function applyVisualEdit(source: string, edit: VisualEdit): string | undefined {
  const tree = elementTree(source);
  const node = locate(tree, edit.at);
  // Code and styles are never changed from the page, only what a person sees.
  if (!node || RAW.has(node.tag) || ['head', 'html', 'meta', 'link', 'base'].includes(node.tag)) return undefined;
  if (edit.op === 'text') {
    if (node.children.length || squash(decode(source.slice(node.openEnd, node.closeStart))) !== squash(edit.before)) return undefined;
    return source.slice(0, node.openEnd) + escape(edit.text) + source.slice(node.closeStart);
  }
  if (edit.op === 'remove') { const range = wholeLines(source, node); return source.slice(0, range.start) + source.slice(range.end); }
  if (edit.op === 'insert') {
    const { at, text } = placeAt(source, node, edit.where, INSERTS[edit.kind]);
    return source.slice(0, at) + text + source.slice(at);
  }
  const target = locate(tree, edit.to);
  if (!target || RAW.has(target.tag) || target === node || (target.start >= node.start && target.end <= node.end)) return undefined;
  const range = wholeLines(source, node);
  const moved = source.slice(node.start, node.end).split('\n').map((line, i) => (i ? line.replace(new RegExp('^' + indentAt(source, node.start)), '') : line)).join('\n');
  const { at, text } = placeAt(source, target, edit.where, moved);
  // Splice the later position first so the earlier offsets still hold.
  return at >= range.end
    ? source.slice(0, range.start) + source.slice(range.end, at) + text + source.slice(at)
    : source.slice(0, at) + text + source.slice(at, range.start) + source.slice(range.end);
}

/** The same change in words, for Xroga to make when the source cannot be changed directly. */
export function editInWords(edit: VisualEdit): string {
  const name = (at: Place) => `the ${at.tags.at(-1) ?? 'part'}${at.id ? ` with id "${at.id}"` : ''}${at.className ? ` (class "${at.className}")` : ''}`;
  if (edit.op === 'text') return `On the page, change the words of ${name(edit.at)} from "${edit.before.slice(0, 200)}" to "${edit.text.slice(0, 500)}".`;
  if (edit.op === 'remove') return `On the page, remove ${name(edit.at)}.`;
  if (edit.op === 'insert') return `On the page, add a new ${edit.kind} ${edit.where} ${name(edit.at)}.`;
  return `On the page, move ${name(edit.at)} to just ${edit.where} ${name(edit.to)}.`;
}

const place = (value: unknown): Place | undefined => {
  const v = value as Place | null;
  if (!v || !Array.isArray(v.path) || !Array.isArray(v.tags) || v.path.length !== v.tags.length || v.path.length > 64) return undefined;
  if (!v.path.every((n) => Number.isInteger(n) && n >= 0 && n < 100_000) || !v.tags.every((t) => typeof t === 'string' && /^[a-z][a-z0-9-]{0,40}$/.test(t))) return undefined;
  const short = (s: unknown) => (typeof s === 'string' && s ? s.slice(0, 300) : undefined);
  return { path: v.path, tags: v.tags, ...(short(v.id) ? { id: short(v.id) } : {}), ...(short(v.className) ? { className: short(v.className) } : {}) };
};

/** A change the frame reported, checked field by field: the page is the model's own code. */
export function readVisualEdit(value: unknown): VisualEdit | undefined {
  const v = value as Record<string, unknown> | null;
  const at = v && place(v.at);
  if (!v || !at) return undefined;
  const where = v.where === 'before' ? 'before' : 'after';
  if (v.op === 'text' && typeof v.before === 'string' && typeof v.text === 'string') return { op: 'text', at, before: v.before.slice(0, 5_000), text: v.text.slice(0, 5_000) };
  if (v.op === 'remove') return { op: 'remove', at };
  if (v.op === 'insert' && typeof v.kind === 'string' && v.kind in INSERTS) return { op: 'insert', at, where, kind: v.kind as InsertKind };
  const to = place(v.to);
  if (v.op === 'move' && to) return { op: 'move', at, to, where };
  return undefined;
}

/**
 * The editing tools inside the preview. Off until the parent turns them on. Its own controls live outside <body> in a
 * shadow root, so they never change the positions it reports.
 */
export const EDIT_JS = `var editing=false,chosen=null,dragged=null,host=null,ui=null;
function placeOf(el){var path=[],tags=[];while(el&&el!==document.body&&el.parentElement){var p=el.parentElement,kids=[].filter.call(p.children,function(k){return k!==host});path.unshift(kids.indexOf(el));tags.unshift(el.tagName.toLowerCase());el=p}
if(el!==document.body)return null;var t=arguments[1];return {path:path,tags:tags,id:t.id||'',className:typeof t.className==='string'?t.className:''}}
function at(el){return placeOf(el,el)}
function tell(edit){edit.scroll=scrollY;send({edit:edit})}
function box(){if(host)return;host=document.createElement('xroga-edit');document.documentElement.appendChild(host);var r=host.attachShadow({mode:'open'});
r.innerHTML='<style>.o{position:fixed;pointer-events:none;border:2px solid #6366f1;border-radius:4px;z-index:2147483646;display:none}.h{border-style:dashed;border-color:#a5b4fc}.l{position:fixed;height:3px;background:#6366f1;z-index:2147483647;display:none;pointer-events:none}.b{position:fixed;z-index:2147483647;display:none;gap:4px;flex-wrap:wrap;background:#111827;color:#fff;padding:6px;border-radius:10px;font:12px system-ui;box-shadow:0 6px 24px rgba(0,0,0,.25);max-width:340px}.b button{background:#374151;color:#fff;border:0;border-radius:6px;padding:4px 8px;cursor:pointer;font:inherit}.b button:hover{background:#4f46e5}</style><div class="o h"></div><div class="o s"></div><div class="l"></div><div class="b"></div>';
ui={hover:r.querySelector('.h'),sel:r.querySelector('.s'),line:r.querySelector('.l'),bar:r.querySelector('.b')}}
function frame(o,el){if(!el){o.style.display='none';return}var b=el.getBoundingClientRect();o.style.display='block';o.style.left=b.left-2+'px';o.style.top=b.top-2+'px';o.style.width=b.width+4+'px';o.style.height=b.height+4+'px'}
function usable(el){return el&&el.nodeType===1&&el!==document.body&&el!==document.documentElement&&el!==host&&document.body.contains(el)}
function toolbar(){var bar=ui.bar;if(!chosen){bar.style.display='none';return}bar.innerHTML='';
function add(label,run){var b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',function(e){e.stopPropagation();run()});bar.appendChild(b)}
var prev=chosen.previousElementSibling,next=chosen.nextElementSibling;
if(prev&&usable(prev))add('Move up',function(){tell({op:'move',at:at(chosen),to:at(prev),where:'before'})});
if(next&&usable(next))add('Move down',function(){tell({op:'move',at:at(chosen),to:at(next),where:'after'})});
if(!chosen.children.length)add('Edit words',function(){var el=chosen,before=el.textContent;el.contentEditable='true';el.focus();
var done=function(){el.removeEventListener('blur',done);el.contentEditable='false';if(el.textContent!==before)tell({op:'text',at:at(el),before:before,text:el.textContent})};
el.addEventListener('blur',done);el.addEventListener('keydown',function(k){if(k.key==='Enter'&&!k.shiftKey){k.preventDefault();el.blur()}})});
[['heading','+ Heading'],['text','+ Text'],['button','+ Button'],['image','+ Picture'],['section','+ Section']].forEach(function(k){add(k[1],function(){tell({op:'insert',at:at(chosen),where:'after',kind:k[0]})})});
add('Delete',function(){tell({op:'remove',at:at(chosen)})});
var b=chosen.getBoundingClientRect();bar.style.display='flex';bar.style.left=Math.max(4,Math.min(b.left,innerWidth-350))+'px';var h=bar.offsetHeight+6;
// Above the part when it fits, otherwise below it, never over it, so the part itself can still be dragged.
bar.style.top=(b.top>=h?b.top-h:b.bottom+h<=innerHeight?b.bottom+6:Math.max(0,innerHeight-h))+'px'}
function choose(el){if(chosen)chosen.removeAttribute('draggable');chosen=el;if(el)el.setAttribute('draggable','true');frame(ui.sel,el);toolbar()}
addEventListener('mouseover',function(e){if(editing&&usable(e.target))frame(ui.hover,e.target)},true);
addEventListener('click',function(e){if(!editing||e.target===host)return;if(e.target&&e.target.isContentEditable)return;e.preventDefault();e.stopPropagation();choose(usable(e.target)?e.target:null)},true);
addEventListener('scroll',function(){if(editing){frame(ui.sel,chosen);toolbar()}},true);
addEventListener('dragstart',function(e){if(!editing||e.target!==chosen)return;dragged=chosen;e.dataTransfer.setData('text/plain','')},true);
addEventListener('dragover',function(e){if(!dragged||!usable(e.target)||dragged.contains(e.target))return;e.preventDefault();var b=e.target.getBoundingClientRect(),after=e.clientY>b.top+b.height/2;
ui.line.style.display='block';ui.line.style.left=b.left+'px';ui.line.style.width=b.width+'px';ui.line.style.top=(after?b.bottom:b.top)-1+'px'},true);
addEventListener('drop',function(e){if(!dragged)return;e.preventDefault();ui.line.style.display='none';var t=e.target;if(usable(t)&&!dragged.contains(t)){var b=t.getBoundingClientRect();tell({op:'move',at:at(dragged),to:at(t),where:e.clientY>b.top+b.height/2?'after':'before'})}dragged=null},true);
addEventListener('dragend',function(){dragged=null;if(ui)ui.line.style.display='none'},true);
addEventListener('message',function(e){if(e.source!==parent||!e.data||e.data.xrogaEdit!==N)return;box();editing=!!e.data.on;if(typeof e.data.scroll==='number')scrollTo(0,e.data.scroll);
if(!editing){choose(null);frame(ui.hover,null)}});`;
