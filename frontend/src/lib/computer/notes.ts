/**
 * Hand-over notes: what one worker (Builder, the computer agent, the browser extension) already did, kept short so the next
 * worker continues from the facts instead of starting again or being sent the whole conversation. Few, small, recent:
 * they save model credits and keep hand-overs from looping.
 */
const MAX_NOTES = 4;
const MAX_CHARS = 500;
const MAX_AGE_MS = 2 * 60 * 60_000;
interface Note { text: string; at: number }
let notes: Note[] = [];

export function addNote(text: string, now = Date.now()): void {
  const clean = text.replace(/\s+/g, ' ').trim().slice(0, MAX_CHARS);
  if (!clean) return;
  notes = [...notes.filter(note => note.text !== clean), { text: clean, at: now }].slice(-MAX_NOTES);
}

/** The recent notes, written as lines for the model. */
export function currentNotes(now = Date.now()): string[] {
  notes = notes.filter(note => now - note.at < MAX_AGE_MS);
  return notes.map(note => `Hand-over note (already done by another part of Xroga, continue from it, do not redo it): ${note.text}`);
}

export function clearNotes(): void { notes = []; }
