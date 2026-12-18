/**
 * What a finished build said about itself, kept in the chat message (words only, never files) so a chat opened on another device
 * still tells what was made. Registered when messages load, read by the build card when its session is not in this browser.
 */
const notes = new Map<string, string>();
export function registerBuildNote(id: string, text: string): void { if (id && text) notes.set(id, text); }
export function buildNoteFor(id: string): string | undefined { return notes.get(id); }
export const FINISHED_BUILD = ['done', 'needs_reader', 'cancelled'] as const;
