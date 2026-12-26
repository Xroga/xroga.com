/** Lets the answer show the counted result of a test between versions instead of a model's own arithmetic. Added only to such a question. */
const TEST = /\ba\s*\/\s*b\b|\bab[\s-]?test|\bsplit[\s-]?test|\b(?:variants?|versions?|control)\b[^\n]{0,160}\b(?:conver\w+|visitors?|clicks?|sign[\s-]?ups?|opens?|sales|orders)\b/iu;
const RULE = `COMPARING VERSIONS OF A TEST
When the person gives counts for two or more versions (people who saw each and people who did the wanted thing), write them in one fenced block with the language abtest, one line for each version, the present or control version first: name | people | did it. Whole numbers only, exactly as given; work a count out from a rate only when both people and rate are given, and say so. Xroga works out the rates, the range, the chance and whether there is a winner, and shows it. Do not work out significance, chances or a winner yourself and do not guess what the block will say: point to it, then give what holds either way, such as deciding the length before the start, reading the result once at the end, full weeks, and one change at a time. Without counts write no block.
\`\`\`abtest
Present page | 1200 | 48
New page | 1180 | 71
\`\`\``;
export const experimentGuidance = (prompt: string): string => (TEST.test(prompt.slice(0, 8_000)) && (prompt.match(/\d[\d,.]*/g)?.length ?? 0) >= 4 ? RULE : '');
