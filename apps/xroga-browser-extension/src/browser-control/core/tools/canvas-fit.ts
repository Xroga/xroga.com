export interface Point { x: number; y: number }
export interface Region { x0: number; y0: number; x1: number; y1: number }

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/**
 * Fits a drawing drag to the page the way a careful person does: both ends stay inside the page (with a margin),
 * and a square (or circle) is made exactly as wide as it is tall, shrinking toward the start point when the page edge is in the way.
 */
export function fitDrawDrag(start: Point, end: Point, area: Region, options: { square?: boolean; margin?: number } = {}): { start: Point; end: Point; notes: string[] } {
  const margin = options.margin ?? 6;
  const box = { x0: area.x0 + margin, y0: area.y0 + margin, x1: area.x1 - margin, y1: area.y1 - margin };
  const notes: string[] = [];
  const s = { x: clamp(start.x, box.x0, box.x1), y: clamp(start.y, box.y0, box.y1) };
  let e = { x: clamp(end.x, box.x0, box.x1), y: clamp(end.y, box.y0, box.y1) };
  if (s.x !== start.x || s.y !== start.y || e.x !== end.x || e.y !== end.y) notes.push('moved back inside the page');
  if (options.square) {
    const dx = e.x - s.x;
    const dy = e.y - s.y;
    const sx = dx < 0 ? -1 : 1;
    const sy = dy < 0 ? -1 : 1;
    // The side may not exceed what fits toward the edge in each direction.
    const room = Math.min(sx > 0 ? box.x1 - s.x : s.x - box.x0, sy > 0 ? box.y1 - s.y : s.y - box.y0);
    const side = Math.min(Math.max(Math.abs(dx), Math.abs(dy)), room);
    e = { x: s.x + sx * side, y: s.y + sy * side };
    notes.push(`made square (${Math.round(side)} px a side)`);
  }
  return { start: s, end: e, notes };
}
