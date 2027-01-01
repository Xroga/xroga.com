export type Puppet = {
  height: number; action: string;
  update(dt?: number, state?: { action?: string; speed?: number }): void;
  draw(ctx: CanvasRenderingContext2D, x: number, y: number, how?: { facing?: number; scale?: number; shadow?: boolean }): void;
  say(words?: string, seconds?: number): void; look(up: number): void; express(mood: string): void;
  reach(x: number | null, y?: number): void; wear(pictures: Record<string, CanvasImageSource>): void;
  where(part?: 'hand' | 'head' | 'hip'): { x: number; y: number };
  pose(): { hip: number[]; chest: number[]; head: number[]; lean: number; legs: number[][][]; arms: number[][][]; fall: number };
};
export function puppet(options?: Record<string, unknown>): Puppet;
export function twoBoneJoint(from: number[], to: number[], first: number, second: number, bend: number): { joint: number[]; end: number[] };
