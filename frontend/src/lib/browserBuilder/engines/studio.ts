/**
 * A whole design editor on the design engine: boards, shapes, text and pictures; drag, resize and type; layers, undo,
 * joining shapes, links between boards that can be clicked through; SVG, CSS and project files out. It works by
 * finger, mouse and keyboard.
 */
import { createDesign, findLayer, toCss, toSvg, tokensCss, tokenValue, walk, snap, type Design, type Layer } from './design';
import { joinLayers, movePoint, readPath, toPrototype, writePath, type PathPoint, type ScreenLink } from './shapes';
import { createPointers } from './realtime';

type Comment = { x: number; y: number; text: string };
type Guide = { axis: 'x' | 'y'; at: number };
type Saved = Partial<Design> & { links?: ScreenLink[]; comments?: Comment[]; guides?: Guide[] };

const STYLE = `.xs{font:15px system-ui,sans-serif;display:grid;gap:.5rem;padding:.5rem;background:#eef0f4;color:#17202e;min-height:100vh;align-content:start}
.xs *{box-sizing:border-box}.xs button,.xs input,.xs select,.xs textarea{font:inherit;min-height:2.6rem;border:1px solid #c3cad8;border-radius:8px;background:#fff;color:inherit;padding:.4rem .6rem}.xs input[type=color]{padding:.1rem;width:3.5rem}
.xs :focus-visible{outline:3px solid #2457d6}.xs .bar{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}.xs .stage{position:relative;overflow:auto;background:#d9dde5;border-radius:10px;height:60vh;touch-action:none}
.xs .page{position:relative;background:#fff;transform-origin:0 0}.xs .page>svg{display:block}.xs .hit{position:absolute;border:1px dashed transparent;touch-action:none;cursor:move}.xs .hit[aria-pressed=true]{border:2px solid #2457d6}
.xs .grip{position:absolute;right:-12px;bottom:-12px;width:24px;height:24px;border-radius:50%;background:#2457d6;cursor:nwse-resize;touch-action:none}
.xs .dot{position:absolute;width:18px;height:18px;margin:-9px;border-radius:50%;background:#fff;border:3px solid #2457d6;cursor:move;touch-action:none}
.xs .pin{position:absolute;min-width:28px!important;min-height:28px!important;margin:-14px;border-radius:50%!important;background:#f2a93b!important;padding:0!important}
.xs .guide{position:absolute;background:#e0447c;touch-action:none}.xs .guide.x{top:0;bottom:0;width:3px;cursor:ew-resize}.xs .guide.y{left:0;right:0;height:3px;cursor:ns-resize}
.xs .rule{position:absolute;font:11px system-ui;color:#5a6475;pointer-events:none}.xs .page.drawing{cursor:crosshair}.xs .page.drawing .hit{pointer-events:none!important}
.xs .panel{background:#fff;border-radius:10px;padding:.6rem;display:grid;gap:.5rem}.xs label{display:flex;gap:.4rem;align-items:center;justify-content:space-between}.xs label input,.xs label textarea{flex:1;min-width:0;max-width:16rem}
@media (max-width:59.99rem){.xs>.bar{order:-2}.xs>.stage{order:-1}}
@media (min-width:60rem){.xs{grid-template-columns:14rem 1fr 18rem}.xs>.bar{grid-column:1/-1}.xs .stage{height:80vh}}`;

export function createStudio(target: Element | string, options: { title?: string; key?: string; start?: Partial<Design>; /** Shows other people's pointers, over their Supabase project. */ live?: Parameters<typeof createPointers>[1] } = {}) {
  const root = typeof target === 'string' ? document.querySelector(target)! : target, key = options.key ?? 'design';
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: Array<Node | string | false | null | undefined>): HTMLElementTagNameMap[K] => {
    const element = document.createElement(tag);
    for (const [name, value] of Object.entries(props)) { if (value === undefined) continue; if (name.startsWith('on')) element.addEventListener(name.slice(2), value as EventListener); else if (name in element) (element as unknown as Record<string, unknown>)[name] = value; else element.setAttribute(name, String(value)); }
    element.append(...children.filter((child): child is Node | string => !!child || child === ''));
    return element;
  };
  let links: ScreenLink[] = [], comments: Comment[] = [], guides: Guide[] = [], saved: Saved | undefined;
  try { saved = JSON.parse(localStorage.getItem(key) ?? 'null') ?? undefined; } catch { saved = undefined; }
  links = saved?.links ?? []; comments = saved?.comments ?? []; guides = saved?.guides ?? [];
  const project = () => JSON.stringify({ ...design.get(), links, comments, guides });
  const first: Partial<Design> = saved ?? options.start ?? { layers: [{ id: 'l1', kind: 'board', name: 'Screen 1', x: 0, y: 0, w: 360, h: 640, fill: '#ffffff', children: [] }] };
  const keep = () => { try { localStorage.setItem(key, project()); } catch { status.textContent = 'This device is full: the last change is not saved. Save the project to a file.'; } };
  let design = createDesign(first, { onChange: () => keep() });
  let chosen: string[] = [], zoom = 1, origin = { left: 0, top: 0 };
  /** Points being laid down with the pen, and whether the next press pins a comment. */
  let pen: PathPoint[] | undefined, pinning = false;
  if (!document.getElementById('xroga-studio-style')) document.head.append(make('style', { id: 'xroga-studio-style', textContent: STYLE }));
  const page = make('div', { className: 'page' }), stage = make('div', { className: 'stage' }, page), layers = make('div', { className: 'panel' }), properties = make('div', { className: 'panel' }), status = make('p', { role: 'status' });
  const press = (label: string, run: () => void, title?: string) => make('button', { type: 'button', textContent: label, 'aria-label': title ?? label, onclick: () => { try { status.textContent = ''; run(); } catch (error) { status.textContent = (error as Error).message; } draw(); } });
  const board = (): Layer | undefined => { let found: Layer | undefined; for (const id of chosen) { const at = findLayer(design.get().layers, id); if (at) found = at.layer.kind === 'board' ? at.layer : at.parent; } return found?.kind === 'board' ? found : design.get().layers.find((layer) => layer.kind === 'board'); };
  const add = (layer: Omit<Layer, 'id' | 'x' | 'y'>) => { const into = layer.kind === 'board' ? undefined : board(), many = design.get().layers.length; const at = into ? { x: 30 + (into.children?.length ?? 0) % 8 * 12, y: 30 + (into.children?.length ?? 0) % 8 * 12 } : { x: many * 400, y: 0 }; chosen = [design.add({ ...layer, ...at } as Layer, into?.id)]; };
  const picture = () => { const input = make('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', onchange: () => { const file = input.files?.[0]; if (!file) return; const reader = new FileReader(); reader.onload = () => { add({ kind: 'image', w: 200, h: 150, src: String(reader.result) }); draw(); }; reader.readAsDataURL(file); } }); input.click(); };
  const save = (name: string, text: string, type: string) => { const link = make('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }); link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000); };
  const openFile = () => { const input = make('input', { type: 'file', accept: '.json', onchange: () => { void input.files?.[0]?.text().then((text) => { try { const read = JSON.parse(text) as Design & Saved; if (!Array.isArray(read.layers)) throw new Error(); links = read.links ?? []; comments = read.comments ?? []; guides = read.guides ?? []; design = createDesign(read, { onChange: () => keep() }); chosen = []; keep(); } catch { status.textContent = 'That is not a project file of this editor.'; } draw(); }); } }); input.click(); };
  const play = () => {
    const made = toPrototype(design.get(), links, { title: options.title });
    const frame = make('iframe', { title: 'Prototype', sandbox: 'allow-scripts', srcdoc: made.page, style: 'width:100%;height:80vh;border:0;background:#fff' }), dialog = make('dialog', { style: 'width:96vw;max-width:60rem' }, make('button', { type: 'button', textContent: 'Close', onclick: () => dialog.remove() }), make('p', { textContent: made.problems.join(' ') }), frame);
    root.append(dialog); dialog.showModal();
  };
  const bar = make('div', { className: 'bar', role: 'toolbar', 'aria-label': 'Tools' },
    press('+ Board', () => add({ kind: 'board', name: `Screen ${design.get().layers.length + 1}`, w: 360, h: 640, fill: '#ffffff', children: [] })),
    press('+ Box', () => add({ kind: 'box', w: 160, h: 90, fill: '#2457d6', radius: 8 })), press('+ Circle', () => add({ kind: 'ellipse', w: 100, h: 100, fill: '#f2a93b' })),
    press('+ Text', () => add({ kind: 'text', w: 220, h: 30, text: 'Your text', size: 22, fill: '#17202e' })), press('+ Picture', picture),
    press('Undo', () => { design.undo(); keep(); }), press('Redo', () => { design.redo(); keep(); }),
    press('−', () => { zoom = Math.max(0.2, zoom / 1.25); }, 'Zoom out'), press('+', () => { zoom = Math.min(4, zoom * 1.25); }, 'Zoom in'),
    press('Pen', () => { if (pen) return finishPen(false); pen = []; pinning = false; status.textContent = 'Press to place points, then Finish or Close shape.'; }),
    press('Finish', () => finishPen(false), 'Finish the line'), press('Close shape', () => finishPen(true)),
    press('+ Comment', () => { pinning = !pinning; pen = undefined; if (pinning) status.textContent = 'Press where the comment belongs.'; }),
    press('+ Guide ↕', () => { guides.push({ axis: 'x', at: origin.left + 80 }); keep(); }, 'Add a vertical guide'), press('+ Guide ↔', () => { guides.push({ axis: 'y', at: origin.top + 80 }); keep(); }, 'Add a level guide'),
    press('Export CSS values', () => save('tokens.css', tokensCss(design.get()), 'text/css')),
    press('Play', play), press('Export SVG', () => save('design.svg', toSvg(design.get(), board()?.id), 'image/svg+xml')),
    press('Save file', () => save('design.json', project(), 'application/json')), press('Open file', openFile), status);
  root.replaceChildren(make('div', { className: 'xs' }, bar, layers, stage, properties));
  if (options.live) createPointers(stage, options.live);

  const nudge = (dx: number, dy: number, size = false) => { for (const id of chosen) { const layer = findLayer(design.get().layers, id)?.layer; if (layer && !layer.locked) design.change(id, size ? { w: Math.max(4, layer.w + dx), h: Math.max(4, layer.h + dy) } : { x: layer.x + dx, y: layer.y + dy }, `nudge-${id}`); } design.done(); draw(); (page.querySelector('[aria-pressed=true]') as HTMLElement | null)?.focus(); };
  const remove = () => { design.remove(chosen); chosen = []; };

  const place = (event: PointerEvent | MouseEvent) => { const box = page.getBoundingClientRect(); return { x: Math.round((event.clientX - box.left) / zoom + origin.left), y: Math.round((event.clientY - box.top) / zoom + origin.top) }; };
  function finishPen(closed: boolean) {
    const points = pen; pen = undefined;
    if (!points || points.length < 2) { status.textContent = 'A line needs two points or more.'; return draw(); }
    const into = design.get().layers.find((layer) => layer.kind === 'board' && points[0]!.x >= layer.x && points[0]!.x <= layer.x + layer.w && points[0]!.y >= layer.y && points[0]!.y <= layer.y + layer.h);
    const x = Math.min(...points.map((point) => point.x)), y = Math.min(...points.map((point) => point.y));
    const d = writePath([{ closed, points: points.map((point) => ({ x: point.x - x, y: point.y - y })) }]);
    chosen = [design.add({ kind: 'path', d, x: x - (into?.x ?? 0), y: y - (into?.y ?? 0), w: Math.max(4, ...points.map((point) => point.x - x)), h: Math.max(4, ...points.map((point) => point.y - y)), line: '#17202e', lineWidth: 3, fill: closed ? '#2457d6' : 'none' } as Layer, into?.id)];
    draw();
  }
  page.addEventListener('pointerdown', (event) => {
    if (pen) { event.stopImmediatePropagation(); event.preventDefault(); pen.push(place(event)); draw(); }
    else if (pinning) {
      event.stopImmediatePropagation(); event.preventDefault(); pinning = false;
      const at = place(event), dialog = make('dialog', {}), words = make('textarea', { rows: 3, 'aria-label': 'Comment' });
      dialog.append(make('p', {}, 'Comment'), words, make('div', { className: 'bar' }, press('Keep', () => { if (words.value.trim()) { comments.push({ ...at, text: words.value.trim() }); keep(); } dialog.remove(); }), press('Cancel', () => dialog.remove())));
      root.firstElementChild!.append(dialog); dialog.showModal();
    }
  }, true);
  /** Follows the pointer until it is let go. */
  const follow = (event: PointerEvent, move: (at: { x: number; y: number }) => void) => {
    event.preventDefault(); event.stopPropagation();
    const step = (next: PointerEvent) => { move(place(next)); draw(); };
    const up = () => { removeEventListener('pointermove', step); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); design.done(); keep(); draw(); };
    addEventListener('pointermove', step); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  };

  function drag(event: PointerEvent, id: string, size: boolean) {
    event.preventDefault(); event.stopPropagation();
    if (!chosen.includes(id)) chosen = event.shiftKey ? [...chosen, id] : [id];
    const start = findLayer(design.get().layers, id)!, from = { x: start.layer.x, y: start.layer.y, w: start.layer.w, h: start.layer.h }, x = event.clientX, y = event.clientY;
    if (start.layer.locked) return draw();
    // Guides pull like the edges of another layer.
    const lines = start.parent ? [] : guides.map((guide) => (guide.axis === 'x' ? { x: guide.at, y: -100000, w: 0, h: 0 } : { x: -100000, y: guide.at, w: 0, h: 0 }));
    const others = [...start.list.filter((layer) => layer.id !== id), ...lines];
    let moved = false;
    const move = (next: PointerEvent) => {
      const dx = Math.round((next.clientX - x) / zoom), dy = Math.round((next.clientY - y) / zoom);
      if (!moved && Math.abs(dx) + Math.abs(dy) < 3) return;
      moved = true;
      if (size) design.change(id, { w: Math.max(4, from.w + dx), h: Math.max(4, from.h + dy) }, `drag-${id}`);
      else { const near = snap({ x: from.x + dx, y: from.y + dy, w: from.w, h: from.h }, others, 6 / zoom); design.change(id, { x: near.x, y: near.y }, `drag-${id}`); }
      draw();
    };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); design.done(); draw(); };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    if (!moved) draw();
  }

  function draw() {
    const now = design.get();
    chosen = chosen.filter((id) => findLayer(now.layers, id));
    let right = 400, bottom = 400, left = 0, top = 0;
    walk(now.layers, (layer, parent, x, y) => { if (!parent) { left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x + layer.w); bottom = Math.max(bottom, y + layer.h); } });
    // The engine escapes every text and checks every address it writes, so its SVG can be shown as it is.
    page.innerHTML = now.layers.length ? toSvg(now) : '';
    const svg = page.querySelector('svg');
    if (svg) { svg.setAttribute('viewBox', `${left} ${top} ${right - left + 40} ${bottom - top + 40}`); svg.setAttribute('width', String((right - left + 40) * zoom)); svg.setAttribute('height', String((bottom - top + 40) * zoom)); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', options.title ?? 'The design'); }
    const rows: HTMLElement[] = [];
    walk(now.layers, (layer, parent, x, y) => {
      const name = layer.name ?? (layer.kind === 'text' ? layer.text?.slice(0, 24) : undefined) ?? layer.kind, on = chosen.includes(layer.id);
      if (!layer.hidden) {
        const hit = make('div', { className: 'hit', tabIndex: 0, role: 'button', 'aria-label': name, 'aria-pressed': String(on), style: `left:${(x - left) * zoom}px;top:${(y - top) * zoom}px;width:${layer.w * zoom}px;height:${layer.h * zoom}px`,
          onpointerdown: (event: PointerEvent) => drag(event, layer.id, false),
          onkeydown: (event: KeyboardEvent) => { const step = event.shiftKey ? 10 : 1, ways: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
            if (ways[event.key]) { event.preventDefault(); if (!chosen.includes(layer.id)) chosen = [layer.id]; nudge(...ways[event.key]!, event.altKey); }
            else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); chosen = [layer.id]; draw(); }
            else if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); chosen = [layer.id]; remove(); draw(); } } });
        // A board's own surface is dragged by its name in the list, so a press on empty space scrolls.
        if (layer.kind === 'board') { hit.style.pointerEvents = on ? 'auto' : 'none'; }
        if (on && !layer.locked) hit.append(make('div', { className: 'grip', onpointerdown: (event: PointerEvent) => drag(event, layer.id, true) }));
        page.append(hit);
      }
      rows.push(make('button', { type: 'button', textContent: `${parent ? '↳ ' : ''}${name}${layer.locked ? ' 🔒' : ''}${layer.hidden ? ' (hidden)' : ''}`, 'aria-pressed': String(on), style: on ? 'border-color:#2457d6;font-weight:600' : '', onclick: (event: Event) => { chosen = (event as MouseEvent).shiftKey ? [...chosen, layer.id] : [layer.id]; draw(); } }));
    });
    origin = { left, top };
    page.classList.toggle('drawing', !!pen || pinning);
    const at = (x: number, y: number) => `left:${(x - left) * zoom}px;top:${(y - top) * zoom}px`;
    for (let x = Math.ceil(left / 100) * 100; x < right; x += 100) page.append(make('span', { className: 'rule', style: `left:${(x - left) * zoom}px;top:0` }, `|${x}`));
    for (let y = Math.ceil(top / 100) * 100; y < bottom; y += 100) if (y) page.append(make('span', { className: 'rule', style: `left:0;top:${(y - top) * zoom}px` }, `—${y}`));
    guides.forEach((guide, index) => page.append(make('div', { className: `guide ${guide.axis}`, role: 'separator', tabIndex: 0, 'aria-label': `Guide at ${guide.at}. Drag to move, Delete to remove.`, style: guide.axis === 'x' ? `left:${(guide.at - left) * zoom}px` : `top:${(guide.at - top) * zoom}px`,
      onpointerdown: (event: PointerEvent) => follow(event, (to) => { guides[index]!.at = guide.axis === 'x' ? to.x : to.y; }),
      onkeydown: (event: KeyboardEvent) => { if (event.key === 'Delete' || event.key === 'Backspace') { guides.splice(index, 1); keep(); draw(); } } })));
    comments.forEach((comment, index) => page.append(make('button', { type: 'button', className: 'pin', textContent: String(index + 1), 'aria-label': `Comment ${index + 1}: ${comment.text}`, style: at(comment.x, comment.y), onclick: () => { status.textContent = comment.text; } })));
    for (const point of pen ?? []) page.append(make('div', { className: 'dot', style: at(point.x, point.y) }));
    // The points of one chosen line or shape can be dragged.
    const one = chosen.length === 1 && !pen ? findLayer(now.layers, chosen[0]!) : undefined;
    if (one && one.layer.kind === 'path' && !one.layer.locked && !one.layer.turn) {
      const { layer: path, x: px, y: py } = one;
      const shape = readPath(path.d ?? '');
      shape.forEach((line, n) => line.points.forEach((point, m) => page.append(make('div', { className: 'dot', 'data-point': `${n}-${m}`, style: at(px + point.x, py + point.y), onpointerdown: (event: PointerEvent) => follow(event, (to) => {
        const next = movePoint(readPath(findLayer(design.get().layers, path.id)!.layer.d ?? ''), n, m, { x: to.x - px, y: to.y - py });
        design.edit((draft) => { const found = findLayer(draft.layers, path.id)!.layer; found.d = writePath(next); found.w = Math.max(4, ...next.flatMap((each) => each.points.map((p) => p.x))); found.h = Math.max(4, ...next.flatMap((each) => each.points.map((p) => p.y))); }, `point-${path.id}`);
      }) }))));
    }
    layers.replaceChildren(make('strong', {}, 'Layers'), ...rows, ...(comments.length ? [make('strong', {}, 'Comments'), ...comments.map((comment, index) => make('div', { className: 'bar' }, make('span', {}, `${index + 1}. ${comment.text}`), press('Done', () => { comments.splice(index, 1); keep(); }, `Remove comment ${index + 1}`)))] : []));
    const layer = chosen.length === 1 ? findLayer(now.layers, chosen[0]!)?.layer : undefined;
    const set = (change: Partial<Layer>) => { design.change(layer!.id, change); draw(); };
    const field = (label: string, name: keyof Layer, type = 'number', fallback: string | number = 0) => make('label', {}, label, make('input', { type, value: String(layer![name] ?? fallback), onchange: (event: Event) => { const value = (event.target as HTMLInputElement).value; set({ [name]: type === 'number' ? Number(value) || 0 : value }); } }));
    const parts: Array<Node | false> = [];
    if (layer) {
      parts.push(field('Name', 'name', 'text', ''), field('X', 'x'), field('Y', 'y'), field('Width', 'w'), field('Height', 'h'), field(layer.kind === 'text' ? 'Colour' : 'Fill', 'fill', 'color', '#000000'), layer.kind !== 'text' && field('Corner', 'radius'), field('Turn', 'turn'),
        layer.kind === 'text' && make('label', {}, 'Text', make('textarea', { value: layer.text ?? '', onchange: (event: Event) => set({ text: (event.target as HTMLTextAreaElement).value }) })), layer.kind === 'text' && field('Size', 'size', 'number', 16));
      // Gradient, shadow and the shared colours.
      const colour = (value: unknown, other: string) => { try { const read = String(tokenValue(now, value as string | undefined) ?? other); return /^#[0-9a-f]{6}$/i.test(read) ? read : other; } catch { return other; } };
      const picker = (label: string, value: string, run: (value: string) => void) => make('label', {}, label, make('input', { type: 'color', value, onchange: (event: Event) => run((event.target as HTMLInputElement).value) }));
      const number = (label: string, value: number, run: (value: number) => void) => make('label', {}, label, make('input', { type: 'number', value: String(value), onchange: (event: Event) => run(Number((event.target as HTMLInputElement).value) || 0) }));
      const tick = (label: string, on: boolean, run: (on: boolean) => void) => make('label', {}, label, make('input', { type: 'checkbox', checked: on, onchange: (event: Event) => run((event.target as HTMLInputElement).checked) }));
      const blend = layer.blend, shadow = layer.shadows?.[0];
      parts.push(tick('Gradient', !!blend, (on) => set({ blend: on ? { turn: 180, stops: [{ at: 0, color: colour(layer.fill, '#2457d6') }, { at: 1, color: '#f2a93b' }] } : undefined })));
      if (blend) parts.push(...blend.stops.map((stop, n) => picker(n ? 'To' : 'From', colour(stop.color, '#000000'), (value) => set({ blend: { ...blend, stops: blend.stops.map((each, m) => (m === n ? { ...each, color: value } : each)) } }))), number('Angle', blend.turn ?? 0, (turn) => set({ blend: { ...blend, turn } })), tick('Round', blend.kind === 'circle', (on) => set({ blend: { ...blend, kind: on ? 'circle' : 'line' } })));
      parts.push(tick('Shadow', !!shadow, (on) => set({ shadows: on ? [{ x: 0, y: 6, blur: 16, color: '#00000055' }] : undefined })));
      if (shadow) { const change = (next: object) => set({ shadows: [{ ...shadow, ...next }, ...layer!.shadows!.slice(1)] }); parts.push(number('Shadow right', shadow.x ?? 0, (x) => change({ x })), number('Shadow down', shadow.y ?? 0, (y) => change({ y })), number('Shadow softness', shadow.blur ?? 0, (blur) => change({ blur })), picker('Shadow colour', colour(shadow.color?.slice(0, 7), '#000000'), (value) => change({ color: `${value}55` }))); }
      const names = Object.keys(now.tokens);
      if (names.length) parts.push(make('label', {}, 'Shared colour', make('select', { onchange: (event: Event) => { const name = (event.target as HTMLSelectElement).value; set({ fill: name ? `{${name}}` : colour(layer!.fill, '#000000') }); } }, make('option', { value: '' }, '—'), ...names.map((name) => make('option', { value: name, selected: layer!.fill === `{${name}}` }, name)))));
      const named = make('input', { type: 'text', placeholder: 'Name, such as brand', 'aria-label': 'Name of the shared colour' });
      parts.push(make('div', { className: 'bar' }, named, press('Share this colour', () => { const name = named.value.trim().replace(/[{}]/g, ''); if (!name) throw new Error('Give the colour a name first.'); design.edit((draft) => { draft.tokens[name] = colour(layer!.fill, '#000000'); findLayer(draft.layers, layer!.id)!.layer.fill = `{${name}}`; }); })));
      if (names.length) parts.push(...names.map((name) => picker(`{${name}}`, colour(now.tokens[name], '#000000'), (value) => { design.edit((draft) => { draft.tokens[name] = value; }); draw(); })));
      const link = links.find((one) => one.from === layer.id);
      const others = now.layers.filter((one) => one.kind === 'board' && one.id !== board()?.id);
      if (layer.kind !== 'board' && others.length) parts.push(make('label', {}, 'On press, go to', make('select', { onchange: (event: Event) => { const to = (event.target as HTMLSelectElement).value; links = links.filter((one) => one.from !== layer.id); if (to) links.push({ from: layer.id, to }); keep(); } }, make('option', { value: '' }, '—'), ...others.map((one) => make('option', { value: one.id, selected: link?.to === one.id }, one.name ?? one.id)))));
      parts.push(make('div', { className: 'bar' }, press('Delete', remove), press('Copy', () => { const { parent } = findLayer(now.layers, layer.id)!; const copy = JSON.parse(JSON.stringify(layer)) as Layer; walk([copy], (one) => { one.id = `${one.id}-${Math.random().toString(36).slice(2, 6)}`; }); copy.x += 16; copy.y += 16; chosen = [design.add(copy, parent?.id)]; }),
        press(layer.locked ? 'Unlock' : 'Lock', () => design.change(layer.id, { locked: !layer.locked })), press(layer.hidden ? 'Show' : 'Hide', () => design.change(layer.id, { hidden: !layer.hidden })),
        press('Copy CSS', () => { const css = toCss(design.get(), layer.id); void navigator.clipboard?.writeText(css); status.textContent = css; })));
    } else if (chosen.length > 1) {
      parts.push(make('p', {}, `${chosen.length} chosen`), make('div', { className: 'bar' }, press('Group', () => { chosen = [design.group(chosen)]; }), ...(['union', 'subtract', 'intersect', 'exclude'] as const).map((how) => press(how.replace(/^./, (one) => one.toUpperCase()), () => {
        const found = chosen.map((id) => findLayer(design.get().layers, id)!), joined = joinLayers(found.map((one) => one.layer), how, `join-${Date.now().toString(36)}`), into = found[0]!.parent?.id;
        design.remove(chosen); chosen = [design.add(joined, into)];
      })), press('Delete', remove)));
    } else parts.push(make('p', {}, 'Choose a layer, or add one. Shift and a press chooses several. Arrows move, Alt and arrows resize.'));
    properties.replaceChildren(make('strong', {}, 'Properties'), ...parts.filter(Boolean) as Node[]);
  }
  zoom = Math.min(1, (root.clientWidth || 360) / 440);
  draw();
  return { get design() { return design.get(); }, get links() { return links; }, draw };
}
