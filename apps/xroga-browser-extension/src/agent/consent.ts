// A cookie or consent banner is in the way of nearly every first visit to a site, and clearing it is not a decision: the code does it
// by itself, without a model turn, and always the privacy-preserving way (reject or "necessary only"). Accepting is never picked here:
// when a banner offers only "Accept", it is left for the model, which sees it in the outline like any other control.

const BANNER_WORDS = /\b(?:cookies?|consent|gdpr|ccpa|your privacy|privacy (?:choices|preferences|settings)|manage preferences)\b/i;

const REJECT_NAMES = new RegExp(
  '^(?:' +
    [
      'reject(?: all)?(?: (?:non-?essential|optional|additional))?(?: cookies)?',
      'decline(?: all)?(?: (?:non-?essential|optional))?(?: cookies)?',
      'deny(?: all)?(?: cookies)?',
      'refuse(?: all)?(?: cookies)?',
      '(?:use |accept )?(?:only )?(?:necessary|essential|required|strictly necessary)(?: cookies)?(?: only)?',
      'continue without accepting',
      'opt out',
      'i do not accept',
      'only allow necessary cookies',
    ].join('|') +
    ')$',
  'i',
);

const LINE = /^\s*\[(e\d+)\]\s+(button|link)\s+"([^"]{1,80})"/;

export interface ConsentDismissal {
  ref: string;
  name: string;
}

/** The reject-type control of a cookie or consent banner in an outline, or null. */
export function consentDismissal(outline: string): ConsentDismissal | null {
  if (!outline || !BANNER_WORDS.test(outline)) return null;
  for (const raw of outline.split('\n')) {
    const m = LINE.exec(raw);
    if (!m) continue;
    const name = m[3].trim();
    // "Accept necessary cookies only" and "Use necessary cookies" reject the rest; a bare "Accept"/"Accept all" must never match.
    if (/^accept(?: all)?(?: cookies)?$/i.test(name)) continue;
    if (REJECT_NAMES.test(name)) return { ref: m[1], name };
  }
  return null;
}

// A promotional pop-up (newsletter, discount, "get our app", notifications) over a page blocks every click behind it. Clearing it is also not a decision: closing a pop-up
// is undone by reloading, and the code only does it for a MODAL dialog whose words are promotional, never for a sign-in, payment or settings dialog the task may need.
// Idea from Luculent Browser Driver's findBlocker (MIT), written fresh for this outline format.
const PROMO_WORDS = /\b(?:subscribe|newsletter|discount|\d+% off|special offer|exclusive offer|coupon|promo code|get our app|download (?:our|the) app|enable notifications|turn on notifications|join our|sign up for (?:our|updates|emails)|don'?t miss|free shipping|win a)\b/i;
const NOT_PROMO = /\b(?:sign ?in|log ?in|password|payment|card number|checkout|confirm|delete|permission|settings|are you sure)\b/i;
const CLOSE_NAMES = /^(?:close|dismiss|no,? thanks|no thank you|not now|maybe later|skip|cancel|got it|×|✕|✖|x)$/i;
const DIALOG_LINE = /\b(?:dialog|alertdialog)\b[^\n]*\bmodal\b/i;

/** The close control of a modal promotional pop-up in an outline, or null. */
export function modalDismissal(outline: string): ConsentDismissal | null {
  if (!outline || !DIALOG_LINE.test(outline)) return null;
  const lines = outline.split('\n');
  const start = lines.findIndex(l => DIALOG_LINE.test(l));
  if (start < 0) return null;
  const indent = (l: string) => /^\s*/.exec(l)![0].length;
  const base = indent(lines[start]!);
  const block: string[] = [lines[start]!];
  for (let i = start + 1; i < lines.length && (lines[i]!.trim() === '' || indent(lines[i]!) > base); i++) block.push(lines[i]!);
  const text = block.join('\n');
  if (!PROMO_WORDS.test(text) || NOT_PROMO.test(text)) return null;
  for (const raw of block) {
    const m = LINE.exec(raw);
    if (m && CLOSE_NAMES.test(m[3]!.trim())) return { ref: m[1]!, name: m[3]!.trim() };
  }
  return null;
}
