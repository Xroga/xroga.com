/** Records the person's screen, window or tab on their own device, with the microphone if they allow it. Nothing is sent anywhere. */
export interface Recording { stop(): Promise<File | undefined>; /** Runs when the recording ends, also when sharing is stopped from the browser's own bar. */ ended: Promise<File | undefined> }

/** Sound of this device and tab at a quality made for speech; a new file begins about every 28 minutes, which is as much as can be written down at once. */
const MEETING_PART = 28 * 60_000;
export interface MeetingRecording { stop(): Promise<File[]>; ended: Promise<File[]>; /** Whether the others can be heard, or only the microphone. */ others: boolean }
export async function recordMeeting(): Promise<MeetingRecording> {
  const { BufferTarget, canEncodeAudio, MediaStreamAudioTrackSource, Mp4OutputFormat, Output } = await import('mediabunny');
  // A phone cannot share a tab; there the microphone hears the room. Closing the choice of tab is an answer too.
  const shared = navigator.mediaDevices.getDisplayMedia ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }) : undefined;
  const voice = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).catch(() => undefined), others = Boolean(shared?.getAudioTracks().length);
  const release = () => { for (const stream of [shared, voice]) stream?.getTracks().forEach(track => track.stop()); };
  if (!others && !voice) { release(); throw new Error('There is no sound to record. Share the tab with "Also share tab audio" switched on, or allow the microphone.'); }
  const room = new AudioContext(), mix = room.createMediaStreamDestination();
  for (const stream of [shared, voice]) if (stream?.getAudioTracks().length) room.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(mix);
  // One channel is enough for speech. Encoders differ in the rates they take, so the smallest that this device can write is used.
  mix.channelCount = 1; mix.channelCountMode = 'explicit';
  let way: { codec: 'aac' | 'opus'; bitrate: number } | undefined;
  for (const [codec, bitrate] of [['aac', 64_000], ['aac', 96_000], ['aac', 128_000], ['opus', 48_000]] as const) if (!way && await canEncodeAudio(codec, { numberOfChannels: 1, sampleRate: room.sampleRate, bitrate })) way = { codec, bitrate };
  if (!way) { release(); void room.close(); throw new Error('This browser cannot write sound files. Chrome or Edge can.'); }
  const files: File[] = [], day = clockName();
  let settle: (files: File[]) => void = () => {}, stopping: Promise<File[]> | undefined, number = 0;
  const ended = new Promise<File[]>(done => { settle = done; });
  const begin = async () => {
    const own = ++number, target = new BufferTarget(), output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target }), track = mix.stream.getAudioTracks()[0]!.clone() as MediaStreamAudioTrack, source = new MediaStreamAudioTrackSource(track, way!);
    output.addAudioTrack(source); source.errorPromise.catch(() => { void stop(); });
    await output.start();
    return async () => { try { await output.finalize(); if (target.buffer?.byteLength) files.push(new File([target.buffer], `meeting ${day} part ${own}.m4a`, { type: 'audio/mp4' })); } finally { track.stop(); } };
  };
  let finish: () => Promise<void>, turning: Promise<void> = Promise.resolve();
  try { finish = await begin(); } catch (error) { release(); void room.close(); throw error; }
  // The next part begins before the last one closes, so no word falls between them.
  const timer = setInterval(() => { turning = turning.then(async () => { const before = finish; finish = await begin(); await before(); }).catch(() => {}); }, MEETING_PART);
  const stop = () => stopping ??= (async () => { clearInterval(timer); try { await turning; await finish(); } finally { release(); void room.close(); files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })); settle(files); } return files; })();
  shared?.getTracks().forEach(track => track.addEventListener('ended', () => { void stop().catch(() => {}); }, { once: true }));
  return { stop, ended, others };
}
export const canRecordMeeting = () => typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && typeof AudioEncoder !== 'undefined';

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
      try { await output.finalize(); if (target.buffer?.byteLength) file = new File([target.buffer], `screen recording ${clockName()}.mp4`, { type: 'video/mp4' }); }
      finally { release(); void room?.close(); settle(file); }
      return file;
    })();
    picture.addEventListener('ended', () => { void stop().catch(() => {}); }, { once: true });
    for (const source of [film, sound]) source?.errorPromise.catch(() => { void stop().catch(() => {}); });
    return { stop, ended };
  } catch (error) { release(); void room?.close(); throw error; }
}

/** The person's own date and time, as part of a file name. */
export const clockName = (at = new Date(), seconds = false) => new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, seconds ? 19 : 16).replace(/[T:]/g, '-');
