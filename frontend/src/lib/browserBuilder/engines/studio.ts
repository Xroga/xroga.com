/**
 * A whole design editor on the design engine: boards, shapes, text and pictures; drag, resize and type; layers, undo,
 * joining shapes, links between boards that can be clicked through; SVG, CSS and project files out. It works by
 * finger, mouse and keyboard.
 */
import { createDesign, findLayer, toCss, toSvg, walk, snap, type Design, type Layer } from './design';
import { joinLayers, toPrototype, type ScreenLink } from './shapes';

const STYLE = `.xs{font:15px system-ui,sans-serif;display:grid;gap:.5rem;padding:.5rem;background:#eef0f4;color:#17202e;min-height:100vh;align-content:start}
.xs *{box-sizing:border-box}.xs button,.xs input,.xs select,.xs textarea{font:inherit;min-height:2.6rem;border:1px solid #c3cad8;border-radius:8px;background:#fff;color:inherit;padding:.4rem .6rem}.xs input[type=color]{padding:.1rem;width:3.5rem}
.xs :focus-visible{outline:3px solid #2457d6}.xs .bar{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}.xs .stage{position:relative;overflow:auto;background:#d9dde5;border-radius:10px;height:60vh;touch-action:none}
.xs .page{position:relative;background:#fff;transform-origin:0 0}.xs .page>svg{display:block}.xs .hit{position:absolute;border:1px dashed transparent;touch-action:none;cursor:move}.xs .hit[aria-pressed=true]{border:2px solid #2457d6}
.xs .grip{position:absolute;right:-12px;bottom:-12px;width:24px;height:24px;border-radius:50%;background:#2457d6;cursor:nwse-resize;touch-action:none}
.xs .panel{background:#fff;border-radius:10px;padding:.6rem;display:grid;gap:.5rem}.xs label{display:flex;gap:.4rem;align-items:center;justify-content:space-between}.xs label input,.xs label textarea{flex:1;min-width:0;max-width:16rem}
@media (max-width:59.99rem){.xs>.bar{order:-2}.xs>.stage{order:-1}}
@media (min-width:60rem){.xs{grid-template-columns:14rem 1fr 18rem}.xs>.bar{grid-column:1/-1}.xs .stage{height:80vh}}`;

export function createStudio(target: Element | string, options: { title?: string; key?: string; start?: Partial<Design> } = {}) {
  const root = typeof target === 'string' ? document.querySelector(target)! : target, key = options.key ?? 'design';
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: Array<Node | string | false | null | undefined>): HTMLElementTagNameMap[K] => {
    const element = document.createElement(tag);
    for (const [name, value] of Object.entries(props)) { if (value === undefined) continue; if (name.startsWith('on')) element.addEventListener(name.slice(2), value as EventListener); else if (name in element) (element as unknown as Record<string, unknown>)[name] = value; else element.setAttribute(name, String(value)); }
    element.append(...children.filter((child): child is Node | string => !!child || child === ''));
    return element;
  };
  let links: ScreenLink[] = [], saved: (Partial<Design> & { links?: ScreenLink[] }) | undefined;
  try { saved = JSON.parse(localStorage.getItem(key) ?? 'null') ?? undefined; } catch { saved = undefined; }
  links = saved?.links ?? [];
  const first: Partial<Design> = saved ?? options.start ?? { layers: [{ id: 'l1', kind: 'board', name: 'Screen 1', x: 0, y: 0, w: 360, h: 640, fill: '#ffffff', children: [] }] };
  const keep = () => { try { localStorage.setItem(key, JSON.stringify({ ...design.get(), links })); } catch { status.textContent = 'This device is full: the last change is not saved. Save the project to a file.'; } };
  let design = createDesign(first, { onChange: () => keep() });
  let chosen: string[] = [], zoom = 1;
  if (!document.getElementById('xroga-studio-style')) document.head.append(make('style', { id: 'xroga-studio-style', textContent: STYLE }));
  const page = make('div', { className: 'page' }), stage = make('div', { className: 'stage' }, page), layers = make('div', { className: 'panel' }), properties = make('div', { className: 'panel' }), status = make('p', { role: 'status' });
  const press = (label: string, run: () => void, title?: string) => make('button', { type: 'button', textContent: label, 'aria-label': title ?? label, onclick: () => { try { status.textContent = ''; run(); } catch (error) { status.textContent = (error as Error).message; } draw(); } });
  const board = (): Layer | undefined => { let found: Layer | undefined; for (const id of chosen) { const at = findLayer(design.get().layers, id); if (at) found = at.layer.kind === 'board' ? at.layer : at.parent; } return found?.kind === 'board' ? found : design.get().layers.find((layer) => layer.kind === 'board'); };
  const add = (layer: Omit<Layer, 'id' | 'x' | 'y'>) => { const into = layer.kind === 'board' ? undefined : board(), many = design.get().layers.length; const at = into ? { x: 30 + (into.children?.length ?? 0) % 8 * 12, y: 30 + (into.children?.length ?? 0) % 8 * 12 } : { x: many * 400, y: 0 }; chosen = [design.add({ ...layer, ...at } as Layer, into?.id)]; };
  const picture = () => { const input = make('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', onchange: () => { const file = input.files?.[0]; if (!file) return; const reader = new FileReader(); reader.onload = () => { add({ kind: 'image', w: 200, h: 150, src: String(reader.result) }); draw(); }; reader.readAsDataURL(file); } }); input.click(); };
  const save = (name: string, text: string, type: string) => { const link = make('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }); link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000); };
  const openFile = () => { const input = make('input', { type: 'file', accept: '.json', onchange: () => { void input.files?.[0]?.text().then((text) => { try { const read = JSON.parse(text) as Design & { links?: ScreenLink[] }; if (!Array.isArray(read.layers)) throw new Error(); links = read.links ?? []; design = createDesign(read, { onChange: () => keep() }); chosen = []; keep(); } catch { status.textContent = 'That is not a project file of this editor.'; } draw(); }); } }); input.click(); };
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
    press('Play', play), press('Export SVG', () => save('design.svg', toSvg(design.get(), board()?.id), 'image/svg+xml')),
    press('Save file', () => save('design.json', JSON.stringify({ ...design.get(), links }), 'application/json')), press('Open file', openFile), status);
  root.replaceChildren(make('div', { className: 'xs' }, bar, layers, stage, properties));

  const nudge = (dx: number, dy: number, size = false) => { for (const id of chosen) { const layer = findLayer(design.get().layers, id)?.layer; if (layer && !layer.locked) design.change(id, size ? { w: Math.max(4, layer.w + dx), h: Math.max(4, layer.h + dy) } : { x: layer.x + dx, y: layer.y + dy }, `nudge-${id}`); } design.done(); draw(); (page.querySelector('[aria-pressed=true]') as HTMLElement | null)?.focus(); };
  const remove = () => { design.remove(chosen); chosen = []; };

  function drag(event: PointerEvent, id: string, size: boolean) {
    event.preventDefault(); event.stopPropagation();
    if (!chosen.includes(id)) chosen = event.shiftKey ? [...chosen, id] : [id];
    const start = findLayer(design.get().layers, id)!, from = { x: start.layer.x, y: start.layer.y, w: start.layer.w, h: start.layer.h }, x = event.clientX, y = event.clientY;
    if (start.layer.locked) return draw();
    const others = start.list.filter((layer) => layer.id !== id);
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
    layers.replaceChildren(make('strong', {}, 'Layers'), ...rows);
    const layer = chosen.length === 1 ? findLayer(now.layers, chosen[0]!)?.layer : undefined;
    const set = (change: Partial<Layer>) => { design.change(layer!.id, change); draw(); };
    const field = (label: string, name: keyof Layer, type = 'number', fallback: string | number = 0) => make('label', {}, label, make('input', { type, value: String(layer![name] ?? fallback), onchange: (event: Event) => { const value = (event.target as HTMLInputElement).value; set({ [name]: type === 'number' ? Number(value) || 0 : value }); } }));
    const parts: Array<Node | false> = [];
    if (layer) {
      parts.push(field('Name', 'name', 'text', ''), field('X', 'x'), field('Y', 'y'), field('Width', 'w'), field('Height', 'h'), field(layer.kind === 'text' ? 'Colour' : 'Fill', 'fill', 'color', '#000000'), layer.kind !== 'text' && field('Corner', 'radius'), field('Turn', 'turn'),
        layer.kind === 'text' && make('label', {}, 'Text', make('textarea', { value: layer.text ?? '', onchange: (event: Event) => set({ text: (event.target as HTMLTextAreaElement).value }) })), layer.kind === 'text' && field('Size', 'size', 'number', 16));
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
