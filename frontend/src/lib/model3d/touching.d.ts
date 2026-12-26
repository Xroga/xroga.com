type Triple = [number, number, number];
export interface TouchingGroup { parts: string[]; pieces: number; stands: boolean; gap: number | null; nearest: string | null; move: Triple | null }
export interface Touching {
  triangles: number; size: Triple; min: Triple; max: Triple; tolerance: number; skipped: string[];
  /** What hangs together, the largest first; empty when not every pair could be compared in the time given. */
  groups: TouchingGroup[];
  /** Different parts with a small gap between them, nearest first. */
  close: Array<{ a: string; b: string; gap: number }>;
  joints: Array<{ a: string; b: string; touches: boolean; missing?: string; gap?: number | null; move?: Triple | null }>;
  complete: boolean; closeComplete: boolean;
}
export function touching(parts: ReadonlyArray<{ name: string; positions: ArrayLike<number>; index?: ArrayLike<number> }>, options?: { tolerance?: number; joints?: ReadonlyArray<readonly [string, string]>; ms?: number; up?: 'y' | 'z' }): Touching;
