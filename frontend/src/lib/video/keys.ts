/**
 * Changes over time: the picture is drawn closer at chosen moments, and the speed of a stretch slides from one pace to
 * another. Xroga's own code.
 */
export interface ZoomKey { at: number; zoom: number; /** The middle of what is shown, as fractions of the picture. */ x: number; y: number; /** Seconds the move takes. */ ease: number }

/** What is shown at a moment of the finished video: how close, and around which point. */
export function zoomAt(keys: readonly ZoomKey[], time: number): { zoom: number; x: number; y: number } {
  let now = { zoom: 1, x: 0.5, y: 0.5 };
  for (const key of keys) {
    if (time < key.at) break;
    const part = key.ease > 0 ? Math.min(1, (time - key.at) / key.ease) : 1, soft = part * part * (3 - 2 * part);
    now = { zoom: now.zoom * (key.zoom / now.zoom) ** soft, x: now.x + (key.x - now.x) * soft, y: now.y + (key.y - now.y) * soft };
  }
  return now;
}

/** The part of `region` that is left when it is drawn closer; it never leaves the region. */
export function closer(region: readonly [number, number, number, number], { zoom, x, y }: { zoom: number; x: number; y: number }): [number, number, number, number] {
  const [left, top, wide, tall] = region, w = wide / Math.max(1, zoom), h = tall / Math.max(1, zoom);
  return [Math.max(left, Math.min(left + wide - w, left + x * wide - w / 2)), Math.max(top, Math.min(top + tall - h, top + y * tall - h / 2)), w, h];
}

export function readZooms(value: unknown, time: (value: unknown) => number | undefined): ZoomKey[] | string | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > 60) return 'zooms is up to 60 entries such as {"at":3,"zoom":1.8,"x":0.3,"y":0.4}';
  const keys: ZoomKey[] = [];
  for (const one of value as Array<Record<string, unknown>>) {
    const at = time(one?.at ?? 0), number = (v: unknown, low: number, high: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(low, Math.min(high, v)) : or);
    if (at === undefined) return 'every zoom needs at, a time in the finished video';
    keys.push({ at, zoom: number(one.zoom, 1, 8, 1), x: number(one.x, 0, 1, 0.5), y: number(one.y, 0, 1, 0.5), ease: number(one.ease, 0, 30, 0.6) });
  }
  return keys.sort((a, b) => a.at - b.at);
}

/** A stretch whose speed slides from `from` to `to`, cut into short pieces that each have one speed. */
export function ramped(start: number, end: number, from: number, to: number): Array<{ start: number; end: number; speed: number }> {
  const count = Math.max(2, Math.min(16, Math.floor((end - start) / 0.2)));
  return Array.from({ length: count }, (_unused, i) => ({ start: start + (end - start) * i / count, end: i === count - 1 ? end : start + (end - start) * (i + 1) / count, speed: from * (to / from) ** (i / (count - 1)) }));
}
