import { describe, expect, it } from 'vitest';
import { claimsUnperformedWork } from '../loop';

const used = (...names: string[]) => new Map(names.map(n => [n, 1] as [string, number]));

describe('claimsUnperformedWork', () => {
  it('flags an answer that says something was drawn or made when the run took no action', () => {
    expect(claimsUnperformedWork('The diagram is drawn on the canvas.', used('screenshot', 'snapshot'))).toBe(true);
    expect(claimsUnperformedWork('I created the sheet and added the rows.', used('read'))).toBe(true);
  });
  it('does not flag a run that acted, nor a plain reading', () => {
    expect(claimsUnperformedWork('The diagram is drawn on the canvas.', used('screenshot', 'canvas'))).toBe(false);
    expect(claimsUnperformedWork('The company was founded in 2009 and is based in San Francisco.', used('read'))).toBe(false);
    expect(claimsUnperformedWork('Uploaded bisect.xlsx.', used('upload'))).toBe(false);
  });
  it('does not take part of a longer word for a claim', () => {
    expect(claimsUnperformedWork('The statement is unmade and the sentence is maddening.', used('read'))).toBe(false);
  });
});
