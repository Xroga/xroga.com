/** Whether a picture's own words name exactly the thing asked for. Used for every kind of subject; a wrong photo is
 * worse than none. */
const SMALL = /^(?:the|a|an|of|in|on|and|for|to|at)$/;
export const nameTokens = (text: string) => text.toLowerCase().normalize('NFKD').replace(/\p{M}+/gu, '').replace(/ı/g, 'i')
  .split(/[^\p{L}\p{N}]+/u).filter(token => token && !SMALL.test(token));

/** Words that turn a model name into a different product. */
const VARIANTS = new Set(['pro', 'plus', 'max', 'ultra', 'lite', 'mini', 'prime', 'fe', 'neo', 'edge', 'turbo', 'note', 'air', 'se', 'xl']);
/** Something made for a thing, such as its case or charger, is not the thing. */
const MADE_FOR = new Set(['case', 'cases', 'cover', 'covers', 'charger', 'chargers', 'cable', 'cables', 'adapter', 'adaptor', 'protector', 'pouch', 'skin', 'strap', 'replacement', 'spare']);
const same = (one: string, other: string) => one === other || one.length >= 5 && one.length === other.length && one.slice(0, -1) === other.slice(0, -1);

/** A screen capture, comparison graphic or site banner is not a photo of a thing. */
export const notAPhoto = (words: string) => /screen[ _-]?shot|wikipedia|\bvs\.?\b|versus|infographic|banner|collage|wallpaper|\blogo\b|\boffer\b|\bsale\b|discount|\bdeals?\b|\bpromo|giveaway|price[ _-]?list|coupon/i.test(words);

export function namesSubject(subject: string, words: string): boolean {
  const wanted = nameTokens(subject), have = nameTokens(words);
  if (!wanted.length || !have.length) return false;
  if (have.some(token => MADE_FOR.has(token) && !wanted.includes(token))) return false;
  if (!wanted.some(token => /\p{N}/u.test(token))) {
    // A single word must be what a short caption is about; several words must all be there.
    if (wanted.length === 1) return wanted[0]!.length >= 4 && have.length <= 5 && have.some(token => same(token, wanted[0]!));
    return wanted.every(token => have.some(other => same(token, other)));
  }
  // A model name must appear whole and in order. The maker's name in front may be left out.
  const forms = [wanted];
  if (wanted.length > 2 && !/\p{N}/u.test(wanted[0]!)) forms.push(wanted.slice(1));
  return forms.some(form => have.some((_, at) => {
    if (!form.every((token, i) => have[at + i] === token)) return false;
    const next = have[at + form.length], before = have[at - 1];
    return !(next && VARIANTS.has(next)) && !(before && VARIANTS.has(before) && !wanted.includes(before));
  }));
}
