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
  return /\b(?:edit|crop|resiz\w*|cut ?out|background|bg|transparent|blur\w*|hide|censor\w*|watermark|logo|caption|write|add|put|place|remove|erase|convert|compress\w*|png|jpe?g|webp|gif|mp4|video|slideshow|square|portrait|landscape|vertical|\d+:\d+|\d+ ?[x×] ?\d+|outlines?|line ?art|sketch|colou?ring|merge|combine|collage|rotate|flip|bigger|smaller|bright\w*|dark\w*|contrast|sharp\w*|enhance\w*|improve|denoise|warmer|cooler|sepia|black and white|gr[ae]y ?scale|scan\w*|straighten\w*|flatten|cartoon|painting|filter|retouch\w*|clean ?up|panorama|stitch|join|animate|poster|thumbnail|banner|mask|edges)\b|बैकग्राउंड|हटा|क्रॉप|काट|धुंधला|بیک ?گراؤنڈ|ہٹا|کراپ|خلفية|قص|背景|裁剪|抠图|fondo|recort|fond|détour|hintergrund|zuschneid/iu.test(message);
}
const THING = String.raw`(?:posters?|logos?|flyers?|flier|brochure cover|banners?|thumbnails?|(?:business|greeting|birthday|wedding|visiting|gift|invitation|quote|thank ?you)[ -]cards?|invitations?|invites?|menus? card|album cover|book cover|cover (?:art|image|photo)|stickers?|labels?|icons?|wallpapers?|illustrations?|drawings?|paintings?|artworks?|pictures?|photos?|photographs?|portraits?|images?|infographics?|mock-?ups?|product (?:shots?|renders?|photos?)|renders?|qr(?:[ -]?codes?)?|bar-?codes?|voice-?overs?|narrations?|audio(?:books?| files?| clips?)?|social (?:media )?(?:posts?|graphics?)|instagram (?:posts?|stor(?:y|ies)))`;
const FOR_CODE = String.raw`(?:app|apps|site|website|web ?page|landing|page|component|generator|maker|editor|scanner|reader|tool|api|library|script|function|gallery|viewer|platform|dashboard|game|button)`;
const MAKES = new RegExp(String.raw`\b(?:make|create|generate|design|draw|produce|render|paint|illustrate|give me|i (?:need|want))\b(?:(?!\b${FOR_CODE}\b)[^.\n]){0,60}?\b${THING}\b(?!\s+(?:\w+\s+)?${FOR_CODE}\b)`, 'i');
const SPEAKS = /\b(?:read (?:this|it|the following|that)?[^.\n]{0,30}(?:aloud|out loud)|text[ -]to[ -]speech|turn (?:this|it|the text)[^.\n]{0,30}(?:speech|audio)|say (?:this|it) (?:aloud|as audio))\b/i;
const OTHERS = /(?:पोस्टर|लोगो|बैनर|तस्वीर|चित्र|फोटो|कार्ड|क्यूआर|आवाज़|پوسٹر|لوگو|تصویر|بینر|کارڈ|آواز)[^।.\n]{0,40}(?:बना|तैयार|بنا|تیار)|(?:صمم|أنشئ|ارسم|اصنع)[^.\n]{0,40}(?:ملصق|شعار|صورة|بطاقة|رمز)|\b(?:crea|cr[ée]e[rz]?|dise[ñn]a|diseñar|haz|dessine|erstelle?|entwirf|gestalte|crie|faça|desenhe)\b[^.\n]{0,40}\b(?:p[óo]ster|cartel|logo(?:tipo)?|imagen|image|affiche|bild|plakat|cartaz|imagem|qr|visitenkarte|tarjeta|carte)\b|\b(?:poster|logo|photo|tasveer|banner|qr)\b[^.\n]{0,30}\b(?:bana ?(?:o|do|de|dein|na)|tayyar)\b|(?:制作|生成|设计|画|做)[^。\n]{0,20}(?:海报|标志|图片|二维码|名片|横幅)/iu;
/** Asked for a poster, logo, picture, code or spoken text. A page or app that contains such a thing is not this. */
export const wantsNewDesign = (message: string): boolean => MAKES.test(message) || SPEAKS.test(message) || OTHERS.test(message);
/** A question about what a square of dots, or a row of bars, says. */
export const wantsCodeRead = (message: string): boolean => /\bqr\b|bar-?code|data ?matrix|\bscan\b|\bdecode\b|क्यूआर|کیو ?آر|二维码|رمز/iu.test(message);

// A video for a website is a video; a website with videos, or a video player, is something to build.
const FILMS = new RegExp(String.raw`\b(?:make|create|generate|produce|compose|record|render)\b(?:(?!\b${FOR_CODE}\b)[^.\n]){0,80}?\b(?:videos?|reels?|gifs?|clips?|slideshows?|intros?|outros?|trailers?|teasers?|title cards?|background music|jingles?|beats?|tunes?|quote cards?|poster images?)\b(?!\s+(?:\w+\s+)?(?:${FOR_CODE}|player|downloader|recorder|call(?:ing)?|chat))`, 'i');
/** Names a program of the person's own, or their computer: with that computer connected, the work is done there. */
export const namesOwnComputer = (message: string): boolean => /\b(?:blender|photoshop|illustrator|premiere|after effects|lightroom|davinci|da vinci|gimp|inkscape|krita|audacity|obs|capcut|ffmpeg|final cut|imovie|garageband|cinema 4d|maya|houdini|unreal|unity|autocad|freecad|fusion 360|(?:on|with|using|from) (?:my|this) (?:own )?(?:pc|computer|laptop|desktop|mac|machine|graphics card|gpu|webcam|camera|microphone|usb))\b/i.test(message);
/** Speaks of what was built in this chat. */
export const aboutBuild = (message: string): boolean => /\b(?:my|this|the|our|its?)\b[^.\n]{0,30}\b(?:app|site|website|web ?page|page|store|shop|game|dashboard|product|project|build|tool)\b|वेबसाइट|ऐप|ویب سائٹ|ایپ/iu.test(message);

/** Asked to make a clip, title or tune with nothing attached. Building a page or app about videos is not this. */
export function wantsNewMedia(message: string): boolean {
  if (wantsNewDesign(message)) return true;
  if (/\b(?:script|prompt|idea|ideas|how (?:to|do|can)|code|react|html|css|remotion|downloader|component)\b/i.test(message)) return false;
  return FILMS.test(message)
    || /(?:वीडियो|म्यूजिक|संगीत|ویڈیو|موسیقی)[^।.\n]{0,40}(?:बना|तैयार|بنا|تیار)|\b(?:video|reel|gif|music)\b[^.\n]{0,30}\b(?:bana ?(?:o|do|de|dein|na)|tayyar)\b/iu.test(message);
}
export function pictureIndex(kept: ReadonlyArray<{ id: string; name: string }>): string {
  if (!kept.length) return 'Nothing is attached. Files can still be made here: designs, pictures, codes, spoken text, and videos from cards with words, colours, text and composed music.';
  return [`Pictures of this conversation that can be edited here: ${kept.length}.`, ...kept.map(one => `${one.id} "${one.name}"`), 'The attached pictures are these, in this order.'].join('\n');
}
