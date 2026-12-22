import { describe, expect, it } from 'vitest';
import { keyName, splitChord } from '../keys';

describe('key names people and models write', () => {
  it('maps short names to the browser key (live run: "Control+Left" was refused)', () => {
    expect(splitChord('Control+Left', false)).toEqual({ modifiers: ['Control'], key: 'ArrowLeft' });
    expect(splitChord('ctrl+shift+down', false)).toEqual({ modifiers: ['Control', 'Shift'], key: 'ArrowDown' });
    expect(splitChord('Cmd+Home', true)).toEqual({ modifiers: ['Meta'], key: 'Home' });
    for (const [given, key] of [['Esc', 'Escape'], ['Del', 'Delete'], ['PgDn', 'PageDown'], ['return', 'Enter'], ['f5', 'F5'], ['Space', ' ']] as const) expect(keyName(given)).toBe(key);
  });
  it('leaves real key names and characters as they are', () => {
    for (const k of ['A', 'a', '1', 'ArrowLeft', 'Enter', 'Tab', '/']) expect(keyName(k)).toBe(k);
  });
});
