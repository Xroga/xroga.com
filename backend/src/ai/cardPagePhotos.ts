/**
 * A card that links to its own seller or official page, and still has no photo, shows that page's own cover photo. When the card
 * has no such page, or that page has no photo, any other page the search found for exactly that item (a review, a news article, a
 * retailer) is read the same way, so a photo is taken from wherever it can be found.
 * The page is read with the same credential-free fetcher as every other picture, with a fresh time budget of its
 * own, so slow lookups earlier in the answer never use it up. A page that cannot be read, or offers no photo that
 * names the item, changes nothing; no photo is better than a wrong one.
 */
import { namedPagePicture, pagePicturesOn, type AnswerPicture, type PageFetch, type PagePicture } from './answerPictures.js';
import { linkedPages } from './pageOffers.js';
import { notAPhoto } from './pictureMatch.js';

const READ_MS = 5_000, MAX_CARDS = 8, OTHER_PAGES = 3;
const CARDS = /(^|\n)([ \t]{0,8})```cards[^\n]*\n([\s\S]*?)\n[ \t]{0,8}```/g;
const cleanName = (line: string) => line.replace(/^#+\s*/, '').split('|')[0]!.replace(/\{[^}]*\}|\*\*|\[\d{1,3}\]/g, '').trim().slice(0, 80);

/** The page's cover picture when its own file name is a photo, else a picture whose words name the item. */
function pageCoverPicture(item: string, shown: readonly PagePicture[]): PagePicture | undefined {
  const file = (picture: PagePicture) => { try { return decodeURIComponent(new URL(picture.url).pathname.split('/').pop() ?? ''); } catch { return ''; } };
  return shown.find(picture => picture.about.startsWith('Cover picture:') && !notAPhoto(file(picture))) ?? namedPagePicture(item, shown);
}

export async function addCardPagePhotos(answer: string, pictures: readonly AnswerPicture[], read: PageFetch, signal?: AbortSignal,
  keep: (found: AnswerPicture[]) => Promise<AnswerPicture[]> = async found => found,
  more: (item: string) => readonly string[] = () => []): Promise<{ answer: string; pictures: AnswerPicture[] }> {
  // Only cards with no photo yet look at their own page.
  const bare = new Set<string>();
  for (const match of answer.matchAll(CARDS)) {
    let item = '', has = false;
    const done = () => { if (item && !has) bare.add(item); };
    for (const line of match[3]!.split('\n').map(text => text.trim())) {
      if (line.startsWith('#')) { done(); item = cleanName(line); has = false; }
      else if (/^@\s*pic-\d{1,3}\b/i.test(line)) has = true;
    }
    done();
  }
  const own = linkedPages(answer).filter(page => bare.has(page.item));
  const seen = new Set(own.map(page => page.url));
  const others = [...bare].flatMap(item => more(item).slice(0, OTHER_PAGES).filter(url => !seen.has(url)).map(url => ({ item, url })));
  const wanted = [...own, ...others];
  if (!wanted.length) return { answer, pictures: [...pictures] };
  const limit = AbortSignal.any([AbortSignal.timeout(READ_MS), ...(signal ? [signal] : [])]);
  const taken = new Set(pictures.map(picture => picture.url));
  const found = new Map<string, PagePicture>();
  await Promise.all(wanted.slice(0, MAX_CARDS * 4).map(async ({ item, url }) => {
    if (found.has(item)) return;
    const picture = pageCoverPicture(item, await pagePicturesOn(url, read, limit));
    if (picture && !found.has(item)) found.set(item, picture);
  }));
  // Each photo is shown once, and only photos that pass the same check as the others.
  const unique: Array<[string, PagePicture]> = [];
  for (const [item, picture] of found) if (!taken.has(picture.url)) { taken.add(picture.url); unique.push([item, picture]); }
  const added = await keep(unique.map(([, picture], i) => ({ ...picture, id: 'pic-' + (pictures.length + i + 1) })));
  const ids = new Map<string, string>();
  unique.forEach(([item, picture], i) => { const hit = added.find(candidate => candidate.url === picture.url); if (hit) ids.set(item, hit.id); void i; });
  if (!ids.size) return { answer, pictures: [...pictures] };
  const rewritten = answer.replace(CARDS, (_whole, lead: string, indent: string, body: string) => {
    const out = body.split('\n').flatMap(line => {
      const head = line.trim();
      return head.startsWith('#') && ids.has(cleanName(head)) ? [line, `${indent}@ ${ids.get(cleanName(head))}`] : [line];
    });
    return `${lead}${indent}\`\`\`cards\n${out.join('\n')}\n${indent}\`\`\``;
  });
  return { answer: rewritten, pictures: [...pictures, ...added] };
}
