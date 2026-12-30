/* eslint-disable @typescript-eslint/no-explicit-any -- these describe plain script values of any shape */
export function volume(THREE: any, options?: Record<string, unknown>): { mesh: any; kind: string; density: number; update(dt?: number): void; dispose(): void };
export function densityGrid(side?: number, seed?: number): Uint8Array;
