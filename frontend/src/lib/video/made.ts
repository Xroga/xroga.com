/** Files made in this browser tab. They live in its memory only; a message keeps their description, never their content. */
import type { MadeFile } from './render';
import type { CameraRequest } from './requests';

export interface MadeCard { id: string; name: string; type: string; size: number; seconds?: number; width?: number; height?: number; thumbnail?: string; notes?: string[]; videoId?: string; pictureId?: string; designId?: string; /** Not a file: a camera watched live, started by the person. */ camera?: Omit<CameraRequest, 'tool' | 'name'> }

/** All made files together; the oldest are let go first. */
const ROOM = 1.5 * 1024 ** 3;
const files = new Map<string, File>();

export function keepMade(made: MadeFile, videoId?: string, pictureId?: string, designId?: string): MadeCard {
  const id = crypto.randomUUID(), { file, seconds, width, height, thumbnail, notes } = made;
  files.set(id, file);
  let total = [...files.values()].reduce((sum, one) => sum + one.size, 0);
  for (const [key, one] of files) { if (total <= ROOM || key === id) break; files.delete(key); total -= one.size; }
  return { id, name: file.name, type: file.type, size: file.size, ...(seconds ? { seconds } : {}), ...(width ? { width, height } : {}), ...(thumbnail ? { thumbnail } : {}), ...(notes.length ? { notes } : {}), ...(videoId ? { videoId } : {}), ...(pictureId ? { pictureId } : {}), ...(designId ? { designId } : {}) };
}
export const cardOfCamera = ({ tool: _tool, name, ...camera }: CameraRequest): MadeCard => ({ id: crypto.randomUUID(), name, type: 'xroga/camera', size: 0, camera });
export const madeFile = (id: string): File | undefined => files.get(id);
