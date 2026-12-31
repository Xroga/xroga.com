/* eslint-disable @typescript-eslint/no-explicit-any -- three.js objects */
export function planWorld(options?: Record<string, unknown>): any;
export function fieldNoise(seed?: number): any;
export function drainLand(heights: Float32Array, size: number): { filled: Float32Array; to: Int32Array; order: number[] };
export const BIOMES: [string, string][];
export function realLand(THREE: any, options: Record<string, unknown>): Promise<any>;
export function tileOf(lat: number, lon: number, zoom: number): { x: number; y: number };
