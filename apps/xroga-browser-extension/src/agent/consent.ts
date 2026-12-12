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
