/* eslint-disable @typescript-eslint/no-explicit-any -- these describe plain script values of any shape */
export const SKY_WEATHER: Record<string, { cover: number; thick: number; haze: number; fog: number; sun: number; fall: string | null }>;
export function physicalSky(THREE: any, options: any): {
  sun: any; fill: any; dome: any; state: { hour: number; weather: string; direction: number[]; night: number };
  set(change?: { hour?: number; weather?: string }): void; update(dt?: number, camera?: any): void; dispose(): void;
};
export function skySun(hour?: number, latitude?: number, tilt?: number): number[];
export function skyTransmittance(high: number, mu: number, haze?: number): number[];
export function skyRadiance(way: number[], sun: number[], haze?: number): number[];
