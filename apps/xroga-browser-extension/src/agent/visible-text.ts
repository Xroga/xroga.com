// Third-party text can carry characters a person cannot see but a model reads (zero-width spaces, direction overrides,
// Unicode "tag" letters): a way to hide instructions. They are removed before the text reaches the model, as GitHub's MCP
// server does (MIT; the list here is our own). Joiners (U+200C, U+200D) and direction marks stay: Urdu, Hindi, Arabic and
// emoji need them.
const HIDDEN = /[\u200B\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\u{E0000}-\u{E007F}]/gu;

export const visibleText = (text: string): string => text.replace(HIDDEN, '');
