/* eslint-disable @typescript-eslint/no-explicit-any -- these describe plain script values of any shape */
export function soundscape(options?: any): any;
export function engineNote(kind: string, rpm?: number, throttle?: number): { note: number; open: number; loud: number };
export const ENGINE_KINDS: Record<string, any>;
