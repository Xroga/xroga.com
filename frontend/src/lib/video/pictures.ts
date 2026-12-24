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

/** The words of a request to change a picture. Without one, no editing instructions travel with it. */
export function wantsPictureEdit(message: string): boolean {
  return /\b(?:edit|crop|resiz\w*|cut ?out|background|bg|transparent|blur\w*|hide|censor\w*|watermark|logo|caption|write|add|put|place|remove|erase|convert|compress\w*|png|jpe?g|webp|gif|mp4|video|slideshow|square|portrait|landscape|vertical|\d+:\d+|\d+ ?[x×] ?\d+|outlines?|line ?art|sketch|colou?ring|merge|combine|collage|rotate|flip|bigger|smaller)\b|बैकग्राउंड|हटा|क्रॉप|काट|धुंधला|بیک ?گراؤنڈ|ہٹا|کراپ|خلفية|قص|背景|裁剪|抠图|fondo|recort|fond|détour|hintergrund|zuschneid/iu.test(message);
}
export function pictureIndex(kept: ReadonlyArray<{ id: string; name: string }>): string {
  return [`Pictures of this conversation that can be edited here: ${kept.length}.`, ...kept.map(one => `${one.id} "${one.name}"`), 'The attached pictures are these, in this order.'].join('\n');
}
