/* eslint-disable @typescript-eslint/no-explicit-any -- these describe plain script values of any shape */
export function rideClock(seconds: number): string;
export function rideGear(speed: number): number;
export function rideSplits(length: number, gates?: number, target?: number): { gates: number; next: number; pass(distance: number, time: number): { split: number; against: number; done: boolean } | null; reset(): void };
export function bikeRide(THREE: any, options: { world: any; scene: any; camera: any; colour?: string; number?: string; gates?: number; target?: number; length?: number; hud?: boolean; parent?: any }): any;
