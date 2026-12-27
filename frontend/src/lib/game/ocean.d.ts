/* eslint-disable @typescript-eslint/no-explicit-any -- these describe plain script values of any shape */
export function oceanWorld(THREE: any, options: any): any;
export function oceanWaves(seed?: number, swell?: number): any[];
export function oceanSurface(waves: any[], x: number, z: number, t: number, damp?: number): { y: number; sx: number; sz: number };
export function oceanIslands(seed?: number, count?: number): any[];
export function oceanHeight(islands: any[], x: number, z: number): number;
export function oceanBoatStep(boat: any, input?: any, dt?: number, ground?: (x: number, z: number) => number): any;
export function oceanFlyStep(bird: any, input?: any, dt?: number, floor?: (x: number, z: number) => number): any;
export function oceanCourse(islands: any[], arches: any[], count?: number): any[];
export function oceanCollect(rings: any[], at: { x: number; y: number; z: number }, reach?: number): number;
export function oceanLines(t: number): { z: number; sheer: number; top: number; keel: number; chine: number; step: number };
export function oceanElbow(root: number[], goal: number[], a: number, b: number, pole: number[]): number[];
