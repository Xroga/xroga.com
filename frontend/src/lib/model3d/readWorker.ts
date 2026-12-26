/** Reads, measures and lightens a model beside the page, so typing and scrolling never wait for it. */
import { work, type Ask } from './aside';
import type { Draco } from './unpack';

const scope = self as unknown as { importScripts(address: string): void; DracoDecoderModule?: (options: object) => Promise<Draco> };
self.onmessage = async (event: MessageEvent<Ask>) => {
  try {
    self.postMessage(await work(event.data, async () => {
      if (!scope.DracoDecoderModule) scope.importScripts(new URL('/draco/draco_decoder.js', self.location.origin).href);
      return scope.DracoDecoderModule!({});
    }));
  } catch (error) { self.postMessage({ problem: error instanceof Error ? error.message : 'it could not be read' }); }
};
