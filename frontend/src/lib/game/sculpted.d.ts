/* eslint-disable @typescript-eslint/no-explicit-any -- three.js objects */
export function sculptedPerson(THREE: any, options?: Record<string, unknown>): Promise<any>;
export function sculptMix(options?: Record<string, unknown>): [string, number][];
export function sculptBoneName(name: string): string;
export function parseSculptObj(text: string): { v: number[]; uv: number[]; faces: { group: string; corners: number[][] }[] };
export function parseSculptTarget(text: string): number[][];
export const SCULPT_FACES: Record<string, Record<string, number>>;
