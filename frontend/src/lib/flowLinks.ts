export interface Box { left: number; top: number; width: number; height: number }

const n = (value: number) => Math.round(value * 10) / 10;

/** A smooth connection between two nodes: downward when the next one is below, otherwise from side to side. */
export function connectorPath(from: Box, to: Box): string {
  if (to.top >= from.top + from.height) {
    const x1 = from.left + from.width / 2, y1 = from.top + from.height, x2 = to.left + to.width / 2, y2 = to.top;
    const bend = Math.max(12, (y2 - y1) / 2);
    return `M${n(x1)} ${n(y1)}C${n(x1)} ${n(y1 + bend)} ${n(x2)} ${n(y2 - bend)} ${n(x2)} ${n(y2)}`;
  }
  const right = to.left + to.width / 2 >= from.left + from.width / 2;
  const x1 = right ? from.left + from.width : from.left, x2 = right ? to.left : to.left + to.width;
  const y1 = from.top + from.height / 2, y2 = to.top + to.height / 2;
  const bend = Math.max(24, Math.abs(x2 - x1) / 2) * (right ? 1 : -1);
  return `M${n(x1)} ${n(y1)}C${n(x1 + bend)} ${n(y1)} ${n(x2 - bend)} ${n(y2)} ${n(x2)} ${n(y2)}`;
}
