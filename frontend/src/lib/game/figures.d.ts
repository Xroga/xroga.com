/* eslint-disable @typescript-eslint/no-explicit-any -- these describe plain script values of any shape */
export function figureCrowd(THREE: any, count: number, options?: { seed?: number }): { group: any; pose(i: number, place: { x: number; y?: number; z: number; turn?: number; speed?: number; size?: number; phase?: number }, seconds: number): void; done(): void };
