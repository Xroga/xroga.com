import type { Place, ShapeModel } from './shape';
export function placeOf(model: Pick<ShapeModel, 'moves'>, id: string, time: number): Place;
export function lengthOf(model: Pick<ShapeModel, 'moves'>): number;
export function toGlbFile(model: ShapeModel): Uint8Array;
export function toStlFile(model: ShapeModel): Uint8Array;
export function toObjFile(model: ShapeModel): Uint8Array;
export function to3mfFile(model: ShapeModel): Uint8Array;
export function toUsdzFile(model: ShapeModel): Uint8Array;
export function unwrapped<T extends ShapeModel["parts"][number]>(part: T): T & { uv: Float32Array; patches: number };
