/**
 * The shared answer blocks. The model writes plain lines inside a fenced block and the Workspace draws them.
 * Anything that cannot be drawn truthfully returns undefined, so the reader sees the written text instead.
 */
export interface StatItem { label: string; value: string; note: string }
export interface BarItem extends StatItem { share: number }
export interface CardItem { title: string; tag: string; figure: string; text: string[]; points: string[] }
export interface TimelineItem { when: string; title: string; detail: string }
export type AnswerBlock =
  | { kind: 'stats'; items: StatItem[] }
  | { kind: 'bars'; items: BarItem[] }
  | { kind: 'cards'; cards: CardItem[] }
  | { kind: 'timeline'; items: TimelineItem[] };

const plain = (text: string) => text.replace(/\*\*/g, '').trim();
const bullet = /^\s*(?:[-*•]|\d{1,3}[.)])\s+/u;
const lines = (code: string) => code.split(/\r?\n/).map(line => line.replace(bullet, '').trim()).filter(Boolean);
/** "First: rest", where a colon inside a time such as 6:00 does not split. */
const labelled = (line: string) => /^(.{1,90}?):\s+(.+)$/u.exec(line);
const piped = (text: string): [string, string] => {
  const at = text.indexOf('|');
  return at < 0 ? [plain(text), ''] : [plain(text.slice(0, at)), plain(text.slice(at + 1))];
};

/** One non-negative number written with optional currency words, or undefined. */
export function blockAmount(value: string): number | undefined {
  // "/month" and "per month" describe the amount; they are not a second number.
  const numbers = value.match(/\d+(?:,\d+)*(?:\.\d+)?/g);
  if (numbers?.length !== 1 || /(?:^|\s|[^\p{L}\p{N}])[-−]\s?\d/u.test(value)) return;
  const amount = Number(numbers[0]!.replace(/,/g, ''));
  return Number.isFinite(amount) ? amount : undefined;
}

/** The scale word or percent sign after a number. Bars share one axis, so these must match. */
const scale = (value: string) => /\d\s?(%|[kmb]\b|thousand|million|billion|lakh|crore)/iu.exec(value)?.[1]?.toLowerCase() ?? '';

function stats(code: string): StatItem[] | undefined {
  const items: StatItem[] = [];
  for (const line of lines(code)) {
    const match = labelled(line);
    if (!match) return;
    const [value, note] = piped(match[2]!);
    items.push({ label: plain(match[1]!), value, note });
  }
  return items.length ? items : undefined;
}

function bars(code: string): BarItem[] | undefined {
  const items = stats(code);
  if (!items || items.length < 2 || new Set(items.map(item => scale(item.value))).size > 1) return;
  const amounts = items.map(item => blockAmount(item.value));
  if (amounts.some(amount => amount === undefined)) return;
  const largest = Math.max(...amounts as number[]);
  if (largest <= 0) return;
  return items.map((item, i) => ({ ...item, share: amounts[i]! / largest }));
}

function cards(code: string): CardItem[] | undefined {
  const found: CardItem[] = [];
  for (const raw of code.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^-{3,}$/.test(line)) continue;
    if (line.startsWith('#')) {
      const [title, tag] = piped(line.replace(/^#+\s*/, ''));
      found.push({ title, tag, figure: '', text: [], points: [] });
      continue;
    }
    const card = found[found.length - 1];
    if (!card) return;
    if (line.startsWith('=')) card.figure = plain(line.slice(1));
    else if (bullet.test(line)) card.points.push(plain(line.replace(bullet, '')));
    else card.text.push(plain(line));
  }
  return found.length ? found : undefined;
}

function timeline(code: string): TimelineItem[] | undefined {
  const items: TimelineItem[] = [];
  for (const line of lines(code)) {
    const match = labelled(line);
    if (!match) return;
    const [title, detail] = piped(match[2]!);
    items.push({ when: plain(match[1]!), title, detail });
  }
  return items.length ? items : undefined;
}

export function answerBlock(language: string | undefined, code: string): AnswerBlock | undefined {
  const kind = language?.toLowerCase();
  if (kind === 'stats') { const items = stats(code); return items && { kind, items }; }
  if (kind === 'bars') { const items = bars(code); return items && { kind, items }; }
  if (kind === 'cards') { const found = cards(code); return found && { kind, cards: found }; }
  if (kind === 'timeline') { const items = timeline(code); return items && { kind, items }; }
}
