/* eslint-disable @typescript-eslint/no-explicit-any -- these describe plain script values of any shape */
export function beast(THREE: any, options?: Record<string, any>): any;
export function dragonFlight(THREE: any, options: Record<string, any>): any;
export const BEAST_ACTIONS: Record<string, number>;
export const BEAST_KINDS: Record<string, any>;
export function beastKind(kind?: string): string;
export function defineBeast(name: string, options?: Record<string, any>): string;
export function beastPlan(kind?: string, seed?: number): any;
export function beastMeshes(kind: string, seed: number, tones: Record<string, number[]>, quality?: number): any;
export function beastReach(hip: number[], target: number[], upper: number, lower: number, pole: number[]): { knee: number[]; end: number[] };
export function beastStride(phase: number, duty: number): { z: number; lift: number; planted: boolean };
export function beastSculpt(shapes: any[], cell: number, reach?: number): any;
export function beastSkinMap(kind: string, seed?: number, size?: number): Uint8Array;
export function beastMass(c: number[], radii: number[], bone: number, options?: Record<string, any>): any;
export function dragonFlightLand(seed?: number): { height(x: number, z: number): number; water: number; floor(x: number, z: number): number };
export function dragonFlightStep(state: any, input: any, dt: number, floor?: (x: number, z: number) => number, edge?: number): any;
export function dragonFlightThrough(a: any, b: any, gate: any): boolean;
export function dragonFlightCourse(seed: number, count: number, floor: (x: number, z: number) => number): any[];
