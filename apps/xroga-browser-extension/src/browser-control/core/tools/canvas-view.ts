// Zoom and pan of an infinite canvas as wheel events. Editors read Control+wheel as zoom around the pointer and a plain wheel as scrolling the view, so both are
// planned here as a short list of wheel steps; the dispatching is done by the pointer layer. Pure, so the plan is testable without a browser.
export interface ViewStep {
  point: { x: number; y: number };
  dx: number;
  dy: number;
  ctrl: boolean;
}

const CLICK = 100;
const MAX_PAN_STEP = 400;

/**
 * zoom: `amount` wheel clicks around `at` (positive zooms in, which a wheel reports as negative deltaY), sent one click per event with Control held.
 * pan: the view is dragged from `at` to `end`: the wheel moves the opposite way to the content, in steps of at most MAX_PAN_STEP pixels.
 */
export function planView(action: 'zoom' | 'pan', at: { x: number; y: number }, end: { x: number; y: number } | undefined, amount: number): ViewStep[] {
  if (action === 'zoom') {
    const n = Math.min(20, Math.abs(Math.round(amount)));
    const dy = amount >= 0 ? -CLICK : CLICK;
    return Array.from({ length: n }, () => ({ point: { ...at }, dx: 0, dy, ctrl: true }));
  }
  if (!end) return [];
  const totalX = at.x - end.x;
  const totalY = at.y - end.y;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(totalX), Math.abs(totalY)) / MAX_PAN_STEP));
  return Array.from({ length: steps }, () => ({ point: { ...at }, dx: totalX / steps, dy: totalY / steps, ctrl: false }));
}
