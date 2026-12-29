/* eslint-disable @typescript-eslint/no-explicit-any -- these describe plain script values of any shape */
export function duel(THREE: any, options: any): any;
export const FIGHT_ROSTER: Record<string, any>;
export const FIGHT_MOVES: Record<string, any>;
export function fightMatch(names?: string[], options?: { rounds?: number; seconds?: number }): any;
export function fightStep(match: any, inputs?: any[], dt?: number): any;
export function fightThink(match: any, i: number, mind: any, difficulty?: string | number, luck?: () => number, dt?: number): any;
export function fightPose(fighter: any, time?: number): any;
export function fightFlip(pose: any): any;
export function fightMix(a: any, b: any, t: number): any;
export function fightSolve(root: number[], target: number[], pole: number[], a: number, b: number): { mid: number[]; end: number[]; side: number[] };
