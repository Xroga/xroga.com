import { describe, expect, it } from 'vitest';
import { bestRead, readIsUsable, readScore } from '../ocr-quality';
import type { OcrLineBox, OcrResult } from '../ocr-format';

const line = (text: string, confidence: number): OcrLineBox => ({ text, confidence, bbox: { x0: 0, y0: 0, x1: 10, y1: 10 }, words: [] });
const read = (...lines: OcrLineBox[]): OcrResult => ({ text: lines.map(l => l.text).join('\n'), lines });

describe('ocr quality', () => {
  it('counts only lines that reach the confidence bar', () => {
    expect(readScore(read(line('Approved', 80), line('xx', 10)))).toBe(8);
    expect(readScore(read())).toBe(0);
  });
  it('treats a read of only unsure lines as unusable, so it is tried again', () => {
    expect(readIsUsable(read(line('}_ +_', 12), line('bd', 20)))).toBe(false);
    expect(readIsUsable(read(line('Pending', 55)))).toBe(true);
    expect(readIsUsable(read())).toBe(false);
  });
  it('picks the read with the most trustworthy text and keeps the first on a tie', () => {
    const junk = read(line('zz', 5));
    const good = read(line('Approved', 90));
    const other = read(line('Pending', 90));
    expect(bestRead([junk, good])).toBe(good);
    expect(bestRead([good, other])).toBe(good);
    expect(bestRead([junk])).toBe(junk);
  });
});
