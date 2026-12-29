/* eslint-disable @typescript-eslint/no-explicit-any -- these describe plain script values of any shape */
export function nightDrive(THREE: any, options: { renderer: any; scene: any; camera: any; parent?: any; seed?: number; length?: number; laps?: number; rivals?: number; view?: 'chase' | 'hood' | 'cinema'; quality?: 'auto' | 0 | 1 | 2 | 3; hud?: boolean; sound?: boolean | string; GLTFLoader?: any; carBase?: string; hero?: string; EffectComposer?: any; RenderPass?: any; UnrealBloomPass?: any; ShaderPass?: any }): any;
export function nightCourse(seed?: number, length?: number): { samples: any[]; length: number; count: number; seed: number };
export function nightSpot(course: any, s: number, u?: number, out?: any): any;
export function nightCar(more?: any): any;
export function nightStep(car: any, input: any, course: any, dt?: number): any;
export function nightRival(car: any, course: any, others?: any[], skill?: number): { steer: number; throttle: number; brake: boolean; handbrake: boolean };
export function nightProgress(car: any, course: any): number;
export function nightLand(course: any): { near(x: number, z: number): { index: number; distance: number }; height(x: number, z: number): number };
export function nightCut(course: any, i: number): { side: number; high: number };
