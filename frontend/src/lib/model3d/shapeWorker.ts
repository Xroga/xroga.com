/** Makes a 3D model from its plan beside the page, so the chat never waits for it. */
import { shapeFrom, type ShapeAsk } from './shapeWork';
import type { Draco } from './unpack';

const scope = self as unknown as { importScripts(address: string): void; DracoDecoderModule?: (options: object) => Promise<Draco>; postMessage(message: unknown, move?: Transferable[]): void };
self.onmessage = async (event: MessageEvent<ShapeAsk>) => {
  try {
    const model = await shapeFrom(event.data, async () => { if (!scope.DracoDecoderModule) scope.importScripts(new URL('/draco/draco_decoder.js', self.location.origin).href); return scope.DracoDecoderModule!({}); });
    scope.postMessage({ model }, [...new Set(model.parts.flatMap((part) => [part.positions.buffer, part.normals.buffer, part.index.buffer, ...(part.uv ? [part.uv.buffer] : []), ...(part.colors ? [part.colors.buffer] : [])]))] as Transferable[]);
  } catch (error) { scope.postMessage({ problem: error instanceof Error ? error.message : 'it could not be made' }); }
};
