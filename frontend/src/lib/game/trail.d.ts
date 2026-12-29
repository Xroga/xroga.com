/* eslint-disable @typescript-eslint/no-explicit-any -- these describe plain script values of any shape */
export function tyreMarks(...args: any[]): any;
export function replay(options?: { every?: number; longest?: number; data?: unknown }): { readonly seconds: number; record(dt: number, values: number[]): void; at(seconds: number, angles?: number[]): number[] | null; save(): number[][]; clear(): void };
export function warmUp(...args: any[]): Promise<boolean>;
export function keepContext(...args: any[]): () => void;
