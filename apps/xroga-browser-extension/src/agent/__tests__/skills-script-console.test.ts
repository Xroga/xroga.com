import { describe, expect, it } from 'vitest';
import { skillsFor } from '../skills';

describe('painted editors are worked by hand unless a script is asked for', () => {
  const q = 'Use my TraceDraw tab (already open in this window). In a NEW document make a design: a blue rectangle and a red circle with the text Xroga under them. Then export it as SVG.';
  it('picks the by-hand playbook for a TraceDraw drawing request, not the script console', () => {
    const ids = skillsFor(q).map(s => s.id);
    expect(ids).toContain('canvas-editor-by-hand');
    expect(ids).not.toContain('app-script-console');
  });
  it('still offers the script console when the request asks for a script', () => {
    const picked = skillsFor('In TraceDraw, run a script in the scripting console that draws a rectangle.');
    expect(picked.find(s => s.id === 'app-script-console')!.body).toContain('l.CreateRectangle(20, 90, 70, 50, 0)');
  });
  it('is not selected for an unrelated request', () => {
    const ids = skillsFor('Summarize this page for me').map(s => s.id);
    expect(ids).not.toContain('app-script-console');
    expect(ids).not.toContain('canvas-editor-by-hand');
  });
});

describe('the owner phrasing', () => {
  it('matches "trace draw" written as two words', () => {
    expect(skillsFor('use my trace draw and draw one red triangle').map(s => s.id)).toContain('canvas-editor-by-hand');
  });
});
