'use client';

import { useEffect, type RefObject } from 'react';

/** Types each line into the empty composer, holds it, rubs it out, and starts the next. */
export function useTypingPlaceholder(ref: RefObject<HTMLTextAreaElement | null>, lines: readonly string[], active: boolean) {
  useEffect(() => {
    // Written straight to the element: re-rendering the composer on every letter once doubled what people typed.
    if (!active || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let line = 0, length = lines[0].length, step = -1, timer = 0, shown = lines[0];
    const tick = () => {
      let wait = step > 0 ? 60 : 30;
      if (document.visibilityState === 'visible' && ref.current) {
        length += step;
        ref.current.placeholder = shown = lines[line].slice(0, length) || ' ';
        if (length >= lines[line].length) { step = -1; wait = 2200; }
        else if (length <= 0) { step = 1; line = (line + 1) % lines.length; wait = 350; }
      }
      timer = window.setTimeout(tick, wait);
    };
    timer = window.setTimeout(tick, 2200);
    const element = ref.current;
    return () => { window.clearTimeout(timer); if (element && element.placeholder === shown) element.placeholder = lines[0]; };
  }, [ref, lines, active]);
}
