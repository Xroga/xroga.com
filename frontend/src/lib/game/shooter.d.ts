/* eslint-disable @typescript-eslint/no-explicit-any -- these describe plain script values of any shape */
export function firstPerson(THREE: any, options: any): any;
export function shooterSlide(obstacles: any[], x: number, z: number, r?: number, limit?: number, lift?: number): number[];
export function shooterSight(obstacles: any[], ax: number, az: number, bx: number, bz: number): boolean;
export function shooterRayBall(from: number[], way: number[], centre: number[], radius: number): number;
export function shooterRayTrunk(from: number[], way: number[], obstacle: any, ground?: (x: number, z: number) => number): number;
export function shooterWave(n: number): any;
export function shooterArm(options?: any): any;
export function shooterReload(arm: any): boolean;
export function shooterPull(arm: any, dt: number, held: boolean): boolean;
export function shooterThink(me: any, senses: any, dt: number): string;
export function shooterSteer(me: any, goal: number[], others: any[], obstacles: any[], speed: number, dt: number, limit?: number): number;
