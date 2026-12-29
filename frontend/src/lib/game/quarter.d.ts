/* eslint-disable @typescript-eslint/no-explicit-any -- these describe plain script values of any shape */
export function cityQuarter(THREE: any, options: any): any;
export function quarterPlan(options?: any): any;
export function quarterPush(plan: any, posts: { x: number; z: number; r: number }[], position: { x: number; z: number }, radius?: number): boolean;
export function quarterFloor(plan: any, x: number, z: number): number;
export function quarterThin(part: { p: number[]; n: number[]; c: number[] }, cell: number): { p: number[]; n: number[]; c: number[] };
export function quarterGovernor(): { rest(): void; frame(gap: number, level: number): number };
