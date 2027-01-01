import assert from 'node:assert/strict';
import test from 'node:test';
import {createDictationPipeline, type HeardSpeech} from './voiceDictation';
import type {VoiceSegment} from './voiceSegmenter';

const RATE = 16000;
const segment = (seq: number): VoiceSegment => {
  const samples = new Float32Array(2 * RATE);
  for (let i = 0; i < samples.length; i++) samples[i] = 0.2 * Math.sin(i / (7 + seq));
  return {seq, samples, rate: RATE, startSeconds: seq * 2, endSeconds: seq * 2 + 2};
};
/** Replies in upload order; a repeat request names the script it wants. */
function speaker(heard: HeardSpeech[], rewrite: (asked: string, wav: Blob) => Promise<HeardSpeech> = async asked => ({text: `rewritten-${asked}`, language: asked})) {
  const asked: Array<string | undefined> = [];
  let call = 0;
  const pipeline = createDictationPipeline({signal: new AbortController().signal, transcribe: async (wav, _signal, script) => {
    asked.push(script);
    if (script) return rewrite(script, wav);
    return heard[call++];
  }});
  heard.forEach((_, i) => pipeline.add(segment(i)));
  return {pipeline, asked};
}
const ur = (text: string): HeardSpeech => ({text, language: 'ur'}), hi = (text: string): HeardSpeech => ({text, language: 'hi'}), en = (text: string): HeardSpeech => ({text, language: 'en'});

test('Urdu speech partly written in Hindi script is rewritten in the script of most of the recording', async () => {
  const {pipeline, asked} = speaker([ur('یہ ہمارا کام ہے اور بہت لمبا جملہ'), en('Chrome extension'), hi('ठीक है'), ur('کتنی دیر میں بن جائے گی')]);
  await pipeline.settle();
  assert.deepEqual(asked.filter(Boolean), ['ur']);
  assert.equal(pipeline.result().text, 'یہ ہمارا کام ہے اور بہت لمبا جملہ Chrome extension rewritten-ur کتنی دیر میں بن جائے گی');
});

test('mostly Hindi speech keeps Hindi script', async () => {
  const {pipeline, asked} = speaker([hi('यह हमारा काम है और बहुत लंबा वाक्य'), ur('ٹھیک'), hi('कितनी देर में बन जाएगा')]);
  await pipeline.settle();
  assert.deepEqual(asked.filter(Boolean), ['hi']);
  assert.match(pipeline.result().text, /rewritten-hi/);
});

test('one language, or other languages mixed together, are never sent twice', async () => {
  for (const heard of [[ur('الف'), ur('ب')], [en('one'), en('two')], [en('hello'), ur('سلام'), {text: 'bonjour', language: 'fr'}], [hi('नमस्ते'), en('thanks')], [{text: 'x'}, {text: 'y'}]]) {
    const {pipeline, asked} = speaker(heard);
    await pipeline.settle();
    assert.equal(asked.filter(Boolean).length, 0);
    assert.equal(pipeline.result().text, heard.map(h => h.text).join(' '));
  }
});

test('a rewrite that fails or comes back empty keeps the first transcript and the recording stays complete', async () => {
  for (const rewrite of [async () => { throw Object.assign(new Error('busy'), {status: 503, data: {code: 'VOICE_TRANSCRIPTION_DENIED'}}); }, async () => ({text: '  ', language: 'ur'})]) {
    const {pipeline, asked} = speaker([ur('یہ ایک لمبا اردو جملہ ہے'), hi('ठीक है')], rewrite);
    await pipeline.settle();
    assert.equal(asked.filter(Boolean).length, 1, 'tried once only');
    assert.equal(pipeline.result().complete, true);
    assert.equal(pipeline.result().text, 'یہ ایک لمبا اردو جملہ ہے ठीक है');
  }
});

test('settling again after a finished recording sends nothing more, and cancel drops the kept audio', async () => {
  const {pipeline, asked} = speaker([ur('یہ ایک لمبا اردو جملہ ہے'), hi('ठीक है')]);
  await pipeline.settle(); await pipeline.settle();
  assert.equal(asked.filter(Boolean).length, 1);
  pipeline.dispose(); assert.equal(pipeline.result().text, '');
});

test('audio kept for a possible rewrite does not count as waiting audio', async () => {
  const pipeline = createDictationPipeline({signal: new AbortController().signal, transcribe: async () => ur('لفظ')});
  for (let i = 0; i < 150; i++) pipeline.add(segment(i));
  for (let i = 0; i < 400; i++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(pipeline.overloaded, false);
});

const is = (text: string): HeardSpeech => ({text, language: 'is'});
const LONG_URDU = 'یہ ہمارا کام ہے اور بہت لمبا اردو جملہ ہے';

test('one short piece mistaken for an unrelated language inside Urdu speech is written again in Urdu', async () => {
  const {pipeline, asked} = speaker([ur(LONG_URDU), is('Þetta er'), ur(LONG_URDU)]);
  await pipeline.settle();
  assert.deepEqual(asked.filter(Boolean), ['ur']);
  assert.equal(pipeline.result().text, `${LONG_URDU} rewritten-ur ${LONG_URDU}`);
});

test('a stray piece follows whichever script the recording uses, together with the odd-script pieces', async () => {
  const hindi = 'यह हमारा काम है और यह बहुत लंबा हिंदी वाक्य है';
  const {pipeline, asked} = speaker([hi(hindi), ur('ٹھیک'), is('Já'), hi(hindi)]);
  await pipeline.settle();
  assert.deepEqual(asked.filter(Boolean).sort(), ['hi', 'hi']);
  assert.doesNotMatch(pipeline.result().text, /Já|ٹھیک/);
});

test('a language the speaker really uses is left alone', async () => {
  const french = {text: 'bonjour', language: 'fr'};
  for (const heard of [
    [ur(LONG_URDU), french, ur(LONG_URDU), french],
    [french, ur('جی'), french],
    [ur(LONG_URDU), en('Chrome'), ur(LONG_URDU)],
    [ur('ہاں'), {text: 'une phrase française nettement plus longue que le reste', language: 'fr'}],
    [en('hello there'), is('Þetta')],
    [is('Þetta er')],
    [ur(LONG_URDU), {text: 'unknown', language: 'auto'}],
  ]) {
    const {pipeline, asked} = speaker(heard);
    await pipeline.settle();
    assert.equal(asked.filter(Boolean).length, 0, JSON.stringify(heard));
  }
});

test('a long piece in another language is kept even when it appears once', async () => {
  const asked: Array<string | undefined> = [];
  let call = 0;
  const replies = [ur(LONG_URDU.repeat(3)), is('Þetta')];
  const pipeline = createDictationPipeline({signal: new AbortController().signal, transcribe: async (_wav, _signal, script) => { asked.push(script); return script ? ur('x') : replies[call++]; }});
  pipeline.add(segment(0));
  const samples = new Float32Array(12 * RATE).fill(0).map((_, i) => 0.2 * Math.sin(i / 9));
  pipeline.add({seq: 1, samples, rate: RATE, startSeconds: 2, endSeconds: 14});
  await pipeline.settle();
  assert.equal(asked.filter(Boolean).length, 0);
});

test('one piece that itself switches script is written again in the script of most of its letters', async () => {
  const {pipeline, asked} = speaker([hi('अच्छा यह देखो تو یہ میں نے اب ری لوڈ کر دیا ہے اور اس کے بعد')]);
  await pipeline.settle();
  assert.deepEqual(asked.filter(Boolean), ['ur']);
  assert.equal(pipeline.result().text, 'rewritten-ur');
});
