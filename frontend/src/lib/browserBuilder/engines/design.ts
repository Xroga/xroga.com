/**
 * The inside of a design editor: layers on boards, rows and columns that arrange themselves, sizes that follow their
 * board, shared colours and components, undo for whole gestures, and pictures and CSS out. Studied in Batch 7 (Penpot);
 * the code is Xroga's own.
 */
export type Pin = 'start' | 'end' | 'both' | 'center' | 'scale';
export interface Flow { direction?: 'row' | 'column'; gap?: number; padding?: number | readonly [number, number, number, number]; justify?: 'start' | 'center' | 'end' | 'between' | 'around'; align?: 'start' | 'center' | 'end' | 'stretch'; wrap?: boolean }
/** Columns and rows: a number is pixels, '2fr' a share of what is left, 'auto' as large as what is in it. `areas` names cells as CSS does. */
export interface Grid { columns: ReadonlyArray<number | string>; rows?: ReadonlyArray<number | string>; gap?: number | readonly [number, number]; padding?: number | readonly [number, number, number, number]; areas?: readonly string[] }
export interface Layer {
  id: string; kind: 'board' | 'group' | 'box' | 'ellipse' | 'text' | 'image' | 'path'; name?: string; x: number; y: number; w: number; h: number;
  /** Colours that run into each other, in place of fill. Stops lie from 0 to 1. */ blend?: { kind?: 'line' | 'circle'; turn?: number; stops: ReadonlyArray<{ at: number; color: string }> };
  shadows?: ReadonlyArray<{ x?: number; y?: number; blur?: number; spread?: number; color?: string; inside?: boolean }>; blur?: number; /** Blurs what lies behind, as frosted glass. */ glass?: number;
  /** One for each corner, from the top left and on clockwise, in place of radius. */ corners?: readonly [number, number, number, number]; /** The part of a picture that is seen, as shares from 0 to 1. */ crop?: { x: number; y: number; w: number; h: number }; fit?: 'cover' | 'contain' | 'stretch'; /** In a group: its first layer is only the shape through which the others are seen. */ mask?: boolean;
  turn?: number; fill?: string; line?: string; lineWidth?: number; radius?: number; opacity?: number; hidden?: boolean; locked?: boolean;
  text?: string; size?: number; weight?: number; font?: string; leading?: number; textAlign?: 'left' | 'center' | 'right'; src?: string; d?: string;
  /** How it follows its board when that changes size. */ pinX?: Pin; pinY?: Pin;
  /** Arranges the layers inside. */ flow?: Flow; /** Or in columns and rows; `cell` says where a layer lies, by place or by the name of an area. */ grid?: Grid; cell?: { column?: number; row?: number; across?: number; down?: number; area?: string }; growX?: boolean; growY?: boolean; hugX?: boolean; hugY?: boolean;
  /** Copy of a component: which one, and the layer of it that this stands for. */ of?: string; part?: string; children?: Layer[];
}
export interface Design { layers: Layer[]; tokens: Record<string, string | number>; themes?: Record<string, Record<string, string | number>>; theme?: string; components: Record<string, Layer> }
const round = (value: number) => Number(value.toFixed(3)) || 0;
const copy = <T>(value: T): T => (value === undefined ? value : JSON.parse(JSON.stringify(value)) as T);
/** Walks every layer, with the place of its parent on the canvas. */
export function walk(layers: readonly Layer[], see: (layer: Layer, parent: Layer | undefined, x: number, y: number) => void, parent?: Layer, x = 0, y = 0): void {
  for (const layer of layers) { see(layer, parent, x + layer.x, y + layer.y); if (layer.children) walk(layer.children, see, layer, x + layer.x, y + layer.y); }
}
export function findLayer(layers: readonly Layer[], id: string): { layer: Layer; parent?: Layer; list: Layer[]; at: number; x: number; y: number } | undefined {
  let found: ReturnType<typeof findLayer>;
  walk(layers, (layer, parent, x, y) => { if (layer.id === id) { const list = (parent ? parent.children! : layers) as Layer[]; found = { layer, ...(parent ? { parent } : {}), list, at: list.indexOf(layer), x, y }; } });
  return found;
}
/** The value behind a name such as {color.brand}. Names may point at others and may be worked out: {space} * 2. A circle is an error. */
export function tokenValue(design: Pick<Design, 'tokens' | 'themes' | 'theme'>, value: string | number | undefined, path: readonly string[] = []): string | number | undefined {
  if (typeof value !== 'string' || !value.includes('{')) return value;
  const one = (name: string): string | number => {
    if (path.includes(name)) throw new Error(`${[...path, name].join(' → ')}: a name cannot stand for itself.`);
    const own = (design.theme ? design.themes?.[design.theme]?.[name] : undefined) ?? design.tokens[name];
    if (own === undefined) throw new Error(`There is no “${name}” among the shared values.`);
    return tokenValue(design, own, [...path, name])!;
  };
  const whole = /^\{([^{}]+)\}$/.exec(value.trim());
  if (whole) return one(whole[1]!);
  const filled = value.replace(/\{([^{}]+)\}/g, (_, name: string) => String(one(name))), sum = /^\s*(-?[\d.]+)\s*([-+*/])\s*(-?[\d.]+)\s*$/.exec(filled);
  if (!sum) return filled;
  const a = Number(sum[1]), b = Number(sum[3]);
  return round(sum[2] === '+' ? a + b : sum[2] === '-' ? a - b : sum[2] === '*' ? a * b : b ? a / b : 0);
}
/** Changes the size of a layer and moves what is inside as each part is pinned. */
export function resize(layer: Layer, w: number, h: number): Layer {
  const fit = (pin: Pin | undefined, at: number, size: number, was: number, now: number): [number, number] => {
    switch (pin ?? (layer.kind === 'group' ? 'scale' : 'start')) {
      case 'end': return [at + now - was, size];
      case 'both': return [at, Math.max(size + now - was, 1)];
      case 'center': return [at + (now - was) / 2, size];
      case 'scale': return was ? [at * now / was, Math.max(size * now / was, 1)] : [at, size];
      default: return [at, size];
    }
  };
  const next = { ...layer, w: round(Math.max(w, 1)), h: round(Math.max(h, 1)) };
  if (layer.children && !layer.flow && !layer.grid) next.children = layer.children.map((child) => { const [x, cw] = fit(child.pinX, child.x, child.w, layer.w, next.w), [y, ch] = fit(child.pinY, child.y, child.h, layer.h, next.h); return { ...resize(child, cw, ch), x: round(x), y: round(y) }; });
  return next;
}
const pads = (flow: Flow): readonly [number, number, number, number] => (Array.isArray(flow.padding) ? flow.padding as unknown as [number, number, number, number] : Array(4).fill(flow.padding ?? 0) as unknown as [number, number, number, number]);
const areaCells = (grid: Grid): Map<string, { column: number; row: number; across: number; down: number }> => {
  const out = new Map<string, { column: number; row: number; across: number; down: number }>();
  (grid.areas ?? []).forEach((line, row) => line.trim().split(/\s+/).forEach((name, column) => { if (/^\.+$/.test(name)) return; const found = out.get(name); if (!found) out.set(name, { column: column + 1, row: row + 1, across: 1, down: 1 }); else { found.across = Math.max(found.across, column + 2 - found.column); found.down = Math.max(found.down, row + 2 - found.row); } }));
  return out;
};
function arrangeGrid(layer: Layer): Layer {
  const grid = layer.grid!, [top, right, bottom, left] = pads(grid as Flow), [gapY, gapX] = Array.isArray(grid.gap) ? grid.gap as unknown as [number, number] : [Number(grid.gap ?? 0), Number(grid.gap ?? 0)], named = areaCells(grid), shown = layer.children!.filter((child) => !child.hidden), count = grid.columns.length;
  if (!count) throw new Error('A grid needs at least one column.');
  const taken = new Set<string>(), places = new Map<string, { column: number; row: number; across: number; down: number }>(), free = (column: number, row: number, across: number, down: number) => { for (let r = row; r < row + down; r += 1) for (let c = column; c < column + across; c += 1) if (c > count || taken.has(`${c},${r}`)) return false; return true; };
  const take = (child: Layer, column: number, row: number, across: number, down: number) => { for (let r = row; r < row + down; r += 1) for (let c = column; c < column + across; c += 1) taken.add(`${c},${r}`); places.set(child.id, { column, row, across, down }); };
  const want = (child: Layer) => (child.cell?.area ? named.get(child.cell.area) : undefined) ?? child.cell ?? {}, across = (child: Layer) => Math.min(want(child).across ?? 1, count);
  // Those with a place of their own first; the others fill the cells that are left, row by row.
  for (const child of shown) { const at = want(child); if (at.column && at.row) take(child, Math.min(at.column, count), at.row, Math.min(across(child), count - Math.min(at.column, count) + 1), at.down ?? 1); }
  for (const child of shown) if (!places.has(child.id)) { const at = want(child), down = at.down ?? 1; for (let cell = 0; ; cell += 1) { const column = cell % count + 1, row = Math.floor(cell / count) + 1; if ((at.column && at.column !== column) || (at.row && at.row !== row && cell < 10_000) || !free(column, row, across(child), down)) continue; take(child, column, row, across(child), down); break; } }
  const rowCount = Math.max(grid.rows?.length ?? 0, ...[...places.values()].map((at) => at.row + at.down - 1), 1), rows = Array.from({ length: rowCount }, (_, index) => grid.rows?.[index] ?? 'auto');
  const sizes = (tracks: ReadonlyArray<number | string>, whole: number, gap: number, side: 'w' | 'h', from: 'column' | 'row', span: 'across' | 'down', hug: boolean) => {
    const fit = tracks.map((track, index) => (typeof track === 'number' ? track : shown.reduce((most, child) => { const at = places.get(child.id)!; return at[from] === index + 1 && at[span] === 1 ? Math.max(most, child[side]) : most; }, 0))), share = tracks.map((track) => (typeof track === 'string' ? Number(/^([\d.]+)fr$/.exec(track)?.[1] ?? 0) : 0)), all = share.reduce((a, b) => a + b, 0);
    if (!all || hug) return fit;
    const left = Math.max(whole - gap * (tracks.length - 1) - fit.reduce((sum, one, index) => sum + (share[index] ? 0 : one), 0), 0); return fit.map((one, index) => (share[index] ? left * share[index]! / all : one));
  };
  const wide = sizes(grid.columns, layer.w - left - right, gapX, 'w', 'column', 'across', Boolean(layer.hugX)), tall = sizes(rows, layer.h - top - bottom, gapY, 'h', 'row', 'down', Boolean(layer.hugY)), edge = (list: number[], gap: number, upTo: number) => list.slice(0, upTo).reduce((sum, one) => sum + one + gap, 0);
  const children = layer.children!.map((child) => { const at = places.get(child.id); if (!at) return child; const w = edge(wide, gapX, at.column - 1 + at.across) - edge(wide, gapX, at.column - 1) - gapX, h = edge(tall, gapY, at.row - 1 + at.down) - edge(tall, gapY, at.row - 1) - gapY, sized = w !== child.w || h !== child.h ? arrange(resize(child, w, h)) : child; return { ...sized, x: round(left + edge(wide, gapX, at.column - 1)), y: round(top + edge(tall, gapY, at.row - 1)) }; });
  return { ...layer, children, ...(layer.hugX ? { w: round(edge(wide, gapX, wide.length) - gapX + left + right) } : {}), ...(layer.hugY ? { h: round(edge(tall, gapY, tall.length) - gapY + top + bottom) } : {}) };
}
/** Sets out every row and column, from the inside to the outside and back, as the browser would. */
export function arrange(layer: Layer): Layer {
  let next: Layer = { ...layer, ...(layer.children ? { children: layer.children.map(arrange) } : {}) };
  if (next.grid && next.children) return arrangeGrid(next);
  const flow = next.flow;
  if (!flow || !next.children) return next;
  const row = (flow.direction ?? 'row') === 'row', [top, right, bottom, left] = pads(flow), gap = flow.gap ?? 0, shown = next.children.filter((child) => !child.hidden);
  const main = (child: Layer) => (row ? child.w : child.h), cross = (child: Layer) => (row ? child.h : child.w), grows = (child: Layer) => (row ? child.growX : child.growY), hugMain = row ? next.hugX : next.hugY, hugCross = row ? next.hugY : next.hugX;
  const before = row ? left + right : top + bottom, around = row ? top + bottom : left + right;
  let room = (row ? next.w : next.h) - before;
  if (hugMain) room = shown.reduce((sum, child) => sum + main(child), 0) + gap * Math.max(shown.length - 1, 0);
  const lines: Layer[][] = [[]];
  let used = 0;
  for (const child of shown) { const size = grows(child) ? 0 : main(child), line = lines.at(-1)!; if (flow.wrap && !hugMain && line.length && used + gap + size > room + 0.01) { lines.push([child]); used = size; } else { used += (line.length ? gap : 0) + size; line.push(child); } }
  const tall = lines.map((line) => line.reduce((most, child) => Math.max(most, cross(child)), 0)), allTall = tall.reduce((a, b) => a + b, 0) + gap * (lines.length - 1);
  if (hugMain) next = { ...next, [row ? 'w' : 'h']: round(room + before) };
  if (hugCross) next = { ...next, [row ? 'h' : 'w']: round(allTall + around) };
  if (lines.length === 1 && !hugCross) tall[0] = Math.max((row ? next.h : next.w) - around, 0);
  const placed = new Map<string, Layer>();
  let acrossAt = row ? top : left;
  lines.forEach((line, index) => {
    const growing = line.filter(grows), fixed = line.filter((child) => !grows(child)).reduce((sum, child) => sum + main(child), 0) + gap * Math.max(line.length - 1, 0), each = growing.length ? Math.max((room - fixed) / growing.length, 1) : 0, spare = growing.length ? 0 : Math.max(room - fixed, 0), just = flow.justify ?? 'start';
    let at = (row ? left : top) + (just === 'center' ? spare / 2 : just === 'end' ? spare : just === 'around' ? spare / line.length / 2 : 0);
    const between = gap + (just === 'between' && line.length > 1 ? spare / (line.length - 1) : just === 'around' ? spare / line.length : 0);
    for (const child of line) {
      const long = grows(child) ? each : main(child), stretch = flow.align === 'stretch' || (row ? child.growY : child.growX), wide = stretch ? tall[index]! : cross(child), off = stretch || !flow.align || flow.align === 'start' ? 0 : (tall[index]! - wide) * (flow.align === 'center' ? 0.5 : 1);
      const w = row ? long : wide, h = row ? wide : long, sized = w !== child.w || h !== child.h ? arrange(resize(child, w, h)) : child;
      placed.set(child.id, { ...sized, x: round(row ? at : acrossAt + off), y: round(row ? acrossAt + off : at) });
      at += long + between;
    }
    acrossAt += tall[index]! + gap;
  });
  return { ...next, children: (next.children ?? []).map((child) => placed.get(child.id) ?? child) };
}
/** Lines layers up, or spreads them so the gaps between them are equal. */
export function alignLayers(layers: readonly Layer[], how: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'spread-x' | 'spread-y', within?: { x: number; y: number; w: number; h: number }): Layer[] {
  if (!layers.length) return [];
  const box = within ?? bounds(layers);
  if (how === 'spread-x' || how === 'spread-y') {
    const at = how === 'spread-x' ? 'x' : 'y', size = how === 'spread-x' ? 'w' : 'h', order = [...layers].sort((a, b) => a[at] - b[at]), gap = (box[size] - layers.reduce((sum, layer) => sum + layer[size], 0)) / Math.max(layers.length - 1, 1), places = new Map<string, number>();
    let place = box[at];
    for (const layer of order) { places.set(layer.id, round(place)); place += layer[size] + gap; }
    return layers.map((layer) => ({ ...layer, [at]: places.get(layer.id)! }));
  }
  return layers.map((layer) => (how === 'left' ? { ...layer, x: box.x } : how === 'right' ? { ...layer, x: round(box.x + box.w - layer.w) } : how === 'center' ? { ...layer, x: round(box.x + (box.w - layer.w) / 2) } : how === 'top' ? { ...layer, y: box.y } : how === 'bottom' ? { ...layer, y: round(box.y + box.h - layer.h) } : { ...layer, y: round(box.y + (box.h - layer.h) / 2) }));
}
export function bounds(layers: readonly Layer[]): { x: number; y: number; w: number; h: number } {
  const x = Math.min(...layers.map((layer) => layer.x)), y = Math.min(...layers.map((layer) => layer.y));
  return { x, y, w: round(Math.max(...layers.map((layer) => layer.x + layer.w)) - x), h: round(Math.max(...layers.map((layer) => layer.y + layer.h)) - y) };
}
/** Pulls a moving layer to the edges and middles of others when it comes near, and says which lines to draw. */
export function snap(moving: { x: number; y: number; w: number; h: number }, others: ReadonlyArray<{ x: number; y: number; w: number; h: number }>, near = 6): { x: number; y: number; lines: Array<{ axis: 'x' | 'y'; at: number }> } {
  const lines: Array<{ axis: 'x' | 'y'; at: number }> = [], one = (axis: 'x' | 'y', size: 'w' | 'h') => {
    let best: { off: number; at: number } | undefined;
    for (const other of others) for (const to of [other[axis], other[axis] + other[size] / 2, other[axis] + other[size]]) for (const from of [moving[axis], moving[axis] + moving[size] / 2, moving[axis] + moving[size]]) if (Math.abs(to - from) <= near && Math.abs(to - from) < Math.abs(best?.off ?? Infinity)) best = { off: to - from, at: to };
    if (best) lines.push({ axis, at: best.at });
    return round(moving[axis] + (best?.off ?? 0));
  };
  return { x: one('x', 'w'), y: one('y', 'h'), lines };
}

const LOOK = ['fill', 'line', 'lineWidth', 'radius', 'opacity', 'text', 'size', 'weight', 'font', 'leading', 'textAlign', 'src', 'hidden', 'w', 'h', 'x', 'y'] as const;
/** createDesign(saved): the document of an editor. Every change goes through edit(), so each can be undone; edits with one `group` name are undone together, as a drag is. */
export function createDesign(saved?: Partial<Design>, options: { most?: number; newId?(): string; onChange?(design: Design): void } = {}) {
  let design: Design = { layers: [], tokens: {}, components: {}, ...copy(saved ?? {}) }, count = 0, group: string | undefined;
  const back: string[] = [], forward: string[] = [];
  walk(design.layers, () => { count += 1; });
  const newId = options.newId ?? (() => { let id; do { count += 1; id = `l${count.toString(36)}`; } while (findLayer(design.layers, id)); return id; });
  const edit = (change: (draft: Design) => void, name?: string): Design => {
    const before = JSON.stringify(design), draft = JSON.parse(before) as Design;
    change(draft);
    draft.layers = draft.layers.map(arrange);
    const after = JSON.stringify(draft);
    if (after === before) return design;
    if (!name || name !== group || !back.length) { back.push(before); if (back.length > (options.most ?? 100)) back.shift(); }
    group = name; forward.length = 0; design = draft; options.onChange?.(design);
    return design;
  };
  const go = (from: string[], to: string[]) => { const state = from.pop(); if (state === undefined) return false; to.push(JSON.stringify(design)); design = JSON.parse(state) as Design; group = undefined; options.onChange?.(design); return true; };
  const need = (draft: Design, id: string) => { const found = findLayer(draft.layers, id); if (!found) throw new Error(`There is no layer “${id}”.`); return found; };
  const fresh = (layer: Layer, component?: string): Layer => ({ ...layer, id: newId(), ...(component ? { part: layer.part ?? layer.id } : {}), ...(layer.children ? { children: layer.children.map((child) => fresh(child, component)) } : {}) });
  return {
    get: () => design, edit,
    undo: () => go(back, forward), redo: () => go(forward, back), canUndo: () => back.length > 0, canRedo: () => forward.length > 0,
    /** Ends a gesture, so the next edit with the same name is a new step. */ done: () => { group = undefined; },
    add(layer: Omit<Layer, 'id'> & { id?: string }, into?: string, at?: number): string { const id = layer.id ?? newId(); if (findLayer(design.layers, id)) throw new Error(`There is already a layer “${id}”.`); edit((draft) => { const list = into ? (need(draft, into).layer.children ??= []) : draft.layers; list.splice(at ?? list.length, 0, { ...copy(layer), id } as Layer); }); return id; },
    change: (id: string, change: Partial<Omit<Layer, 'id' | 'children'>>, name?: string) => edit((draft) => { const { list, at, layer } = need(draft, id); const { w = layer.w, h = layer.h, ...rest } = change; list[at] = { ...resize(layer, w, h), ...copy(rest) }; }, name),
    remove: (ids: readonly string[]) => edit((draft) => { for (const id of ids) { const found = findLayer(draft.layers, id); if (found && !found.layer.locked) found.list.splice(found.at, 1); } }),
    /** Moves a layer into another, or to the canvas, without moving it on the screen. */
    moveInto: (id: string, into: string | undefined, at?: number) => edit((draft) => { const found = need(draft, id), layer = found.layer; if (into && (into === id || findLayer(layer.children ?? [], into))) throw new Error('A layer cannot go inside itself.'); found.list.splice(found.at, 1); const goal = into ? need(draft, into) : undefined, list = goal ? (goal.layer.children ??= []) : draft.layers; list.splice(at ?? list.length, 0, { ...layer, x: round(found.x - (goal?.x ?? 0)), y: round(found.y - (goal?.y ?? 0)) }); }),
    group(ids: readonly string[]): string { const id = newId(); edit((draft) => { const first = need(draft, ids[0]!), list = first.list, chosen = list.filter((layer) => ids.includes(layer.id)); if (chosen.length !== ids.length) throw new Error('Only layers in the same place can be put in one group.'); const box = bounds(chosen), at = list.indexOf(chosen.at(-1)!) - chosen.length + 1; for (const layer of chosen) list.splice(list.indexOf(layer), 1); list.splice(at, 0, { id, kind: 'group', ...box, children: chosen.map((layer) => ({ ...layer, x: round(layer.x - box.x), y: round(layer.y - box.y) })) }); }); return id; },
    ungroup: (id: string) => edit((draft) => { const { layer, list, at } = need(draft, id); if (layer.kind !== 'group') return; list.splice(at, 1, ...(layer.children ?? []).map((child) => ({ ...child, x: round(child.x + layer.x), y: round(child.y + layer.y) }))); }),
    /** Makes a component of a layer; the layer becomes its first copy. */
    makeComponent: (id: string, name: string) => edit((draft) => { if (draft.components[name]) throw new Error(`There is already a component “${name}”.`); const { layer, list, at } = need(draft, id); draft.components[name] = copy(layer); const mark = (one: Layer): Layer => ({ ...one, part: one.id, ...(one.children ? { children: one.children.map(mark) } : {}) }); list[at] = { ...mark(layer), of: name }; }),
    place(name: string, x: number, y: number, into?: string): string { const from = design.components[name]; if (!from) throw new Error(`There is no component “${name}”.`); const layer = { ...fresh(copy(from), name), of: name, x, y }; edit((draft) => { (into ? (need(draft, into).layer.children ??= []) : draft.layers).push(layer); }); return layer.id; },
    /** Changes a component. Its copies follow, except where someone changed a copy by hand. */
    changeComponent: (name: string, change: (layer: Layer) => void) => edit((draft) => {
      const before = draft.components[name];
      if (!before) throw new Error(`There is no component “${name}”.`);
      const after = copy(before); change(after); draft.components[name] = arrange(after);
      const old = new Map<string, Layer>(); walk([before], (layer) => { old.set(layer.id, layer); });
      const follow = (master: Layer, one: Layer | undefined, root: boolean): Layer => {
        const was = old.get(master.id);
        if (!one) return { ...fresh(copy(master), name) };
        const next: Layer = { ...one, kind: master.kind, ...(master.flow || was?.flow ? { flow: JSON.stringify(one.flow) === JSON.stringify(was?.flow) ? copy(master.flow) : one.flow } : {}) };
        for (const field of LOOK) if (!(root && (field === 'x' || field === 'y')) && was && JSON.stringify(one[field]) === JSON.stringify(was[field])) Object.assign(next, { [field]: master[field] });
        if (master.children) next.children = [...master.children.map((child) => follow(child, one.children?.find((own) => own.part === child.id), false)), ...(one.children ?? []).filter((own) => !own.part)];
        return next;
      };
      const visit = (list: Layer[]) => list.forEach((layer, index) => { if (layer.of === name) list[index] = follow(draft.components[name]!, layer, true); else if (layer.children) visit(layer.children); });
      visit(draft.layers);
    }),
  };
}

const xml = (value: unknown) => String(value).replace(/[&<>"']/g, (letter) => `&#${letter.charCodeAt(0)};`).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
/** A board or the whole canvas as one SVG, with shared values filled in. */
export function toSvg(design: Design, id?: string): string {
  const found = id ? findLayer(design.layers, id) : undefined, roots = found ? [{ ...found.layer, x: 0, y: 0 }] : design.layers, box = roots.length ? bounds(roots) : { x: 0, y: 0, w: 1, h: 1 }, value = (one: string | number | undefined) => tokenValue(design, one), clips: string[] = [];
  const number = (one: unknown, other = 0) => (Number.isFinite(Number(one ?? other)) ? Number(one ?? other) : other), note = (text: (id: string) => string) => { const id = `c${clips.length}`; clips.push(text(id)); return id; };
  const blended = (blend: NonNullable<Layer['blend']>, w: number, h: number) => note((id) => { const stops = blend.stops.map((stop) => `<stop offset="${Math.min(Math.max(number(stop.at), 0), 1)}" stop-color="${xml(value(stop.color))}"/>`).join(''), angle = number(blend.turn) * Math.PI / 180, long = (Math.abs(w * Math.sin(angle)) + Math.abs(h * Math.cos(angle))) / 2, dx = Math.sin(angle) * long, dy = -Math.cos(angle) * long; return blend.kind === 'circle' ? `<radialGradient id="${id}">${stops}</radialGradient>` : `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${round(w / 2 - dx)}" y1="${round(h / 2 - dy)}" x2="${round(w / 2 + dx)}" y2="${round(h / 2 + dy)}">${stops}</linearGradient>`; });
  const cornered = (w: number, h: number, [a, b, c, d]: readonly [number, number, number, number]) => { const most = Math.min(1, w / Math.max(a + b, c + d, 1e-9), h / Math.max(a + d, b + c, 1e-9)), [p, q, r, s] = [a, b, c, d].map((one) => round(Math.max(one, 0) * most)) as [number, number, number, number]; return `M${p} 0H${round(w - q)}A${q} ${q} 0 0 1 ${w} ${q}V${round(h - r)}A${r} ${r} 0 0 1 ${round(w - r)} ${h}H${s}A${s} ${s} 0 0 1 0 ${round(h - s)}V${p}A${p} ${p} 0 0 1 ${p} 0Z`; };
  /** Shadows and blur as one filter: shadows inside lie on the layer, the others under it. */
  const softened = (layer: Layer) => note((id) => { const parts: string[] = [], over: string[] = [], under: string[] = []; if (layer.blur) parts.push(`<feGaussianBlur in="SourceGraphic" stdDeviation="${number(layer.blur) / 2}" result="own"/>`); (layer.shadows ?? []).forEach((one, index) => { const grown = number(one.spread) ? `<feMorphology in="${one.inside ? 'back' : 'SourceAlpha'}${one.inside ? index : ''}" operator="${number(one.spread) > 0 ? 'dilate' : 'erode'}" radius="${Math.abs(number(one.spread))}" result="g${index}"/>` : '', from = grown ? `g${index}` : one.inside ? `back${index}` : 'SourceAlpha'; parts.push(`${one.inside ? `<feComponentTransfer in="SourceAlpha" result="back${index}"><feFuncA type="table" tableValues="1 0"/></feComponentTransfer>` : ''}${grown}<feGaussianBlur in="${from}" stdDeviation="${number(one.blur) / 2}"/><feOffset dx="${number(one.x)}" dy="${number(one.y)}" result="o${index}"/><feFlood flood-color="${xml(value(one.color) ?? 'rgba(0,0,0,0.25)')}"/><feComposite in2="o${index}" operator="in"${one.inside ? ` result="p${index}"/><feComposite in="p${index}" in2="SourceAlpha" operator="in"` : ''} result="s${index}"/>`); (one.inside ? over : under).push(`<feMergeNode in="s${index}"/>`); }); const reach = Math.max(0, number(layer.blur), ...(layer.shadows ?? []).map((one) => Math.max(Math.abs(number(one.x)), Math.abs(number(one.y))) + number(one.blur) + Math.max(number(one.spread), 0))) * 1.5 + 2; return `<filter id="${id}" filterUnits="userSpaceOnUse" x="${round(-reach)}" y="${round(-reach)}" width="${round(layer.w + reach * 2)}" height="${round(layer.h + reach * 2)}" color-interpolation-filters="sRGB">${parts.join('')}<feMerge>${under.reverse().join('')}<feMergeNode in="${layer.blur ? 'own' : 'SourceGraphic'}"/>${over.reverse().join('')}</feMerge></filter>`; });
  const draw = (layer: Layer): string => {
    if (layer.hidden) return '';
    const fill = layer.blend?.stops.length ? `url(#${blended(layer.blend, layer.w, layer.h)})` : xml(value(layer.fill) ?? 'none'), paint = `fill="${fill}"${layer.line ? ` stroke="${xml(value(layer.line))}" stroke-width="${Number(value(layer.lineWidth) ?? 1)}"` : ''}`, place = `translate(${layer.x} ${layer.y})${layer.turn ? ` rotate(${layer.turn} ${layer.w / 2} ${layer.h / 2})` : ''}`, radius = Number(value(layer.radius) ?? 0), size = `width="${layer.w}" height="${layer.h}"`;
    let body = '';
    if (layer.kind === 'box' || layer.kind === 'board') body = layer.corners ? `<path d="${cornered(layer.w, layer.h, layer.corners)}" ${paint}/>` : `<rect ${size} rx="${radius}" ${paint}/>`;
    else if (layer.kind === 'ellipse') body = `<ellipse cx="${layer.w / 2}" cy="${layer.h / 2}" rx="${layer.w / 2}" ry="${layer.h / 2}" ${paint}/>`;
    else if (layer.kind === 'path' && /^[MmLlHhVvCcSsQqTtAaZz\d\s.,+\-eE]*$/.test(layer.d ?? '')) body = `<path d="${layer.d ?? ''}" ${paint}/>`;
    else if (layer.kind === 'image' && /^(?:data:image\/(?:png|jpeg|webp|gif|avif);base64,|https:\/\/)/.test(layer.src ?? '')) { const crop = layer.crop && layer.crop.w > 0 && layer.crop.h > 0 ? layer.crop : undefined, shape = crop || radius || layer.corners ? note((id) => `<clipPath id="${id}">${layer.corners ? `<path d="${cornered(layer.w, layer.h, layer.corners)}"/>` : `<rect ${size} rx="${radius}"/>`}</clipPath>`) : '', picture = `<image href="${xml(layer.src)}" ${crop ? `x="${round(-crop.x * layer.w / crop.w)}" y="${round(-crop.y * layer.h / crop.h)}" width="${round(layer.w / crop.w)}" height="${round(layer.h / crop.h)}"` : size} preserveAspectRatio="${crop || layer.fit === 'stretch' ? 'none' : `xMidYMid ${layer.fit === 'contain' ? 'meet' : 'slice'}`}"/>`; body = shape ? `<g clip-path="url(#${shape})">${picture}</g>` : picture; }
    else if (layer.kind === 'text') { const px = Number(value(layer.size) ?? 16), align = layer.textAlign ?? 'left', at = align === 'left' ? 0 : align === 'center' ? layer.w / 2 : layer.w; body = `<text font-size="${px}" font-weight="${layer.weight ?? 400}" font-family="${xml(value(layer.font) ?? 'sans-serif')}" text-anchor="${align === 'left' ? 'start' : align === 'center' ? 'middle' : 'end'}" fill="${layer.blend?.stops.length ? fill : xml(value(layer.fill) ?? '#000')}">${(layer.text ?? '').split('\n').map((line, index) => `<tspan x="${at}" y="${round(px * 0.9 + index * px * (layer.leading ?? 1.3))}">${xml(line) || ' '}</tspan>`).join('')}</text>`; }
    const cut = layer.mask && layer.children?.length ? layer.children[0]! : undefined;
    let inside = (cut ? layer.children!.slice(1) : layer.children ?? []).map(draw).join('');
    if (cut && inside) { const shape = draw({ ...cut, hidden: false }); inside = `<g mask="url(#${note((id) => `<mask id="${id}" style="mask-type:alpha" maskUnits="userSpaceOnUse" x="${cut.x}" y="${cut.y}" width="${cut.w}" height="${cut.h}">${shape}</mask>`)})">${inside}</g>`; }
    if (inside && layer.kind === 'board') { inside = `<g clip-path="url(#${note((id) => `<clipPath id="${id}">${layer.corners ? `<path d="${cornered(layer.w, layer.h, layer.corners)}"/>` : `<rect ${size} rx="${radius}"/>`}</clipPath>`)})">${inside}</g>`; }
    const soft = layer.blur || layer.shadows?.length ? ` filter="url(#${softened(layer)})"` : '';
    return `<g transform="${place}"${soft}${layer.opacity !== undefined && layer.opacity < 1 ? ` opacity="${layer.opacity}"` : ''}>${body}${inside}</g>`;
  };
  const body = roots.map(draw).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.x} ${box.y} ${box.w} ${box.h}" width="${box.w}" height="${box.h}">${clips.length ? `<defs>${clips.join('')}</defs>` : ''}${body}</svg>`;
}
const cssName = (name: string) => name.replace(/[^a-z\d]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();
/** The CSS a developer writes for one layer: real flex rows, and shared values as variables. */
export function toCss(design: Design, id: string): string {
  const found = findLayer(design.layers, id);
  if (!found) throw new Error(`There is no layer “${id}”.`);
  const { layer, parent } = found, rules: string[] = [], share = (value: string | number, unit = '') => { const name = typeof value === 'string' ? /^\{([^{}]+)\}$/.exec(value)?.[1] : undefined; if (name) return `var(--${cssName(name)})`; const read = tokenValue(design, value); return typeof read === 'number' ? `${read}${unit}` : String(read).replace(/[;{}]/g, ''); }, flow = layer.flow, side = { start: 'flex-start', center: 'center', end: 'flex-end', between: 'space-between', around: 'space-around', stretch: 'stretch' };
  if (parent?.grid) { const at = layer.cell; if (at?.area) rules.push(`grid-area: ${cssName(at.area)}`); else if (at) rules.push(...(at.column || at.across ? [`grid-column: ${at.column ?? 'auto'} / span ${at.across ?? 1}`] : []), ...(at.row || at.down ? [`grid-row: ${at.row ?? 'auto'} / span ${at.down ?? 1}`] : [])); }
  else if (parent && !parent.flow) rules.push('position: absolute', `left: ${layer.x}px`, `top: ${layer.y}px`);
  if (parent?.flow && ((parent.flow.direction ?? 'row') === 'row' ? layer.growX : layer.growY)) rules.push('flex: 1'); else if (!layer.hugX) rules.push(`width: ${layer.w}px`);
  if (!layer.hugY && layer.kind !== 'text') rules.push(`height: ${layer.h}px`);
  if (flow || layer.grid) rules.push('box-sizing: border-box');
  if (flow) rules.push('display: flex', `flex-direction: ${flow.direction ?? 'row'}`, `gap: ${flow.gap ?? 0}px`, `padding: ${pads(flow).map((pad) => `${pad}px`).join(' ')}`, `justify-content: ${side[flow.justify ?? 'start']}`, `align-items: ${side[flow.align ?? 'start']}`, ...(flow.wrap ? ['flex-wrap: wrap'] : []));
  else if (layer.children?.length && !parent) rules.push('position: relative');
  if (layer.grid) { const track = (one: number | string) => (typeof one === 'number' ? `${one}px` : /^(?:[\d.]+fr|auto)$/.test(one) ? one : 'auto'), gap = layer.grid.gap; rules.push('display: grid', 'place-content: start', `grid-template-columns: ${layer.grid.columns.map(track).join(' ')}`, ...(layer.grid.rows?.length ? [`grid-template-rows: ${layer.grid.rows.map(track).join(' ')}`] : []), ...(layer.grid.areas?.length ? [`grid-template-areas: ${layer.grid.areas.map((line) => `"${line.trim().split(/\s+/).map((name) => (/^\.+$/.test(name) ? '.' : cssName(name))).join(' ')}"`).join(' ')}`] : []), `gap: ${Array.isArray(gap) ? gap.map((one: number) => `${one}px`).join(' ') : `${Number(gap ?? 0)}px`}`, `padding: ${pads(layer.grid as Flow).map((pad) => `${pad}px`).join(' ')}`); }
  const blend = layer.blend?.stops.length ? `${layer.blend.kind === 'circle' ? 'radial-gradient(closest-side' : `linear-gradient(${layer.blend.turn ?? 0}deg`}, ${layer.blend.stops.map((stop) => `${share(stop.color)} ${round(stop.at * 100)}%`).join(', ')})` : '';
  if (blend) rules.push(`background: ${blend}`, ...(layer.kind === 'text' ? ['background-clip: text', 'color: transparent'] : []));
  else if (layer.fill) rules.push(`${layer.kind === 'text' ? 'color' : 'background'}: ${share(layer.fill)}`);
  if (layer.line) rules.push(`border: ${share(layer.lineWidth ?? 1, 'px')} solid ${share(layer.line)}`);
  if (layer.kind === 'ellipse') rules.push('border-radius: 50%'); else if (layer.corners) rules.push(`border-radius: ${layer.corners.map((one) => `${one}px`).join(' ')}`); else if (layer.radius) rules.push(`border-radius: ${share(layer.radius, 'px')}`);
  if (layer.kind === 'text') rules.push(`font-size: ${share(layer.size ?? 16, 'px')}`, `font-weight: ${layer.weight ?? 400}`, `line-height: ${layer.leading ?? 1.3}`, ...(layer.textAlign ? [`text-align: ${layer.textAlign}`] : []));
  if (layer.opacity !== undefined && layer.opacity < 1) rules.push(`opacity: ${layer.opacity}`);
  if (layer.shadows?.length) { const plainText = layer.kind === 'text'; rules.push(`${plainText ? 'text-shadow' : 'box-shadow'}: ${layer.shadows.filter((one) => !(plainText && one.inside)).map((one) => `${one.inside ? 'inset ' : ''}${one.x ?? 0}px ${one.y ?? 0}px ${one.blur ?? 0}px${plainText ? '' : ` ${one.spread ?? 0}px`} ${share(one.color ?? 'rgba(0,0,0,0.25)')}`).join(', ')}`); }
  if (layer.blur) rules.push(`filter: blur(${layer.blur / 2}px)`);
  if (layer.glass) rules.push(`backdrop-filter: blur(${layer.glass / 2}px)`);
  if (layer.kind === 'image') rules.push(`object-fit: ${{ cover: 'cover', contain: 'contain', stretch: 'fill' }[layer.fit ?? 'cover']}`);
  if (layer.turn) rules.push(`transform: rotate(${layer.turn}deg)`);
  return `.${cssName(layer.name ?? layer.id) || 'layer'} {\n${rules.map((rule) => `  ${rule};`).join('\n')}\n}`;
}
/** Shared values as CSS variables, one block for each theme. */
export function tokensCss(design: Pick<Design, 'tokens' | 'themes'>): string {
  const block = (at: string, values: Record<string, string | number>, theme?: string) => `${at} {\n${Object.keys(values).map((name) => `  --${cssName(name)}: ${String(tokenValue({ ...design, ...(theme ? { theme } : {}) }, `{${name}}`)).replace(/[;{}]/g, '')};`).join('\n')}\n}`;
  // A theme repeats the names whose value depends on one it changes, since a filled-in value would keep the old one.
  return [block(':root', design.tokens), ...Object.entries(design.themes ?? {}).map(([theme, values]) => block(`[data-theme="${cssName(theme)}"]`, Object.fromEntries([...new Set([...Object.keys(values), ...Object.keys(design.tokens).filter((name) => tokenValue({ ...design, theme }, `{${name}}`) !== tokenValue(design, `{${name}}`))])].map((name) => [name, ''])), theme))].join('\n');
}

/**
 * Shared values from a design token file (the W3C format that Figma, Penpot and Tokens Studio write): groups, a type given
 * to a whole group, names that point at others, and sets as themes. What a design here has no use for is named.
 */
export function readTokens(file: string): { tokens: Record<string, string | number>; themes: Record<string, Record<string, string | number>>; unread: string[] } {
  let source: unknown; try { source = JSON.parse(file); } catch { throw new Error('This is not a token file: it is not valid JSON.'); }
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw new Error('This is not a token file.');
  const unread: string[] = [], plain = (value: unknown): string | number | undefined => {
    if (typeof value === 'number') return value; if (typeof value === 'string') { const size = /^(-?[\d.]+)(?:px)?$/.exec(value.trim()); return size && Number.isFinite(Number(size[1])) ? Number(size[1]) : value.trim(); }
    if (Array.isArray(value) && value.length && value.every((part) => typeof part === 'string' || typeof part === 'number')) return value.join(', ');
    if (!value || typeof value !== 'object') return undefined; const one = value as Record<string, unknown>;
    if (typeof one.value === 'number' && typeof one.unit === 'string') return one.unit === 'px' ? one.value : `${one.value}${one.unit}`;
    if (typeof one.hex === 'string') return one.hex + (typeof one.alpha === 'number' && one.alpha < 1 ? Math.round(one.alpha * 255).toString(16).padStart(2, '0') : '');
    if (Array.isArray(one.components) && one.components.length === 3 && /^srgb$/i.test(String(one.colorSpace ?? 'srgb'))) return `#${[...one.components, ...(typeof one.alpha === 'number' && one.alpha < 1 ? [one.alpha] : [])].map((part) => Math.round(Math.min(Math.max(Number(part), 0), 1) * 255).toString(16).padStart(2, '0')).join('')}`;
    return undefined;
  };
  const read = (root: Record<string, unknown>) => { const out: Record<string, string | number> = {}, see = (group: Record<string, unknown>, path: string, depth: number) => { if (depth > 20) throw new Error('The groups lie too deep.'); for (const [name, value] of Object.entries(group)) { if (name.startsWith('$') || !value || typeof value !== 'object') continue; const one = value as Record<string, unknown>, at = path ? `${path}.${name}` : name, given = '$value' in one ? one.$value : 'value' in one && 'type' in one ? one.value : undefined; if (given === undefined) { see(one, at, depth + 1); continue; } const found = Array.isArray(given) ? given.map(String).join(', ') : plain(given); if (found !== undefined) { out[at] = found; continue; } const parts = Object.entries(given as Record<string, unknown>).map(([part, inside]) => [part, plain(inside)] as const).filter(([, inside]) => inside !== undefined); if (parts.length) for (const [part, inside] of parts) out[`${at}.${part}`] = inside!; else unread.push(at); } }; see(root, '', 0); return out; };
  const top = source as Record<string, unknown>, order = (top.$metadata as { tokenSetOrder?: string[] } | undefined)?.tokenSetOrder?.filter((name) => top[name]);
  if (!order?.length) return { tokens: read(top), themes: {}, unread };
  // Several sets: the first is the ground, and a later one that writes the same names again is a theme over it.
  const tokens: Record<string, string | number> = {}, themes: Record<string, Record<string, string | number>> = {};
  for (const name of order) { const values = read(top[name] as Record<string, unknown>), again = Object.keys(values).some((one) => one in tokens); if (again) themes[name] = values; else Object.assign(tokens, values); }
  // A name only a theme has needs a ground too, or a layer that uses it breaks in the others.
  for (const values of Object.values(themes)) for (const [name, value] of Object.entries(values)) tokens[name] ??= value;
  return { tokens, themes, unread };
}
/** Shared values as a W3C token file, with the kind of each, and one set for each theme. */
export function writeTokens(design: Pick<Design, 'tokens' | 'themes'>): string {
  const kind = (name: string): string | undefined => { let value: string | number | undefined; try { value = tokenValue(design, `{${name}}`); } catch { return undefined; } return typeof value === 'number' ? (/weight/i.test(name) ? 'fontWeight' : /opacity|line-?height|leading|scale|ratio/i.test(name) ? 'number' : 'dimension') : /^(?:#[\da-f]{3,8}|(?:rgb|hsl|oklch|oklab|lab|lch|color)a?\()/i.test(value ?? '') ? 'color' : /font|family/i.test(name) ? 'fontFamily' : undefined; };
  const nest = (values: Record<string, string | number>) => { const root: Record<string, unknown> = Object.create(null) as Record<string, unknown>; for (const [name, value] of Object.entries(values)) { const path = name.split('.'), last = path.pop()!; let at = root; for (const part of path) at = (at[part] ??= Object.create(null)) as Record<string, unknown>; const type = kind(name); at[last] = { ...(at[last] as object | undefined), $value: type === 'dimension' && typeof value === 'number' ? { value, unit: 'px' } : value, ...(type ? { $type: type } : {}) }; } return root; }, themes = Object.entries(design.themes ?? {});
  return JSON.stringify(themes.length ? { base: nest(design.tokens), ...Object.fromEntries(themes.map(([name, values]) => [name, nest(values)])), $metadata: { tokenSetOrder: ['base', ...themes.map(([name]) => name)] } } : nest(design.tokens), null, 2);
}
