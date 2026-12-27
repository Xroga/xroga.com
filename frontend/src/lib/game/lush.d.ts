/* eslint-disable @typescript-eslint/no-explicit-any -- these describe plain script values of any shape */
export const VEG_KINDS: Record<string, any>;
export function lushLand(THREE: any, options?: any): {
  group: any; ground: any; obstacles: { x: number; z: number; r: number }[]; places: any[]; height: (x: number, z: number) => number;
  update(dt?: number, camera?: any): void; setWind(strength: number, x?: number, z?: number): void; dispose(): void;
};
export function vegSkeleton(kind?: string, seed?: number): { limbs: { points: number[][]; radii: number[]; flex: number[]; tier: number }[]; sprays: { at: number[]; way: number[]; size: number; flex: number }[]; high: number; crown: number[]; kind: string };
export function vegScatter(many: number, size: number, seed?: number, options?: { apart?: number; clear?: { x: number; z: number; r: number }[]; keep?: (x: number, z: number) => boolean; patch?: number; scale?: number }): { x: number; z: number; turn: number; size: number; tint: number; pick: number }[];
export function vegDetail(distance: number, near?: number, far?: number): number;
export function vegNoise(x: number, y: number, z?: number, seed?: number): number;
export function vegMips(data: Uint8Array, size: number): { data: Uint8Array; width: number; height: number }[];
