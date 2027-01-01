/* eslint-disable @typescript-eslint/no-explicit-any -- three.js objects */
export function riggedCreature(THREE: any, loaders: any, kind?: string, options?: Record<string, unknown>): Promise<any>;
export function smoothSkinned(THREE: any, geometry: any): any;
export const RIGGED_KINDS: Record<string, [string, string, number]>;
export const RIGGED_MOVES: Record<string, string>;
export function borrowMoves(THREE: any, source: any, target: any): { bones: number; update(dt: number): void };
export function boneRole(name: string): string;
export function weaponModel(THREE: any, loaders: any, name?: string, options?: Record<string, unknown>): Promise<any>;
export function holdWeapon(THREE: any, figure: any, weapon: any, options?: Record<string, unknown>): any;
export const WEAPONS: Record<string, number>;
export function vrmAvatar(THREE: any, loaders: any, url: string, options?: Record<string, unknown>): Promise<any>;
export function solidKit(THREE: any, options?: Record<string, unknown>): Promise<any>;
export function creatureSkin(THREE: any, model: any, type: string, options?: { size?: number; fur?: number }): any;
export const CREATURE_SKINS: Record<string, Record<string, unknown>>;
