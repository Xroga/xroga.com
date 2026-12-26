/** Every bound of video inspection in one place. */
export const videoLimits = {
  videos: 25,
  bytes: 512 * 1024 * 1024,
  seconds: 3 * 60 * 60,
  /** Videos read at the same time. */
  concurrency: 4,
  /** Up to this length a video is played through once at high speed; longer ones are jumped through. */
  playThroughSeconds: 4 * 60,
  scanSamples: 140,
  /** Copies of one video read side by side during the first pass. */
  readersPerVideo: 4,
  /** Used when more than five videos are attached together. */
  batchScanSamples: 60,
  keyframes: 36,
  framesPerRequest: 6,
  requestsPerRound: 6,
  /** Filmed clips one request may bring; they are downloaded at the same time. */
  clipsPerRequest: 12,
  /** Files one block may ask to have made. */
  editsPerAnswer: 6,
  /** Times one answer may go back to the video before it must answer. */
  rounds: 6,
  windowSeconds: 20,
  windowFps: 30,
  windowSamples: 120,
  windowTiles: 16,
  speechBytes: 512 * 1024 * 1024,
  speechSeconds: 30 * 60,
  speechChunkSeconds: 60,
  frameWaitMs: 20_000,
};
