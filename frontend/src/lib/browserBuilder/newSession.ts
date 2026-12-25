import type { BuildFiles, BuildSession } from './loop';

/** Apart from the loop, so that a chat can hold a build without loading what makes one. */
export const newBuildSession = (id: string, request: string, base?: BuildFiles): BuildSession =>
  ({ id, request, status: 'planning', plan: [], files: {}, repairs: 0, seen: [], ...(base ? { base } : {}) });
