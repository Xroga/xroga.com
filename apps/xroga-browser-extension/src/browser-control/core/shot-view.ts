// A place named from a screenshot is only good while the page still looks the way that screenshot did. If the window was scrolled or resized since, "40% across, 30% down" now
// lands on different content, and the click goes to the wrong thing without any error. So every full-page screenshot records the scroll and size it was taken at, and a placed
// action compares: a changed view is refused with the reason, and the model takes a new picture. The idea (observation-bound actions, stale-observation protection) comes from
// browserControl (Officially-aditya/browserControl, MIT); written fresh against Xroga's screenshot and canvas tools.
export interface ShotView {
  sx: number;
  sy: number;
  w: number;
  h: number;
}

const SEEN = new WeakMap<object, ShotView>();

export function noteShotView(tab: object, view: ShotView): void {
  SEEN.set(tab, view);
}

export function shotOf(tab: object): ShotView | undefined {
  return SEEN.get(tab);
}

/** Why the last screenshot no longer describes the page (empty when it still does, or when none was taken). A few pixels of drift are tolerated. */
export function staleReason(then: ShotView | undefined, now: ShotView): string {
  if (!then) return '';
  const moved = Math.abs(now.sx - then.sx) > 3 || Math.abs(now.sy - then.sy) > 3;
  const resized = Math.abs(now.w - then.w) > 3 || Math.abs(now.h - then.h) > 3;
  if (!moved && !resized) return '';
  const parts: string[] = [];
  if (moved) parts.push(`the page scrolled from (${Math.round(then.sx)}, ${Math.round(then.sy)}) to (${Math.round(now.sx)}, ${Math.round(now.sy)})`);
  if (resized) parts.push(`the window changed from ${Math.round(then.w)}×${Math.round(then.h)} to ${Math.round(now.w)}×${Math.round(now.h)}`);
  return `${parts.join(' and ')} since your last screenshot, so a place read off it would land on other content`;
}
