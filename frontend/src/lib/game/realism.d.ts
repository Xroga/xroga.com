/* eslint-disable @typescript-eslint/no-explicit-any -- these describe plain script values of any shape */
export function realLook(THREE: any, options: any): {
  settings: any; readonly sharpness: number;
  set(change?: any): void; setSize(width: number, height: number): void; render(dt?: number): void; dispose(): void;
};
export function postSharpness(scale: number, ms: number, target?: number, floor?: number): number;
export function photoRender(...args: any[]): Promise<any>;
export function denoise(data: Uint8ClampedArray, width: number, height: number, options?: { strength?: number; rounds?: number }): Uint8ClampedArray;
