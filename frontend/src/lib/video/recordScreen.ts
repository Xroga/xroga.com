/** Records the person's screen, window or tab on their own device, with the microphone if they allow it. Nothing is sent anywhere. */
export interface Recording { stop(): Promise<File | undefined>; /** Runs when the recording ends, also when sharing is stopped from the browser's own bar. */ ended: Promise<File | undefined> }

export const canRecordScreen = () => typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function' && typeof VideoEncoder !== 'undefined';

export async function recordScreen(withVoice: boolean): Promise<Recording> {
  const [{ BufferTarget, canEncodeAudio, getFirstEncodableVideoCodec, MediaStreamAudioTrackSource, MediaStreamVideoTrackSource, Mp4OutputFormat, Output }, screen] = await Promise.all([
    import('mediabunny'), navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30, max: 30 } }, audio: true })]);
  // Without a microphone the recording is still made, only silent or with the tab's own sound.
  const voice = withVoice ? await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => undefined) : undefined;
  const release = () => { for (const stream of [screen, voice]) stream?.getTracks().forEach(track => track.stop()); };
  let room: AudioContext | undefined;
  try {
    const picture = screen.getVideoTracks()[0]!, { width = 1280, height = 720 } = picture.getSettings(), bitrate = Math.min(8_000_000, Math.max(1_500_000, width * height * 3));
    const codec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'av1'], { width: width & ~1, height: height & ~1, bitrate });
    if (!codec) throw new Error('This browser cannot write a video of this screen. Chrome or Edge can.');
    const target = new BufferTarget(), output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
    const film = new MediaStreamVideoTrackSource(picture, { codec, bitrate, sizeChangeBehavior: 'contain' });
    output.addVideoTrack(film);
    const sounds = [screen, voice].filter((stream): stream is MediaStream => Boolean(stream?.getAudioTracks().length));
    let sound: InstanceType<typeof MediaStreamAudioTrackSource> | undefined;
    if (sounds.length) {
      room = new AudioContext();
      const mix = room.createMediaStreamDestination();
      for (const stream of sounds) room.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(mix);
      const audio = await canEncodeAudio('aac') ? 'aac' as const : 'opus' as const;
      sound = new MediaStreamAudioTrackSource(mix.stream.getAudioTracks()[0] as MediaStreamAudioTrack, { codec: audio, bitrate: 128_000 });
      output.addAudioTrack(sound);
    }
    await output.start();
    let settle: (file: File | undefined) => void = () => {}, finishing: Promise<File | undefined> | undefined;
    const ended = new Promise<File | undefined>(resolve => { settle = resolve; });
    const stop = () => finishing ??= (async () => {
      let file: File | undefined;
      try { await output.finalize(); if (target.buffer?.byteLength) file = new File([target.buffer], `screen recording ${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}.mp4`, { type: 'video/mp4' }); }
      finally { release(); void room?.close(); settle(file); }
      return file;
    })();
    picture.addEventListener('ended', () => { void stop().catch(() => {}); }, { once: true });
    for (const source of [film, sound]) source?.errorPromise.catch(() => { void stop().catch(() => {}); });
    return { stop, ended };
  } catch (error) { release(); void room?.close(); throw error; }
}
