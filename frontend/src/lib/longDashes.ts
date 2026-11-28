/**
 * Answers are shown, copied and shared without long dashes. The sentence keeps its meaning: a dash
 * between words becomes a comma, between numbers a hyphen. Code is never changed.
 */
const CODE = /((?:^|\n)[ \t]*(?:```|~~~)[\s\S]*?(?:\n[ \t]*(?:```|~~~)[ \t]*(?=\n|$)|$)|`[^`\n]*`)/;
const DASH = /[\u2014\u2015]/;

function prose(text: string): string {
  return text
    .replace(/(\|[ \t]*)[\u2014\u2015](?=[ \t]*\|)/g, '$1-')
    .replace(/(^|\n)([ \t]*)[\u2014\u2015][ \t]*/g, '$1$2')
    .replace(/(\d)[ \t]*[\u2014\u2015][ \t]*(?=\d)/g, '$1-')
    .replace(/([,;:.!?(])[ \t]*[\u2014\u2015][ \t]*/g, '$1 ')
    .replace(/[ \t]*[\u2014\u2015]+[ \t]*(?=[,;:.!?)\n]|$)/g, '')
    .replace(/[ \t]*[\u2014\u2015]+[ \t]*/g, ', ');
}

export function withoutLongDashes(text: string): string {
  if (!DASH.test(text)) return text;
  return text.split(CODE).map((part, index) => (index % 2 ? part : prose(part))).join('');
}
