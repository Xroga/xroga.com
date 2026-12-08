/**
 * The last guard before an answer is drawn: block notation, table rows or tags that the model wrote in the wrong
 * shape are put into the right shape, so the reader never sees them raw. Real code blocks are left exactly as written.
 */
const FENCE = /^[ \t]{0,3}(`{3,}|~{3,})/;
const NAME = /^\s*(?:\*\*)?(calculator|chart)(?:\*\*)?\s*:?\s*$/i;
const INPUT = /^\s*[a-z_][a-z0-9_]{0,40}\s*\|[^|]+\|\s*[^|]*\d[^|]*(?:\|[^|]*)?$/i;
const RESULT = /^\s*=\s*[a-z_][a-z0-9_]{0,40}\s*\|[^|]+\|[^|]+(?:\|[^|]*)?$/i;
const CHART_HEAD = /^\s*(?:bar|line|donut)\s*(?:\|.*)?$/i;
const ROW = /^[ \t]*\|.*\|[ \t]*$/;
const DIVIDER = /^[ \t]*\|?(?:[ \t]*:?-{1,}:?[ \t]*\|)+(?:[ \t]*:?-*:?[ \t]*)?$/;

/** Calculator or chart lines written without a fence get one. Their notation cannot be mistaken for prose. */
function fenceLooseBlocks(lines: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const named = NAME.exec(lines[i]!)?.[1]?.toLowerCase();
    let from = named ? i + 1 : i;
    while (named && from < lines.length && !lines[from]!.trim()) from++;
    let end = from;
    if (named === 'chart') {
      if (CHART_HEAD.test(lines[end] ?? '')) { end++; while (/^\s*[^|:]{1,90}:\s*\S*\d/.test(lines[end] ?? '')) end++; }
      if (end - from < 3) end = from;
    } else {
      while (INPUT.test(lines[end] ?? '') || RESULT.test(lines[end] ?? '')) end++;
      const found = lines.slice(from, end);
      if (!found.some(line => INPUT.test(line) && !RESULT.test(line)) || !found.some(line => RESULT.test(line))) end = from;
    }
    if (end === from) { out.push(lines[i]!); continue; }
    out.push('```' + (named ?? 'calculator'), ...lines.slice(from, end).map(line => line.trim()), '```');
    i = end - 1;
  }
  return out;
}

/** Rows of a table written without its divider line get one, so they are drawn as a table. */
function completeTables(lines: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!ROW.test(lines[i]!)) { out.push(lines[i]!); continue; }
    let end = i;
    while (end < lines.length && (ROW.test(lines[end]!) || DIVIDER.test(lines[end]!))) end++;
    const table = lines.slice(i, end);
    const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').length;
    if (table.length >= 2 && !table.some(line => DIVIDER.test(line)) && cells(table[0]!) >= 2) {
      table.splice(1, 0, '|' + ' --- |'.repeat(cells(table[0]!)));
    }
    out.push(...table);
    i = end - 1;
  }
  return out;
}

/** A colour mark written in the middle of a line ("Site {green} positive") is the badge it meant, never raw braces. */
const MID_TONE = /([\p{L})\]][ \t]+)\{\s*(blue|green|orange|red|yellow|violet|teal|pink)\s*\}[ \t]*(\p{L}[\p{L}\p{M}-]{0,23})/gu;
const toneBadges = (line: string) => line.includes('{') && !line.includes('`') ? line.replace(MID_TONE, '$1{=$3 $2}') : line;

/** A line that is only a short bracketed note, such as "[chart? no]", is the writer's own working note and is never shown. A task box,
 * a number and a link are not notes. */
const NOTE = /^[ \t]*\[(?![ xX]?\]|\d)[^\]\n()[]{1,40}\][ \t]*$/;
/** A point that writes its own number inside a bullet is a numbered point, not both. */
const ownNumber = (line: string) => line.replace(/^([ 	]{0,3})[-*+][ 	]+\*\*(\d{1,3})[.)][ 	]+/, '$1$2. **');
const tidy = (lines: string[]) => completeTables(fenceLooseBlocks(lines.filter(line => !NOTE.test(line)).map(ownNumber).map(toneBadges).map(line => line.includes('<') && !line.includes('`')
  ? line.replace(/<br\s*\/?>/gi, ' ').replace(/<(b|strong)>([^<]+)<\/\1>/gi, '**$2**').replace(/<(i|em)>([^<]+)<\/\1>/gi, '*$2*')
    .replace(/<\/?(?:b|i|u|em|strong|span|p|div|sup|sub|font|mark)(?:\s[^<>]*)?>/gi, '')
  : line)));

const DRAWN = /^[ \t]{0,3}(?:`{3,}|~{3,})[ \t]*(chart|calculator|flow|cards|places|pictures|videos|stats|bars|progress|checklist|timeline)\b/;
/** What a drawn block shows. A chart's first line only says how it is drawn, so the same figures are the same chart. */
const shownKey = (lines: string[]) => {
  const kind = DRAWN.exec(lines[0]!)?.[1];
  const body = lines.slice(kind === 'chart' ? 2 : 1, -1).map(line => line.trim()).filter(Boolean).join('\n');
  return kind && body ? kind + '\n' + body : '';
};

export function repairAnswerMarkup(text: string): string {
  if (!/[|<{[]|```|~~~|^[ 	]{0,3}[-*+][ 	]+\*\*\d/m.test(text)) return text;
  const shown = new Set<string>();
  let opened = 0;
  const out: string[] = [];
  let loose: string[] = [], fence = '';
  for (const line of text.split('\n')) {
    const edge = FENCE.exec(line)?.[1];
    if (!fence && edge) { out.push(...tidy(loose)); loose = []; fence = edge; opened = out.length; out.push(line); continue; }
    if (fence) {
      out.push(line);
      if (edge && edge[0] === fence[0] && edge.length >= fence.length && line.trim() === edge) {
        fence = '';
        // The same block drawn twice is shown once.
        const key = shownKey(out.slice(opened));
        if (key && shown.has(key)) out.length = opened;
        else if (key) shown.add(key);
      }
      continue;
    }
    loose.push(line);
  }
  out.push(...tidy(loose));
  return out.join('\n');
}
