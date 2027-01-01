/**
 * Pictures, sound and video inside a built app. The app's files are text, so the model never writes media: it lists what
 * it wants in `xroga-assets.json`, in the words chat uses for the same work, and the person's own browser makes each file
 * with the Workspace's media engine and puts it in as a module kept whole, as attached 3D models are.
 */
import type { BuildFiles } from './loop';

export const ASSET_LIST = 'xroga-assets.json';
/** Every place a build is saved or published accepts files up to 400,000 characters. */
export const PIECE = 380_000;
/** One file, and all of them: more would crowd the person's other builds out of the browser's storage. */
export const MOST_PIECES = 4;
const TOGETHER = 2_600_000;

export interface AssetWish { key: string; name: string; request: Record<string, unknown> }
export interface AssetPlace { path: string; page: boolean }
export interface MadeAsset { bytes: Uint8Array; type: string; name: string; width?: number; height?: number; seconds?: number }
export type MakeAssets = (wishes: AssetWish[], signal?: AbortSignal, onMaking?: (name: string) => void) => Promise<Map<string, MadeAsset | string>>;

export const assetKey = (name: string) => name.replace(/\.\w{2,5}$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'media';

/** What the list asks for, or why it cannot be read. */
export function readAssetList(text: string): { wishes: AssetWish[]; problems: string[] } {
  let value: unknown;
  try { value = JSON.parse(text); } catch (error) { return { wishes: [], problems: [`${ASSET_LIST} is not valid JSON: ${error instanceof Error ? error.message : 'it could not be read'}.`] }; }
  const list = Array.isArray(value) ? value : (value as { requests?: unknown } | null)?.requests;
  if (!Array.isArray(list)) return { wishes: [], problems: [`${ASSET_LIST} must hold {"requests":[...]}.`] };
  const wishes: AssetWish[] = [], problems: string[] = [];
  for (const item of list) {
    const request = item as Record<string, unknown> | null, name = typeof request?.name === 'string' ? request.name.trim() : '';
    if (!request || !name) { problems.push(`Every entry of ${ASSET_LIST} needs a "name", such as "hero.png".`); continue; }
    const key = assetKey(name);
    if (wishes.some((one) => one.key === key)) problems.push(`Two entries of ${ASSET_LIST} are called “${key}”. Give each its own name.`);
    else wishes.push({ key, name, request });
  }
  return { wishes, problems };
}

/** Where the code looks for each asset, from its imports and script tags. */
export function assetPlaces(files: BuildFiles): Map<string, AssetPlace[]> {
  const found = new Map<string, AssetPlace[]>();
  for (const [from, body] of Object.entries(files)) {
    if (!/\.(?:[cm]?[jt]sx?|html?|vue|svelte|astro)$/i.test(from) || !body.includes('xroga-asset-') || /(?:^|\/)xroga-asset-/.test(from)) continue;
    const add = (spec: string, key: string, page: boolean) => {
      const parts = spec.startsWith('@/') ? ['src'] : spec.startsWith('/') ? [] : from.split('/').slice(0, -1);
      for (const step of spec.replace(/^@\/|^\//, '').split('/')) { if (step === '..') parts.pop(); else if (step !== '.') parts.push(step); }
      const path = parts.join('/').replace(/\.js$/, '') + '.js', places = found.get(key) ?? [];
      if (!places.some((one) => one.path === path)) places.push({ path, page });
      found.set(key, places);
    };
    for (const [, spec, key] of body.matchAll(/<script\b[^>]*\ssrc\s*=\s*["']([^"']*?xroga-asset-([a-z0-9-]+?)\.js)["']/gi)) add(spec!, key!, true);
    for (const [, spec, key] of body.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["']((?:\.{1,2}\/|@\/|\/)[^"'\s]*?xroga-asset-([a-z0-9-]+?))(?:\.js)?["']/g)) add(spec!, key!, false);
  }
  return found;
}

const print = (value: string) => { let a = 2166136261, b = 5381; for (let i = 0; i < value.length; i += 1) { const code = value.charCodeAt(i); a = Math.imul(a ^ code, 16777619); b = (Math.imul(b, 33) + code) | 0; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
/** Earlier entries of the list this one is made from. */
const uses = (wish: AssetWish, all: readonly AssetWish[]) => { const named = [...JSON.stringify(wish.request).matchAll(/"@([^"]+)"/g)].map(([, name]) => assetKey(name!)); return all.filter((one) => one !== wish && named.includes(one.key)); };
function markOf(wish: AssetWish, all: readonly AssetWish[], met: readonly AssetWish[] = []): string {
  return print(JSON.stringify(wish.request) + uses(wish, all).filter((one) => !met.includes(one)).map((one) => markOf(one, all, [...met, wish])).join());
}

function base64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 32_766) text += btoa(String.fromCharCode(...bytes.subarray(i, i + 32_766)));
  return text;
}
const quote = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

/** One asset as files of the app: a module for code that imports it, a plain script for a page that links it. */
export function assetFiles(key: string, made: MadeAsset, place: AssetPlace, mark: string): BuildFiles {
  const packed = base64(made.bytes), pieces = Array.from({ length: Math.max(1, Math.ceil(packed.length / PIECE)) }, (_, i) => packed.slice(i * PIECE, (i + 1) * PIECE));
  const kind = made.type.split('/')[0] === 'image' ? 'Picture' : made.type.startsWith('video/') ? 'Video' : 'Sound';
  const facts = [made.width && made.height ? `${made.width}x${made.height}` : '', made.seconds ? `${Math.round(made.seconds * 10) / 10} seconds` : ''].filter(Boolean).join(', ');
  const head = `// ${kind} ${quote(made.name)}${facts ? ` (${facts})` : ''}, mark ${mark}. Put in by Xroga and kept whole: ${place.page ? `the page shows it in every element with data-asset="${key}"` : 'its default export is the address for src'}. To change it, change its entry in ${ASSET_LIST}, never this file.\n`;
  const stem = place.path.slice(0, -3), piece = (i: number) => `${stem}_${i + 2}.js`, rest = pieces.slice(1), short = stem.split('/').pop()!;
  // A browser plays a long sound or video from a file address, not from a written-out one.
  const address = kind === 'Picture' ? `"data:${made.type};base64," + packed`
    : `typeof document === "undefined" ? "" : URL.createObjectURL(new Blob([Uint8Array.from(atob(packed), function (c) { return c.charCodeAt(0); })], { type: ${quote(made.type)} }))`;
  if (!place.page) return {
    [place.path]: `${head}${rest.map((_, i) => `import piece${i + 2} from './${short}_${i + 2}.js';\n`).join('')}const packed = "${pieces[0]}"${rest.map((_, i) => ` + piece${i + 2}`).join('')};\nconst url = ${address};\nexport default url;\n`,
    ...Object.fromEntries(rest.map((body, i) => [piece(i), `// ${kind} ${quote(made.name)}, piece ${i + 2}. Put in by Xroga and kept whole: never rewrite it.\nexport default "${body}";\n`])),
  };
  return {
    [place.path]: `${head}(function () {
  var parts = window.xrogaAssetParts || {}, packed = "${pieces[0]}"${rest.map((_, i) => ` + parts["${key}-${i + 2}"]`).join('')};
  var url = ${address};
  (window.xrogaAssets = window.xrogaAssets || {})["${key}"] = url;
  function show() {
    document.querySelectorAll('[data-asset="${key}"]').forEach(function (e) {
      if (/^(IMG|VIDEO|AUDIO|SOURCE)$/.test(e.tagName)) { e.src = url; if (e.tagName === 'SOURCE' && e.parentNode.load) e.parentNode.load(); }
      else if (/^(LINK|A)$/.test(e.tagName)) e.href = url;
      else e.style.backgroundImage = 'url("' + url + '")';
    });
  }
  show();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show);
})();
`,
    ...Object.fromEntries(rest.map((body, i) => [piece(i), `// ${kind} ${quote(made.name)}, piece ${i + 2}. Put in by Xroga and kept whole: never rewrite it.\n(window.xrogaAssetParts = window.xrogaAssetParts || {})["${key}-${i + 2}"] = "${body}";\n`])),
  };
}

const isPart = (path: string, main: string) => path.startsWith(main.slice(0, -3) + '_') && /^\d+\.js$/.test(path.slice(main.length - 2));

/**
 * The build with every asset its code asks for. Only what is new or was changed in the list is made again. What cannot
 * be made is a plain sentence for the repair step, which then corrects the entry or does without it.
 */
export async function withAssets(files: BuildFiles, make: MakeAssets, signal?: AbortSignal, onMaking?: (name: string) => void): Promise<{ files: BuildFiles; failures: string[] }> {
  const places = assetPlaces(files), list = files[ASSET_LIST];
  if (!places.size) return { files, failures: [] };
  const { wishes, problems } = list === undefined ? { wishes: [], problems: [] } : readAssetList(list), failures = [...problems];
  let out = files;
  const due: AssetWish[] = [];
  for (const [key, spots] of places) {
    const wish = wishes.find((one) => one.key === key);
    if (!wish) {
      // One that is in the app already stays, also when its entry was dropped.
      if (!problems.length && spots.some((spot) => files[spot.path] === undefined)) failures.push(`The code uses xroga-asset-${key}.js, but ${ASSET_LIST} has no entry named “${key}”. Add one, or take the use out.`);
      continue;
    }
    const mark = markOf(wish, wishes);
    if (spots.some((spot) => !files[spot.path]?.slice(0, 600).includes(`, mark ${mark}.`))) due.push(wish);
  }
  if (!due.length) return { files, failures };
  // What a due one is made from is made with it, in the order of the list.
  const needed = new Set(due);
  for (const one of needed) for (const source of uses(one, wishes)) needed.add(source);
  const made = await make(wishes.filter((one) => needed.has(one)), signal, onMaking);
  for (const wish of due) {
    const one = made.get(wish.key), room = PIECE * MOST_PIECES / 4 * 3;
    if (!one || typeof one === 'string') { failures.push(`“${wish.name}” of ${ASSET_LIST} was not made: ${one || 'nothing came back'}. ${/download was declined/.test(String(one)) ? 'Do without it: take its entry and its use out. Do not draw a stand-in, and do not call anything else a picture or photo.' : 'Correct the entry, or do without it.'}`); continue; }
    if (one.bytes.length > room) { failures.push(`“${wish.name}” is ${(one.bytes.length / 1e6).toFixed(1)} MB; an app holds media files up to ${(room / 1e6).toFixed(1)} MB. Make it shorter or smaller (for a video a size such as [854,480] and fewer seconds).`); continue; }
    for (const spot of places.get(wish.key)!) {
      const kept = Object.fromEntries(Object.entries(out).filter(([path]) => !isPart(path, spot.path))), parts = assetFiles(wish.key, one, spot, markOf(wish, wishes));
      out = { ...kept, ...parts };
      if (!spot.page) continue;
      // A page loads the pieces before the file that joins them.
      const file = spot.path.split('/').pop()!, more = Object.keys(parts).length - 1, stem = file.slice(0, -3);
      const tag = new RegExp(`(?:<script\\b[^>]*\\ssrc\\s*=\\s*["'][^"']*?${stem}_\\d\\.js["'][^>]*>\\s*</script>\\s*)*(<script\\b[^>]*\\ssrc\\s*=\\s*["'])([^"']*?)${stem}\\.js(["'][^>]*>\\s*</script>)`, 'gi');
      out = Object.fromEntries(Object.entries(out).map(([path, body]) => [path, /\.html?$/i.test(path) ? body.replace(tag, (_all, open: string, folder: string, close: string) => Array.from({ length: more }, (_, i) => `${open}${folder}${stem}_${i + 2}.js${close}\n`).join('') + `${open}${folder}${file}${close}`) : body]));
    }
  }
  const total = Object.entries(out).reduce((sum, [path, body]) => sum + (/(?:^|\/)xroga-asset-/.test(path) ? body.length : 0), 0);
  if (total > TOGETHER) failures.push(`The media of this app come to ${(total / 1.34e6).toFixed(1)} MB together; ${(TOGETHER / 1.34e6).toFixed(1)} MB fit. Use fewer or smaller files.`);
  return { files: out, failures };
}

export interface PlaceableCard { name: string; type: string; videoId?: string; pictureId?: string; seconds?: number }
const MEDIA = String.raw`(?:photos?|photographs?|pictures?|images?|logos?|illustrations?|artworks?|hero (?:shot|visual)|product shots?|posters?|mascots?)`, FILM = String.raw`(?:videos?|clips?|films?|reels?|trailers?|soundtracks?|(?:background )?music|jingles?|subtitles?|captions?|voice-?overs?|narrations?)`;
const VERB = String.raw`\b(?:add|put|place|use|insert|include|make|create|generate|design|draw|give|show|replace|swap|change|with|need|want|embed)\b`;
const PICTURES = new RegExp(`${VERB}[^.\\n]{0,80}\\b${MEDIA}\\b`, 'i'), FILMS = new RegExp(`${VERB}[^.\\n]{0,80}\\b${FILM}\\b`, 'i');
const OTHER_PICTURES = /तस्वीर|फोटो|चित्र|लोगो|تصویر|فوٹو|لوگو|صور[ةه]|شعار|图片|照片|标志|imagen|imágenes|bild(?:er)?\b|foto|logotipo|\btasveer\b/iu, OTHER_FILMS = /वीडियो|संगीत|आवाज़|ویڈیو|موسیقی|آواز|فيديو|موسيقى|视频|音乐|\bmúsica\b|\bmusik\b/iu;
const film = (request: string) => FILMS.test(request) || OTHER_FILMS.test(request), picture = (request: string) => PICTURES.test(request) || OTHER_PICTURES.test(request);

const PLACEABLE = 'Files of this chat that can be put into the app itself through ';
/**
 * The person's own files, and those made in this chat, that a build can put into the app, newest last. Said only when the
 * request came with files or speaks of pictures, sound or video.
 */
export function placeable(cards: readonly PlaceableCard[], request: string, now: readonly PlaceableCard[] = []): string {
  const seen = new Map<string, string>();
  for (const card of [...cards, ...now]) {
    const id = card.pictureId ?? card.videoId;
    if (!id) continue;
    seen.delete(id);
    seen.set(id, `${id} “${card.name}”${card.seconds ? `, ${Math.round(card.seconds)} seconds` : ''}`);
  }
  return seen.size && (now.some((card) => card.pictureId ?? card.videoId) || film(request) || picture(request)) ? `${PLACEABLE}${ASSET_LIST} (see the guidance on media): ${[...seen.values()].slice(-40).join('; ')}.` : '';
}

export const MEDIA_SKILL = 'media-in-the-app', EDIT_SKILL = 'video-and-sound-in-the-app';
/** The guidance a build request needs for media, from its words, the app it changes and what came with it. A request without any carries none of it. */
export function mediaSkills(request: string, base: BuildFiles | undefined, material = ''): string[] {
  const line = material.slice(Math.max(0, material.indexOf(PLACEABLE))).split('\n')[0]!, own = line.startsWith(PLACEABLE);
  if (film(request) || (own && /\bV\d+ “/.test(line))) return [MEDIA_SKILL, EDIT_SKILL];
  return own || picture(request) || base?.[ASSET_LIST] !== undefined ? [MEDIA_SKILL] : [];
}
