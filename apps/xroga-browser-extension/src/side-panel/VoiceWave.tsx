import { useEffect, useRef } from 'react';

const BAR = 2;
const GAP = 2;

/** Scrolling bars drawn from the real microphone levels, newest on the right; silence stays a row of dots. */
export function VoiceWave({ levels, className }: { levels: number[]; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext('2d');
    if (!element || !context) return;
    let frame = 0;
    const draw = () => {
      const ratio = window.devicePixelRatio || 1;
      const width = element.clientWidth;
      const height = element.clientHeight;
      if (element.width !== Math.round(width * ratio) || element.height !== Math.round(height * ratio)) {
        element.width = Math.round(width * ratio);
        element.height = Math.round(height * ratio);
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      context.fillStyle = getComputedStyle(element).color;
      const slots = Math.floor(width / (BAR + GAP));
      for (let slot = 0; slot < slots; slot++) {
        const index = levels.length - slots + slot;
        const level = index >= 0 ? levels[index] : 0;
        const barHeight = Math.max(BAR, level * height * 0.9);
        context.globalAlpha = level > 0.04 ? 0.95 : 0.4;
        context.fillRect(slot * (BAR + GAP), (height - barHeight) / 2, BAR, barHeight);
      }
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [levels]);
  // The canvas is laid over its box: a canvas in the flow has the width of its own drawing, which is set from the box, and could push the box
  // past the panel on a scaled screen.
  return (
    <div className={`relative ${className ?? ''}`}>
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-hidden="true" data-testid="voice-wave" />
    </div>
  );
}
