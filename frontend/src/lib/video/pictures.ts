/** Pictures of this conversation, so an answer can edit the original and not the reduced copy it looked at. In this tab's memory only. */
export const PICTURE_INDEX_NAME = 'xroga-picture-index.txt';
export interface KeptPicture { id: string; file: File }

const pictures = new Map<string, File>();
let counter = 0;
export function keepPicture(file: File): string {
  for (const [id, one] of pictures) if (one === file) return id;
  const id = `P${++counter}`;
  pictures.set(id, file);
  // Files chosen from the disk cost nothing to keep, but the list should not grow without end.
  if (pictures.size > 200) pictures.delete(pictures.keys().next().value!);
  return id;
}
export const keptPicture = (id: string): File | undefined => pictures.get(id);

/** An answer that needs a real file asks for the tools with this, whatever the language or wording of the request. */
export const FILES_MARK = '[[make-files]]';

/** The words of a request to change a picture. Without one, no editing instructions travel with it. */
export function wantsPictureEdit(message: string): boolean {
  return /\b(?:edit|crop|resiz\w*|cut ?out|background|bg|transparent|blur\w*|hide|censor\w*|watermark|logo|caption|write|add|put|place|remove|erase|convert|compress\w*|png|jpe?g|webp|gif|mp4|video|slideshow|square|portrait|landscape|vertical|\d+:\d+|\d+ ?[x×] ?\d+|outlines?|line ?art|sketch|colou?ring|merge|combine|collage|rotate|flip|bigger|smaller|bright\w*|dark\w*|contrast|sharp\w*|enhance\w*|improve|denoise|warmer|cooler|sepia|black and white|gr[ae]y ?scale|scan\w*|straighten\w*|flatten|cartoon|painting|filter|retouch\w*|clean ?up|panorama|stitch|join|animate|poster|thumbnail|banner|mask|edges)\b|बैकग्राउंड|हटा|क्रॉप|काट|धुंधला|بیک ?گراؤنڈ|ہٹا|کراپ|خلفية|قص|背景|裁剪|抠图|fondo|recort|fond|détour|hintergrund|zuschneid/iu.test(message);
}
/** Asked to make a clip, title or tune with nothing attached. Building a page or app about videos is not this. */
export function wantsNewMedia(message: string): boolean {
  if (/\b(?:app|site|website|web ?page|landing|page|player|editor|platform|tool|component|downloader|script|prompt|idea|ideas|how (?:to|do|can)|code|react|html|css|remotion|build|video ?games?|(?:video|gif|clip) (?:gallery|library|dashboard))\b/i.test(message)) return false;
  return /\b(?:make|create|generate|produce|compose|record|render)\b[^.\n]{0,80}\b(?:video|reel|gif|clip|slideshow|intro|outro|trailer|teaser|title card|background music|jingle|beat|tune|quote card|poster image)\b/i.test(message)
    || /(?:वीडियो|म्यूजिक|संगीत|ویڈیو|موسیقی)[^।.\n]{0,40}(?:बना|तैयार|بنا|تیار)|\b(?:video|reel|gif|music)\b[^.\n]{0,30}\b(?:bana ?(?:o|do|de|dein|na)|tayyar)\b/iu.test(message);
}
export function pictureIndex(kept: ReadonlyArray<{ id: string; name: string }>): string {
  if (!kept.length) return 'Nothing is attached. Files can still be made here from cards with words, colours, text and composed music.';
  return [`Pictures of this conversation that can be edited here: ${kept.length}.`, ...kept.map(one => `${one.id} "${one.name}"`), 'The attached pictures are these, in this order.'].join('\n');
}
