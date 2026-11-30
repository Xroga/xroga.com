/**
 * Answers are shown, copied, shared and downloaded without dashes (en dash, em dash). The sentence keeps
 * its meaning: a dash between words becomes a comma, between numbers or joined words a hyphen. Real code
 * is never changed; drawn answer blocks and text written to be copied are cleaned like prose.
 */
const CODE = /((?:^|\n)[ \t]*(?:```|~~~)[\s\S]*?(?:\n[ \t]*(?:```|~~~)[ \t]*(?=\n|$)|$)|`[^`\n]*`)/;
const DASH = /[\u2013\u2014\u2015]/;
const WRITTEN = /^\s*(?:```|~~~)[ \t]*(?:flow|stats|bars|cards|timeline|places|pictures|videos|chart|text|markdown|md)?[ \t]*(?:\n|$)/i;

function prose(text: string): string {
  return text
    .replace(/(\|[ \t]*)[\u2013\u2014\u2015](?=[ \t]*\|)/g, '$1-')
    .replace(/(^|\n)([ \t]*)[\u2013\u2014\u2015][ \t]*/g, '$1$2')
    .replace(/(\d)[ \t]*[\u2013\u2014\u2015][ \t]*(?=\d)/g, '$1-')
    .replace(/([\p{L}\p{N}])\u2013(?=[\p{L}\p{N}])/gu, '$1-')
    .replace(/(^|\n)([ \t]*(?:(?:[-*]|\d{1,3}[.)])[ \t]+)?\*\*[^*\n]*[^*\s,;:.!?]\*\*)[ \t]*[\u2013\u2014\u2015][ \t]*(?=\S)/g, '$1$2: ')
    .replace(/([,;:.!?(])[ \t]*[\u2013\u2014\u2015][ \t]*/g, '$1 ')
    .replace(/[ \t]*[\u2013\u2014\u2015]+[ \t]*(?=[,;:.!?)\n]|$)/g, '')
    .replace(/[ \t]*[\u2013\u2014\u2015]+[ \t]*/g, ', ');
}

export function withoutLongDashes(text: string): string {
  if (!DASH.test(text)) return text;
  return text.split(CODE).map((part, index) => (index % 2 && !WRITTEN.test(part) ? part : prose(part))).join('');
}
