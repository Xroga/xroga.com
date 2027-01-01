import { describe, expect, it } from 'vitest';
import { createQueue, createSegmenter, DICTATION_RATE, steadyLanguage, toDictationWav, voiceLevel } from '../dictation';
import { workspaceVoiceSegments } from '../voice';

const tone = (seconds: number, rate: number, amp = 0.3) =>
  Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => amp * Math.sin((2 * Math.PI * 220 * i) / rate));

describe('dictation', () => {
  it('turns samples into the 22.05 kHz WAV the Workspace voice bridge accepts', () => {
    const wav = toDictationWav(tone(2, 48_000), 48_000);
    expect(new TextDecoder().decode(wav.subarray(0, 4))).toBe('RIFF');
    expect(new DataView(wav.buffer).getUint32(24, true)).toBe(DICTATION_RATE);
    expect(btoa(String.fromCharCode(...wav.subarray(0, 600))).startsWith('UklGR')).toBe(true);
    expect([...workspaceVoiceSegments(wav)].length).toBe(1);
  });

  it('cuts a long recording into segments that hold every sample once', () => {
    const rate = 16_000;
    const parts: number[] = [];
    const segmenter = createSegmenter(rate, s => parts.push(s.samples.length));
    const all = tone(60, rate);
    for (let at = 0; at < all.length; at += 2048) segmenter.push(all.subarray(at, at + 2048));
    segmenter.flush();
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(all.length);
    expect(Math.max(...parts)).toBeLessThanOrEqual(rate * 25 + 1);
  });

  it('returns the words in speaking order even when a later part finishes first', async () => {
    const queue = createQueue(async wav => {
      const first = wav.length > 100_000;
      await new Promise(r => setTimeout(r, first ? 30 : 1));
      return first ? 'hello' : 'world';
    });
    queue.add({ seq: 0, samples: tone(3, 16_000), rate: 16_000 });
    queue.add({ seq: 1, samples: tone(1, 16_000), rate: 16_000 });
    await queue.settle();
    expect(queue.result()).toEqual({ text: 'hello world', error: undefined });
  });

  it('skips silence without sending it, and reports a failed part', async () => {
    let sent = 0;
    const queue = createQueue(async () => {
      sent++;
      throw new Error('down');
    }, []);
    queue.add({ seq: 0, samples: new Float32Array(16_000), rate: 16_000 });
    queue.add({ seq: 1, samples: tone(1, 16_000), rate: 16_000 });
    await queue.settle();
    expect(sent).toBe(1);
    expect((queue.result().error as Error).message).toBe('down');
  });

  it('sends a failed part again, and hands out the words already understood once', async () => {
    let calls = 0;
    const queue = createQueue(async () => {
      if (++calls === 2) throw new Error('dropped');
      return calls === 1 ? 'hello' : 'world';
    }, [0]);
    queue.add({ seq: 0, samples: tone(1, 16_000), rate: 16_000 });
    queue.add({ seq: 1, samples: tone(1, 16_000), rate: 16_000 });
    await queue.settle();
    expect(queue.result()).toEqual({ text: 'hello world', error: undefined });
    expect(queue.takeReady()).toBe('hello world');
    expect(queue.takeReady()).toBe('');
    expect(queue.result().text).toBe('');
  });

  it('measures loudness between 0 and 1', () => {
    expect(voiceLevel(new Float32Array(100))).toBe(0);
    expect(voiceLevel(tone(0.1, 16_000, 1))).toBeGreaterThan(0.5);
  });
});

describe('the language of a dictation', () => {
  const piece = (seconds: number) => new Uint8Array(44 + seconds * DICTATION_RATE * 2);
  const speech = (heard: string[]) => {
    const asked: Array<string | undefined> = [];
    return {
      asked,
      transcribe: async (_wav: Uint8Array, language?: string) => {
        asked.push(language);
        return language ? { text: `in ${language}`, language } : { text: 'first', language: heard.shift() };
      },
    };
  };

  it('writes Hindi-sounding speech in Urdu for a browser that reads Urdu', async () => {
    const server = speech(['hi']);
    expect(await steadyLanguage(server.transcribe, ['en-US', 'ur-PK'])(piece(5))).toBe('in ur');
  });

  it('keeps one script through a recording and redoes a stray short piece, but leaves English alone', async () => {
    const server = speech(['ur', 'hi', 'tr', 'en']);
    const hear = steadyLanguage(server.transcribe);
    expect(await hear(piece(5))).toBe('first');
    expect(await hear(piece(8))).toBe('in ur');
    expect(await hear(piece(4))).toBe('in ur');
    expect(await hear(piece(4))).toBe('first');
  });
});

it('turns a quiet recording up before it is sent', () => {
  const quiet = new Float32Array(DICTATION_RATE).map((_, i) => 0.02 * Math.sin(i / 7));
  const wav = toDictationWav(quiet, DICTATION_RATE);
  const view = new DataView(wav.buffer, wav.byteOffset);
  let peak = 0;
  for (let at = 44; at < wav.length; at += 2) peak = Math.max(peak, Math.abs(view.getInt16(at, true)));
  expect(peak).toBeGreaterThan(5000);
});

  it('writes a reply that switches between the two scripts again in one of them', async () => {
    const asked: Array<string | undefined> = [];
    const server = async (_wav: Uint8Array, language?: string) => {
      asked.push(language);
      return language ? `in ${language}` : { text: 'अच्छा यह देखो تو یہ میں نے اب ری لوڈ کر دیا ہے', language: 'hi' };
    };
    expect(await steadyLanguage(server, ['en-US', 'ur-PK'])(new Uint8Array(44 + 5 * DICTATION_RATE * 2))).toBe('in ur');
    // With nothing said about what the person reads, the script most of the reply is in.
    expect(await steadyLanguage(server)(new Uint8Array(44 + 5 * DICTATION_RATE * 2))).toBe('in ur');
    expect(asked).toEqual([undefined, 'ur', undefined, 'ur']);
  });
