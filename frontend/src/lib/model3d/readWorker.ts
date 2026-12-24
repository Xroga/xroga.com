/** Reads and measures a model beside the page, so typing and scrolling never wait for it. */
import { readModel } from './modelFile';

self.onmessage = (event: MessageEvent<{ bytes: Uint8Array; file: string }>) => {
  try { self.postMessage({ info: readModel(event.data.bytes, event.data.file) }); } catch (error) { self.postMessage({ problem: error instanceof Error ? error.message : 'it could not be read' }); }
};
