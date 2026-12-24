/** Reads an answer aloud with the voices of the person's own device: no request, no cost, nothing sent by Xroga. */

/** The words of an answer as they should be heard. */
export function spokenText(markdown: string): string {
  return markdown
    .replace(/(^|\n)[ \t]*(`{3,}|~{3,})[\s\S]*?(?:\n[ \t]*\2[^\n]*|$)/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\s?\[\d{1,2}\]/g, '').replace(/https?:\/\/\S+/g, '')
    .replace(/^[ \t]*\|?[ \t:|-]*-{3,}[ \t:|-]*\|?[ \t]*$/gm, '').replace(/^[ \t]*\|(.*)\|[ \t]*$/gm, (_row, cells: string) => cells.split('|').map(cell => cell.trim()).filter(Boolean).join(', ') + '.')
    .replace(/^[ \t]*(?:#{1,6}|[-*+•]|>)[ \t]+/gm, '').replace(/(\*\*|__|~~|`)/g, '').replace(/(^|\s)[*_](\S[^*_\n]*)[*_](?=\W|$)/g, '$1$2')
    .replace(/[\p{Extended_Pictographic}\u200d\ufe0f]/gu, '').replace(/[ \t]+/g, ' ').replace(/ *\n+ */g, '\n').trim();
}

/** Pieces short enough that no browser stops in the middle, cut at sentence ends, then clause marks, then spaces, never inside a letter or a number. */
export function spokenPieces(text: string, longest = 180): string[] {
  const pieces: string[] = [];
  for (const line of text.split('\n')) for (const sentence of line.split(/(?<=[.!?…]["'”’)]?)\s+|(?<=[。？！।۔؟])\s*/u)) {
    let rest = sentence.trim();
    while (rest.length > longest) {
      const part = rest.slice(0, longest), clause = Math.max(...Array.from(part.matchAll(/[,;:،؛、，；：–—](?=\s|[^\d\s])/gu), mark => mark.index + 1), 0), space = part.lastIndexOf(' ');
      let cut = clause > longest / 3 ? clause : space > longest / 3 ? space : longest;
      // Marks that belong to the letter before them stay with it.
      while (cut < rest.length && /[\p{M}\u200d\udc00-\udfff]/u.test(rest[cut]!)) cut += 1;
      pieces.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    if (/[\p{L}\p{N}]/u.test(rest)) pieces.push(rest);
  }
  return pieces;
}

const SCRIPTS: Array<[RegExp, string]> = [[/[\p{Script=Hiragana}\p{Script=Katakana}]/u, 'ja'], [/\p{Script=Hangul}/u, 'ko'], [/\p{Script=Han}/u, 'zh'], [/\p{Script=Devanagari}/u, 'hi'], [/\p{Script=Bengali}/u, 'bn'], [/\p{Script=Gurmukhi}/u, 'pa'],
  [/\p{Script=Tamil}/u, 'ta'], [/\p{Script=Telugu}/u, 'te'], [/\p{Script=Gujarati}/u, 'gu'], [/\p{Script=Thai}/u, 'th'], [/\p{Script=Hebrew}/u, 'he'], [/\p{Script=Greek}/u, 'el'], [/[ٹڈڑںےۓھ]/u, 'ur'], [/[پچژگ]/u, 'fa'], [/\p{Script=Arabic}/u, 'ar'], [/[іїєґ]/iu, 'uk'], [/\p{Script=Cyrillic}/u, 'ru']];
const COMMON: Array<[RegExp, string]> = [[/\b(?:the|and|is|are|you|with|this|that|for|of)\b/gi, 'en'], [/\b(?:el|los|las|una|que|para|con|está|por|del)\b/gi, 'es'], [/\b(?:le|les|une|est|pour|avec|vous|dans|des|sur)\b/gi, 'fr'],
  [/\b(?:der|die|das|und|ist|nicht|mit|ein|eine|für)\b/gi, 'de'], [/\b(?:não|uma|você|com|para|são|os|em|dos|ao)\b/gi, 'pt'], [/\b(?:il|gli|che|non|per|una|sono|della|con|di)\b/gi, 'it'], [/\b(?:ve|bir|bu|için|ile|çok|olarak|değil)\b/gi, 'tr']];
export function spokenLanguage(text: string, otherwise = 'en'): string {
  // The writing most of the letters are in decides; one foreign name does not.
  const letters = Array.from(text.matchAll(/[\p{L}\p{M}]/gu), match => match[0]), latin = letters.filter(letter => /\p{Script=Latin}/u.test(letter)).length;
  if (letters.length && latin < letters.length * 0.6) for (const [script, language] of SCRIPTS) if (script.test(text)) return language;
  const counted = COMMON.map(([words, language]) => ({ language, count: text.match(words)?.length ?? 0 })).sort((a, b) => b.count - a.count)[0]!;
  return counted.count ? counted.language : otherwise;
}

let stopCurrent: (() => void) | undefined;
export const canReadAloud = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance === 'function';

/** Voices of some browsers arrive a moment after they are first asked for. */
async function voices(): Promise<SpeechSynthesisVoice[]> {
  const now = speechSynthesis.getVoices();
  if (now.length) return now;
  return new Promise(resolve => {
    const done = () => { clearTimeout(timer); speechSynthesis.removeEventListener('voiceschanged', done); resolve(speechSynthesis.getVoices()); };
    const timer = setTimeout(done, 1500);
    speechSynthesis.addEventListener('voiceschanged', done);
  });
}

/** Starts reading and returns the way to stop. Only one answer is read at a time. `onEnd` gets a reason when it could not be read. */
export function readAloud(markdown: string, onEnd: (problem?: string) => void): () => void {
  stopCurrent?.();
  let over = false;
  const end = (problem?: string) => { if (over) return; over = true; if (stopCurrent === stop) stopCurrent = undefined; onEnd(problem); };
  const stop = () => { if (over) return; end(); speechSynthesis.cancel(); };
  stopCurrent = stop;
  speechSynthesis.cancel();
  const text = spokenText(markdown), pieces = spokenPieces(text), whole = spokenLanguage(text);
  void voices().then(all => {
    if (over) return;
    if (!pieces.length) return end('There is nothing to read aloud in this answer.');
    const voiceFor = (language: string) => { const fitting = all.filter(voice => voice.lang.toLowerCase().replace('_', '-').split('-')[0] === language); return fitting.find(voice => voice.localService) ?? fitting[0]; };
    if (!voiceFor(whole)) return end('This device has no voice for this language. One can be added in its language settings.');
    const say = (at: number) => {
      if (over) return;
      if (at >= pieces.length) return end();
      const piece = pieces[at]!, voice = voiceFor(spokenLanguage(piece, whole)) ?? voiceFor(whole)!, words = new SpeechSynthesisUtterance(piece);
      words.voice = voice; words.lang = voice.lang;
      words.onend = () => say(at + 1);
      words.onerror = event => { if (event.error !== 'canceled' && event.error !== 'interrupted') end('Reading aloud stopped. Try again.'); };
      speechSynthesis.speak(words);
    };
    say(0);
  });
  return stop;
}
