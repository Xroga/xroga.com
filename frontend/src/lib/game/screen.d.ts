/* eslint-disable @typescript-eslint/no-explicit-any -- game objects */
export function gameScreen(options?: Record<string, unknown>): any;
export function mapSpot(player: { x: number; z: number }, heading: number, point: { x: number; z: number }, reach: number, size: number): { x: number; y: number; beyond: boolean };
export function stackItems(slots: any[], item: Record<string, unknown>, size: number): number;
