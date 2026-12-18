/**
 * Shows a test while it runs. The sealed test frame is never moved in the page (moving a frame reloads it), so it is
 * laid over the place the reader is looking at, scaled to fit, and kept off screen when there is no such place.
 */
const stages: HTMLElement[] = [];
const OFF = 'position:fixed;left:-12000px;top:0;border:0;pointer-events:none';

export function addStage(stage: HTMLElement): () => void {
  stages.push(stage);
  return () => { const at = stages.indexOf(stage); if (at >= 0) stages.splice(at, 1); };
}

/** A stage counts only where it can be seen whole, so the frame never covers the chat bar, a menu or other text. */
function seen(stage: HTMLElement): DOMRect | undefined {
  const box = stage.getBoundingClientRect();
  const view = stage.ownerDocument.defaultView!;
  if (!box.width || box.top < 0 || box.bottom > view.innerHeight) return;
  const clear = [box.top + 4, box.bottom - 4].every((y) => stage.contains(stage.ownerDocument.elementFromPoint(box.left + box.width / 2, y)));
  return clear ? box : undefined;
}

export function showTest(frame: HTMLIFrameElement, width: number, height: number, view: Window): () => void {
  const size = `;width:${width}px;height:${height}px`;
  frame.style.cssText = OFF + size;
  if (typeof view.requestAnimationFrame !== 'function') return () => {};
  let next = 0;
  const follow = () => {
    const box = stages.map(seen).filter(Boolean).pop();
    if (box) {
      const scale = Math.min(box.width / width, box.height / height);
      frame.style.cssText = `position:fixed;left:${box.left + (box.width - width * scale) / 2}px;top:${box.top}px;border:0;pointer-events:none;background:#fff;z-index:30;transform-origin:0 0;transform:scale(${scale})${size}`;
    } else frame.style.cssText = OFF + size;
    next = view.requestAnimationFrame(follow);
  };
  follow();
  return () => view.cancelAnimationFrame(next);
}
