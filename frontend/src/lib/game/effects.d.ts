/* eslint-disable @typescript-eslint/no-explicit-any -- these describe plain script values of any shape */
export function effects(THREE: any, scene: any, options?: any): any;
export function cinematicFrame(THREE: any, options: any): any;
export const FX_KINDS: Record<string, any>;
export function fxBolt(from: number[], to: number[], options?: { depth?: number; spread?: number; seed?: number }): number[][];
export function fxFlight(start: number[], speed: number[], age: number, options?: { drag?: number; gravity?: number }): number[];
export function fxNoiseVolume(n?: number, seed?: number): Uint8Array;
export function fxRandom(seed?: number): () => number;
export function fxBlurShift(before: number[], after: number[], amount?: number, cap?: number): number[];
