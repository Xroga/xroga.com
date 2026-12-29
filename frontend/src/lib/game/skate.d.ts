/* eslint-disable @typescript-eslint/no-explicit-any -- these describe plain script values of any shape */
export function skateRun(THREE: any, options: { renderer: any; scene: any; camera: any; seed?: number; hour?: number; quality?: 0 | 1; hud?: boolean; sound?: boolean; parent?: any; GLTFLoader?: any; carBase?: string; who?: string }): any;
export function skateCourse(seed?: number): any;
export function skateNew(): any;
export function skateStep(state: any, input?: any, dt?: number, course?: any): any[];
export function skateCombo(state: any): { points: number; times: number };
export function skatePose(state: any, clock?: number): any;
export function skateIk(root: number[], target: number[], upper: number, lower: number, pole: number[]): number[][];
export function skateCentre(s: number): number;
export function skateHalf(s: number): number;
export function skateGrade(s: number): number;
