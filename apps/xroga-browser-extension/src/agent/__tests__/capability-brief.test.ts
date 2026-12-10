import { describe, expect, it } from 'vitest';
import { featureSection, firstSentence, renderBrief, skillSection, toolSection } from '../capability-brief';

const tools = [
  { name: 'snapshot', group: 'reading', description: 'Look at the page.' },
  { name: 'click', group: 'acting', description: 'Click.' },
  { name: 'compose_video', group: 'files', description: 'Make a video, an animated GIF or ONE finished picture on this device. More detail follows here.' },
  { name: 'ask_user', group: 'working', description: 'Ask the person.' },
];

describe('capability brief', () => {
  it('keeps tools, skills and features in separate sections and lists only the tools this run has', () => {
    const text = renderBrief({ tools, skills: [{ id: 'online:aas:x', name: 'X', loaded: true }, { id: 'online:aas:y', name: 'Y' }], loadedText: 'BODY' });
    const sections = text.split('\n\n');
    expect(sections.some(s => s.startsWith('SKILLS'))).toBe(true);
    expect(sections.some(s => s.startsWith('TOOLS'))).toBe(true);
    expect(sections.some(s => s.startsWith('FEATURES'))).toBe(true);
    expect(toolSection(tools)).toContain('Look and read: snapshot');
    expect(toolSection(tools)).not.toContain('batch');
    expect(text).toContain('online:aas:x (X): loaded below');
    expect(text).toContain('BODY');
  });

  it('features are the tools that make files, with the first sentence of what each does', () => {
    expect(featureSection(tools)).toBe('- compose_video: Make a video, an animated GIF or ONE finished picture on this device.');
    expect(featureSection([{ name: 'click', group: 'acting', description: 'x' }])).toBe('');
  });

  it('says plainly when no skill fits, and cuts long descriptions', () => {
    expect(skillSection([])).toContain('None fits closely');
    expect(firstSentence('a'.repeat(400), 50).length).toBeLessThanOrEqual(50);
  });
});
