type Triple = [number, number, number];
/** Row-wise turn, then a move, in the model's own millimetres (z up). */
export type Place = number[];
export interface ShapePart { id: string; positions: Float32Array; normals: Float32Array; index: Uint32Array; colors?: Uint8Array; color: string; material: string; metal: number; rough: number; cover: number; glow: number; open: number; lo: Triple; hi: Triple; volume: number }
export interface ShapeMove { parts: string[]; turn: Triple; by: Triple; around: Triple; start: number; seconds: number; loop: boolean; back: boolean; even: boolean }
export interface ShapeModel { name: string; parts: ShapePart[]; moves: ShapeMove[]; size: Triple; /** Cubic centimetres. */ volume: number; triangles: number; notes: string[]; shift: Triple }
export interface Drawn { data: Uint8Array; w: number; h: number; /** Height of one line of words in points of the drawing. */ line: number }
export interface Shade { w: number; h: number; /** 0 to 255, bright is high. */ light: Uint8Array; /** 0 to 255, what is to be kept is high. */ dark: Uint8Array }
export interface ShapeHelp {
  letters?(text: string, look: { font: string; bold: boolean; italic: boolean }): Drawn | undefined;
  picture?(name: string): Shade | undefined;
  mesh?(file: string): { positions: ArrayLike<number>; index?: Uint32Array } | undefined;
  thin?(positions: ArrayLike<number>, index: Uint32Array, moved: number): Uint32Array | undefined;
}
export type ShapePlan = Record<string, unknown> & { name?: unknown; parts: Array<Record<string, unknown>> };
export function buildShape(plan: string | object, help?: ShapeHelp, detail?: number): ShapeModel;
export function readPlan(plan: string | object): ShapePlan;
export function placeAtTime(move: ShapeMove, time: number): Place;
export const MATERIALS: Record<string, number[]>;
