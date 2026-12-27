/* eslint-disable @typescript-eslint/no-explicit-any -- these describe plain script values of any shape */
export function colonyWar(THREE: any, options?: {
  element?: any; renderer?: any; scene?: any; camera?: any; seed?: number; faction?: 'red' | 'black' | 'gold';
  difficulty?: 'easy' | 'normal' | 'hard' | number; quality?: 0 | 1; sound?: boolean; autostart?: boolean;
}): any;
export const COLONY_UNITS: Record<string, any>;
export const COLONY_BUILDINGS: Record<string, any>;
export function colonyRandom(seed?: number): () => number;
export function colonyCellOf(x: number, z: number): number;
export function colonyGrid(obstacles?: any[], buildings?: any[]): Uint8Array;
export function colonyFlow(blocked: Uint8Array, x: number, z: number, radius?: number): Float32Array;
export function colonyClear(blocked: Uint8Array, ax: number, az: number, bx: number, bz: number, wide?: number): boolean;
export function colonyNext(blocked: Uint8Array, cost: Float32Array, x: number, z: number): number[] | null;
export function colonySlots(count: number, x: number, z: number, gap?: number): number[][];
export function colonyMap(seed?: number): any;
export function colonyGame(options?: { seed?: number; difficulty?: string | number; duel?: boolean }): any;
export function colonyStep(state: any, dt: number): any;
export function colonyOrder(state: any, ids: number[], order?: { x?: number; z?: number; target?: number | null; force?: boolean }): number;
export function colonyBuild(state: any, team: number, type: string, x: number, z: number, workerIds?: number[]): any;
export function colonyTrain(state: any, buildingId: number, type: string): boolean;
export function colonyCanPlace(state: any, type: string, x: number, z: number, team?: number): boolean;
export function colonyPopulation(state: any, team: number): { used: number; cap: number };
export function colonyUnit(state: any, type: string, team: number, x: number, z: number): any;
