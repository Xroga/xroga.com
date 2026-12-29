/* eslint-disable @typescript-eslint/no-explicit-any -- these describe plain script values of any shape */
export function terraRandom(seed?: number): () => number;
export function terraNoise(x: number, y: number, seed?: number): number;
export function terraGrid(n?: number, span?: number): any;
export function terraHeightAt(grid: any, x: number, z: number): number;
export function terraSlopeAt(grid: any, x: number, z: number): number;
export function terraShape(grid: any, options?: any): any;
export function terraDroplets(grid: any, options?: any): any;
export function terraThermal(grid: any, options?: any): any;
export function terraDrainage(grid: any, options?: any): any;
export function terraStreamPower(grid: any, options?: any): any;
export function terraRivers(grid: any, options?: any): any;
export function terraCarveRivers(grid: any, water: any, options?: any): Float32Array;
export function terraLand(options?: any): any;
export function terraChaikin(points: number[][], times?: number): number[][];
export function terraLayers(x: number, y: number, seed: number, octaves?: number, ridged?: boolean): number;
