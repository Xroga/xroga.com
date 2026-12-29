/* eslint-disable @typescript-eslint/no-explicit-any -- these describe plain script values of any shape */
export interface OpenCityGame {
  update(seconds?: number): void;
  render(): void;
  start(): OpenCityGame;
  stop(): void;
  warp(x: number, z: number, turn?: number): void;
  play(kind?: 'collect' | 'deliver' | 'chase'): void;
  dispose(): void;
  money: number;
  readonly mission: any;
  readonly state: { mode: 'foot' | 'entering' | 'car' | 'leaving'; x: number; y: number; z: number; speed: number; heading: number; yaw: number; money: number; mission: string | null };
  readonly ready: Promise<string[]>;
  readonly missing: string[];
  player: any;
  cars: any[];
  walkers: any[];
  city: any;
}
export function openCity(THREE: any, options: { renderer: any; scene: any; camera: any; GLTFLoader?: any; FBXLoader?: any; TGALoader?: any; clone?: (object: any) => any; seed?: number; hour?: number; rain?: boolean; missions?: (string | { type: string; title?: string; reward?: number; time?: number; count?: number })[]; blocks?: number; quality?: 0 | 1; cars?: string[]; hero?: string; who?: string[]; money?: number; sound?: boolean; onEvent?: (name: string, data: any) => void }): OpenCityGame;
export function urbanGrid(blocks?: number): any;
export function urbanLampSpots(blocks?: number): number[][];
export function urbanStreetSolids(blocks?: number): any[];
export function urbanPush(x: number, z: number, r: number, boxes: any[], half?: number): { x: number; z: number; hit: boolean; nx: number; nz: number };
export function urbanReach(from: any, to: any, boxes: any[], keep?: number): number;
export function urbanWalk(body: any, input: any, yaw: number, seconds: number, boxes?: any[], half?: number): any;
export function urbanFloor(x: number, z: number, half: number): number;
export function urbanDrive(car: any, input: any, seconds: number, top?: number): any;
export function urbanSignal(seconds: number, i?: number, j?: number): { axis: 'x' | 'z'; colour: 'green' | 'yellow' };
export function urbanRoute(grid: any, random: () => number, start?: any): any;
export function urbanTraffic(grid: any, car: any, dt: number, seconds: number, ahead?: any[], random?: () => number, flee?: any): any;
export function urbanStroller(grid: any, random: () => number, bx?: number, bz?: number): any;
export function urbanStroll(walker: any, seconds: number, threats?: any[], boxes?: any[], half?: number): any;
export function urbanSpot(grid: any, random: () => number, from: any, near?: number, far?: number, road?: boolean): { x: number; z: number };
export function urbanMission(ask: any, grid: any, random: () => number, from: any, round?: number): any;
export function urbanMissionStep(mission: any, seconds: number, now: any): 'part' | 'done' | 'failed' | null;
