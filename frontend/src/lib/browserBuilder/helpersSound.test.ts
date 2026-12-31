import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withHelpers } from './helpers';
import { XROGA_ASSETS } from './helpersAssets';
import { XROGA_SOUND } from './helpersSound';

const sound = new Function(`${XROGA_SOUND.body}\nreturn { effect, music, soundtrack, toWav, EFFECTS, MOODS };`)() as Record<string, ReturnType<typeof JSON.parse>>;
const loudest = (samples: Float32Array) => samples.reduce((top, v) => Math.max(top, Math.abs(v)), 0);

test('every effect and every mood can be heard and never clips', () => {
  for (const kind of Object.keys(sound.EFFECTS)) {
    const made = loudest(sound.effect(kind));
    assert.ok(made > 0.02 && made <= 1, `${kind} ${made}`);
  }
  for (const mood of Object.keys(sound.MOODS)) {
    const [left, right] = sound.music({ mood, seconds: 4 });
    assert.equal(left.length, 4 * 44100);
    assert.ok(loudest(left) > 0.05 && loudest(right) <= 1, mood);
  }
});

test('a soundtrack is one stereo mix of the length asked for, saved as a wav', async () => {
  const track = await sound.soundtrack({ seconds: 3, music: { mood: 'epic' }, effects: [{ at: 1, kind: 'explosion' }] });
  assert.equal(track.left.length, 3 * 44100);
  assert.ok(loudest(track.left) <= 1 && track.spoken.length === 0);
  assert.equal(sound.toWav(track).size, 44 + 3 * 44100 * 4);
});

test('a page is given the sound and asset kits it asks for', () => {
  const files = withHelpers({ 'game.js': "import { speaker } from './xroga-sound.js';\nimport { surface } from './xroga-assets.js';" });
  assert.match(files['xroga-sound.js'] ?? '', /export \{ effect, music, narrate/);
  assert.match(files['xroga-assets.js'] ?? '', /export \{ surface, sky, prop, character/);
  const assets = new Function(`${XROGA_ASSETS.body}\nreturn { characterAddress, textureAddress };`)() as Record<string, (name: string, map?: string) => string>;
  assert.match(assets.characterAddress!('skeletonmage'), /pack_skeletons\/Characters\/gltf\/Skeleton_Mage\.glb$/);
  assert.match(assets.textureAddress!('forest', 'diff'), /forrest_ground_01_diff_1k\.jpg$/);
  const props = new Function(`${XROGA_ASSETS.body}\nreturn propAddress;`)() as (name: string, asked?: string) => string;
  assert.match(props('sofa_02'), /Models\/gltf\/1k\/sofa_02\/sofa_02_1k\.gltf$/);
  assert.match(props('sofa_02', 'textures/a.jpg'), /Models\/jpg\/1k\/sofa_02\/a\.jpg$/);
  assert.match(props('sofa_02', 'sofa_02.bin'), /Models\/gltf\/4k\/sofa_02\/sofa_02\.bin$/);
});

test('a song can be written: its own chords, tune and sections, heard as written', () => {
  const song = { seconds: 4, bpm: 120, sections: [{ bars: 1, chords: ['Am'], melody: 'A4 C5 E5 -', drums: 0 }, { bars: 1, chords: ['F#m7'], melody: 'F#4:2 A4:2', drums: 1, lead: 'sine' }] };
  const [left] = sound.music(song), [other] = sound.music({ ...song, sections: [{ ...song.sections[0], melody: 'G4 G4 G4 G4' }, song.sections[1]] });
  assert.equal(left.length, 4 * 44100);
  assert.ok(loudest(left) > 0.05 && loudest(left) <= 1);
  assert.notDeepEqual(left.slice(0, 44100), other.slice(0, 44100));
});
