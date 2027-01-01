/* eslint-disable @typescript-eslint/no-explicit-any -- these describe plain script values of any shape */
export function ringOutline(section?: { w?: number; h?: number; x?: number; y?: number; square?: number }, points?: number): number[][];
export function placements(part?: { at?: number[]; turn?: number[]; mirror?: string; repeat?: { count?: number; step?: number[]; ring?: number; axis?: string } }): { at: number[]; turn: number[]; flip: number[] }[];
export const CRAFT_FINISHES: Record<string, any>;
export function creased(...args: any[]): any;
export function craft(...args: any[]): any;
export function blendSkin(THREE: any, part: { of: { at?: number[]; from?: number[]; to?: number[]; radius?: number; end?: number }[]; smooth?: number; detail?: number }): any;
