/**
 * Spoken lines as real sound that goes into a saved film, mouths that move with them, and the film's timeline as a file
 * editing programs open. Xroga's own code. The voices are Kokoro-82M (model and voices Apache 2.0) run in the browser
 * by the kokoro-js package, fetched only when asked; the timeline is OpenTimelineIO's published JSON form.
 */
import { spoken } from './phonemes.js';

const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';

/**
 * Real audio for the lines of a film(): const lines = await recordedVoices(movie, { Mira: 'af_heart', Sam: 'am_michael' },
 * { onProgress }); const track = await soundtrack(movie, lines); record(..., { sound: track.stream }) and track.start().
 * American English: af_heart af_bella af_nicole af_sarah af_nova af_sky af_alloy af_aoede af_jessica af_kore af_river,
 * am_michael am_fenrir am_puck am_adam am_echo am_eric am_liam am_onyx am_santa. British: bf_emma bf_alice
 * bf_isabella bf_lily bm_george bm_daniel bm_fable bm_lewis. Hindi (write the words in Devanagari; spoken Urdu
 * too): hf_alpha hf_beta hm_omega hm_psi. Spanish: ef_dora em_alex em_santa. Italian: if_sara im_nicola. Write
 * numbers as words outside English. Other languages have no recorded voice: show them as subtitles. The first use fetches about 90 MB, then the browser keeps it, so show what is loading.
 */
async function recordedVoices(movie, cast = {}, { voice = 'af_heart', onProgress, engine } = {}) {
  const tts = engine || await import(/* @vite-ignore */ /* webpackIgnore: true */ 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm').then(({ KokoroTTS }) => KokoroTTS.from_pretrained(MODEL, { dtype: 'q8', progress_callback: (p) => { if (p.status === 'progress') onProgress?.((p.progress || 0) / 100, p.file); } }));
  const lines = {};
  for (let i = 0; i < movie.shots.length; i += 1) {
    const shot = movie.shots[i];
    if (!shot.words) continue;
    const who = cast[shot.who] || voice;
    // The engine reads English itself; for the others it is given the sounds.
    const audio = /^[hei]/.test(who)
      ? await tts.generate_from_ids(tts.tokenizer(spoken(shot.words, who[0]), { truncation: true }).input_ids, { voice: who })
      : await tts.generate(shot.words, { voice: who });
    lines[i] = audio.toWav();
    onProgress?.((i + 1) / movie.shots.length, 'lines');
  }
  return lines;
}

/** How loud a sound is at each thirtieth of a second, 0 to 1: the opening of a mouth that says it. */
function mouthCurve(samples, rate, fps = 30) {
  const step = Math.max(1, Math.floor(rate / fps)), loud = [];
  for (let at = 0; at < samples.length; at += step) {
    let sum = 0, n = 0;
    for (let i = at; i < Math.min(samples.length, at + step); i += 1) { sum += samples[i] * samples[i]; n += 1; }
    loud.push(Math.sqrt(sum / (n || 1)));
  }
  const top = [...loud].sort((a, b) => a - b)[Math.floor(loud.length * 0.95)] || 1;
  return loud.map((v) => Math.min(1, Math.max(0, v / top - 0.08)));
}

/**
 * Moves a mouth while a line sounds: const talk = lipSync(person, track); each picture talk(seconds, who). person is a
 * human() or anything with a jaw bone or a mouth mesh; track is soundtrack()'s result. open sets how far the jaw drops.
 */
function lipSync(person, curve, { fps = 30, open = 0.28, axis = 'z' } = {}) {
  let jaw = person.parts?.jaw || person.parts?.mouth;
  person.root?.traverse?.((node) => { if (!jaw && /(^|[ _])m?jaw$/i.test(node.name)) jaw = node; });
  const rest = jaw ? { turn: jaw.rotation?.[axis] ?? 0, high: jaw.scale?.y ?? 1 } : null;
  return (seconds) => {
    if (!jaw) return 0;
    const amount = curve[Math.floor(seconds * fps)] || 0;
    if (jaw.isMesh) jaw.scale.y = rest.high * (1 + amount * 2.5);
    else jaw.rotation[axis] = rest.turn - amount * open;
    return amount;
  };
}

/**
 * The film's cuts as an OpenTimelineIO file (.otio), which video editing programs open: timeline(movie, { name, rate: 30,
 * media: 'film.webm' }). Each shot is one clip on the picture track and each spoken line a marker on it.
 */
function timeline(movie, { name = 'Film', rate = 30, media } = {}) {
  const time = (seconds) => ({ OTIO_SCHEMA: 'RationalTime.1', rate, value: Math.round(seconds * rate) });
  const span = (from, long) => ({ OTIO_SCHEMA: 'TimeRange.1', start_time: time(from), duration: time(long) });
  let at = 0;
  const clips = movie.shots.map((shot, i) => {
    const long = shot.for ?? 3, from = at; at += long;
    return {
      OTIO_SCHEMA: 'Clip.2', name: shot.name || `Shot ${i + 1}`, source_range: span(media ? from : 0, long), effects: [], metadata: {},
      markers: shot.words ? [{ OTIO_SCHEMA: 'Marker.2', name: `${shot.who || ''}: ${shot.words}`, marked_range: span(media ? from : 0, long), color: 'GREEN', metadata: {} }] : [],
      media_references: { DEFAULT_MEDIA: media ? { OTIO_SCHEMA: 'ExternalReference.1', target_url: media, available_range: null, metadata: {} } : { OTIO_SCHEMA: 'MissingReference.1', metadata: {} } },
      active_media_reference_key: 'DEFAULT_MEDIA',
    };
  });
  return JSON.stringify({ OTIO_SCHEMA: 'Timeline.1', name, global_start_time: null, metadata: {}, tracks: { OTIO_SCHEMA: 'Stack.1', name: 'tracks', children: [{ OTIO_SCHEMA: 'Track.1', name: 'Picture', kind: 'Video', children: clips, markers: [], effects: [], metadata: {} }], markers: [], effects: [], metadata: {} } }, null, 2);
}

export { lipSync, mouthCurve, recordedVoices, timeline };
