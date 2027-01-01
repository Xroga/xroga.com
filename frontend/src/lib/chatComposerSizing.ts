/** Maximum auto-grown composer height for the current usable viewport. */
export function composerMaxHeightForViewport(width: number, height: number): number {
  if (width < 640) return Math.round(Math.max(112, Math.min(180, height * 0.24)));
  if (width < 1024) return Math.round(Math.max(128, Math.min(200, height * 0.26)));
  return Math.round(Math.max(140, Math.min(220, height * 0.28)));
}
