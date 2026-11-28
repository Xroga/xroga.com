/** Dictation always detects the language itself. These are the only codes the voice server accepts when
 * a piece is written a second time in the script of the rest of its recording. */
const CODES: ReadonlySet<string> = new Set(['en', 'ur', 'hi', 'ar', 'bn', 'de', 'es', 'fa', 'fr', 'pa', 'pt', 'ru', 'tr', 'zh']);

export function isVoiceLanguage(value: unknown): value is string {
  return typeof value === 'string' && CODES.has(value);
}
