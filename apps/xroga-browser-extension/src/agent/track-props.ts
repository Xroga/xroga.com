// A property of a media track read the safe way. The media library keeps the old synchronous properties (codec, codedWidth, numberOfChannels, sampleRate ...) for compatibility, but
// they throw "not available synchronously for this track" when the track's header has not been read yet, which happens under load or on a slow source. The asynchronous getter
// (getCodec(), getNumberOfChannels() ...) always waits for it. This asks the getter first and falls back to the plain property only if there is no getter. Pure.

export type TrackProp = 'codec' | 'languageCode' | 'codedWidth' | 'codedHeight' | 'rotation' | 'numberOfChannels' | 'sampleRate';

const GETTER: Record<TrackProp, string> = {
  codec: 'getCodec',
  languageCode: 'getLanguageCode',
  codedWidth: 'getCodedWidth',
  codedHeight: 'getCodedHeight',
  rotation: 'getRotation',
  numberOfChannels: 'getNumberOfChannels',
  sampleRate: 'getSampleRate',
};

/** The value of a track property, or undefined when the track cannot say. Never throws. */
export async function trackProp<T = unknown>(track: object, prop: TrackProp): Promise<T | undefined> {
  const bag = track as Record<string, unknown>;
  const getter = bag[GETTER[prop]];
  if (typeof getter === 'function') {
    try {
      return (await (getter as () => Promise<T>).call(track)) as T;
    } catch {
      /* try the plain property below */
    }
  }
  try {
    return bag[prop] as T | undefined;
  } catch {
    return undefined;
  }
}
