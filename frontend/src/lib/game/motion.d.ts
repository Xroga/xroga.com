/* eslint-disable @typescript-eslint/no-explicit-any */
export declare const MOTION_NAMES: string[];
export declare function motionBase(): string;
export interface MotionPack { fps: number; bones: string[]; quat: number; metre: number; rests: Record<string, Record<string, number[]>>; clips: Record<string, { rest: string; frames: number; at: number; loop: boolean; travel: number; seconds: number }>; data: Int16Array }
export declare function readMotionPack(list: Omit<MotionPack, 'data'>, numbers: ArrayBuffer | Int16Array): MotionPack;
export declare function loadMotions(options?: { base?: string; read?: typeof fetch }): Promise<MotionPack>;
export declare function boneKey(bone: string): string;
export declare function gaitWeights(speed: number, paces?: { walk: number; run: number; sprint: number }): { idle: number; walk: number; run: number; sprint: number };
export declare function turnToward(from: number, to: number, share: number): number;
export declare function reachWithLeg(THREE: any, thigh: any, calf: any, foot: any, target: any): void;
export declare function fitMotions(THREE: any, person: any, pack: MotionPack): any;
export interface MotionInput { forward?: number; side?: number; sprint?: boolean; walk?: boolean; crouch?: boolean; aim?: boolean; shoot?: boolean; jump?: boolean; punch?: boolean; kick?: boolean; roll?: boolean; wave?: boolean; sit?: boolean; dance?: boolean; climb?: number; play?: string }
export interface MotionOptions { camera?: any; ground?: (x: number, z: number) => number; blocked?: (x: number, z: number) => boolean; water?: (x: number, z: number) => number | null | undefined; heading?: number; keys?: boolean; element?: any; weapon?: 'pistol' | 'rifle' | 'fists'; female?: boolean; gravity?: number; jumpSpeed?: number; paces?: Partial<Record<'walk' | 'run' | 'sprint' | 'back' | 'side' | 'crouch', number>> }
export interface LifelikePlayer {
  root: any; person: any; fitted: any; readonly position: any;
  state: { heading: number; speed: number; grounded: boolean; crouching: boolean; aiming: boolean; swimming: boolean; climbing?: boolean; dead: boolean; seated: boolean; doing: string; yaw: number; pitch: number; distance: number; stepped: number };
  update(dt?: number, input?: MotionInput): LifelikePlayer['state'];
  play(name: string, options?: { speed?: number; from?: number; to?: number; fade?: number; arms?: boolean }): boolean;
  revive(): void;
  dispose(): void;
}
export declare function motionController(THREE: any, person: any, fitted: any, options?: MotionOptions): LifelikePlayer;
export declare function lifelikePlayer(THREE: any, loaders: any, options?: MotionOptions & { who?: string; scene?: any; at?: [number, number, number]; high?: number; motions?: MotionPack; base?: string; onProgress?: (share: number) => void }): Promise<LifelikePlayer>;
