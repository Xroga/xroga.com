/**
 * Courses and quizzes: when something is learned, how far a learner is, what comes next, when to look at it again, and
 * marks a teacher can trust. Studied in Batch 7 (Kolibri); the code is Xroga's own.
 */
import { addDays } from './dates.js';

export interface Attempt { question: string; right: boolean; hint?: boolean; at?: string }
/**
 * Whether an exercise is mastered: `right` of the last `of` answers were right without a hint. Only the first try at a
 * question counts, so pressing every choice does not help.
 */
export function mastery(attempts: readonly Attempt[], rule: { right: number; of: number } = { right: 4, of: 5 }): { mastered: boolean; score: number; needed: number; last: boolean[] } {
  if (!(rule.right > 0 && rule.right <= rule.of)) throw new Error('The rule needs a number of right answers that is not above the number asked.');
  const first: Attempt[] = [];
  let before = '';
  for (const attempt of attempts) { if (attempt.question !== before) first.push(attempt); before = attempt.question; }
  const results = first.map((attempt) => attempt.right && !attempt.hint);
  const mastered = results.some((_, end) => results.slice(Math.max(0, end + 1 - rule.of), end + 1).filter(Boolean).length >= rule.right);
  const last = results.slice(-rule.of);
  // What is still wanted: the fewest right answers in a row after which the rule holds.
  let needed = 0;
  if (!mastered) for (needed = 1; needed < rule.right && [...results, ...Array<boolean>(needed).fill(true)].slice(-rule.of).filter(Boolean).length < rule.right; needed += 1);
  return { mastered, score: Math.min(1, last.filter(Boolean).length / rule.right), needed, last };
}

export interface Lesson { id: string; title?: string; parent?: string; needs?: readonly string[]; weight?: number; optional?: boolean }
/** How far a learner is in each part and in all, what is open and what is next. `done` is from 0 to 1 for each lesson. Optional lessons are not counted. */
export function courseProgress(lessons: readonly Lesson[], done: Readonly<Record<string, number>>) {
  const byId = new Map(lessons.map((lesson) => [lesson.id, lesson])), children = new Map<string, Lesson[]>();
  for (const lesson of lessons) if (lesson.parent) { if (!byId.has(lesson.parent)) throw new Error(`“${lesson.id}” belongs to “${lesson.parent}”, which is not in the course.`); children.set(lesson.parent, [...(children.get(lesson.parent) ?? []), lesson]); }
  const part = new Map<string, { done: number; weight: number }>(), path = new Set<string>();
  const read = (lesson: Lesson): { done: number; weight: number } => {
    const known = part.get(lesson.id);
    if (known) return known;
    if (path.has(lesson.id)) throw new Error(`“${lesson.id}” is part of itself.`);
    path.add(lesson.id);
    const inside = children.get(lesson.id)?.filter((child) => !child.optional).map(read), weight = inside ? inside.reduce((sum, one) => sum + one.weight, 0) : lesson.weight ?? 1;
    const found = { weight, done: inside ? (weight ? inside.reduce((sum, one) => sum + one.done * one.weight, 0) / weight : 1) : Math.min(Math.max(done[lesson.id] ?? 0, 0), 1) };
    path.delete(lesson.id); part.set(lesson.id, found);
    return found;
  };
  const all = lessons.map((lesson) => ({ lesson, ...read(lesson) })), finished = (id: string) => (part.get(id)?.done ?? 0) >= 1;
  const rows = all.map(({ lesson, done: value }) => ({ id: lesson.id, title: lesson.title ?? lesson.id, done: Number(value.toFixed(4)), state: value >= 1 ? 'done' as const : (lesson.needs ?? []).every(finished) && (!lesson.parent || (byId.get(lesson.parent)!.needs ?? []).every(finished)) ? value > 0 ? 'started' as const : 'open' as const : 'locked' as const, group: children.has(lesson.id) }));
  const tops = all.filter(({ lesson }) => !lesson.parent && !lesson.optional), weight = tops.reduce((sum, one) => sum + one.weight, 0), single = rows.filter((row) => !row.group);
  return { lessons: rows, done: weight ? Number((tops.reduce((sum, one) => sum + one.done * one.weight, 0) / weight).toFixed(4)) : 0, next: (single.find((row) => row.state === 'started') ?? single.find((row) => row.state === 'open' && !byId.get(row.id)!.optional))?.id ?? null };
}

export type Question = { id: string; points?: number; topic?: string } & ({ kind: 'one' | 'many'; right: readonly string[] } | { kind: 'number'; right: number; within?: number } | { kind: 'text'; right: readonly string[] } | { kind: 'order'; right: readonly string[] } | { kind: 'pairs'; right: Readonly<Record<string, string>> } | { kind: 'open' });
const plain = (value: unknown) => String(value ?? '').normalize('NFKC').toLowerCase().replace(/[.!?。؟،۔।,;:]+$/u, '').replace(/\s+/g, ' ').trim();
/** Reads a number as people write it: 3.5, 3,5, ٣٫٥ or 1/2. */
export function readNumber(value: unknown): number {
  const text = String(value ?? '').trim().replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0)).replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x966)).replace('٫', '.').replace(/[−–]/g, '-').replace(/\s/g, '');
  const part = /^(-?\d+)\/(\d+)$/.exec(text);
  if (part) return Number(part[2]) ? Number(part[1]) / Number(part[2]) : NaN;
  return /^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(text) ? Number(text.replace(/,/g, '')) : /^-?\d*[.,]?\d+$/.test(text) ? Number(text.replace(',', '.')) : NaN;
}
/** Marks a quiz. In 'many', a wrong choice takes away what a right one gave, never below zero. Open answers are left for a person, and the mark says so. Do it on the server; the right answers never go to the page. */
export function markQuiz(questions: readonly Question[], answers: Readonly<Record<string, unknown>>, pass = 0.6) {
  const results = questions.map((question) => {
    const points = question.points ?? 1, answer = answers[question.id], empty = answer === undefined || answer === null || answer === '' || (Array.isArray(answer) && !answer.length);
    let share: number | null = 0;
    if (question.kind === 'open') share = empty ? 0 : null;
    else if (empty) share = 0;
    else if (question.kind === 'number') share = Math.abs(readNumber(answer) - question.right) <= (question.within ?? 0) + 1e-9 ? 1 : 0;
    else if (question.kind === 'text') share = question.right.some((right) => plain(right) === plain(answer)) ? 1 : 0;
    else if (question.kind === 'one') share = question.right.includes(String(Array.isArray(answer) ? answer[0] : answer)) && !(Array.isArray(answer) && answer.length > 1) ? 1 : 0;
    else if (question.kind === 'pairs') { const all = Object.entries(question.right), given = (answer && typeof answer === 'object' ? answer : {}) as Record<string, unknown>; share = all.length ? all.filter(([left, right]) => plain(given[left]) === plain(right)).length / all.length : 0; }
    else { const given = [...new Set((Array.isArray(answer) ? answer : [answer]).map(String))]; share = question.kind === 'order' ? (given.length === question.right.length ? given.filter((one, index) => one === question.right[index]).length / question.right.length : 0) : Math.max(0, (given.filter((one) => question.right.includes(one)).length - given.filter((one) => !question.right.includes(one)).length) / question.right.length); }
    return { id: question.id, topic: question.topic, points, got: share === null ? null : Number((share * points).toFixed(4)) };
  });
  const most = results.reduce((sum, one) => sum + one.points, 0), got = results.reduce((sum, one) => sum + (one.got ?? 0), 0), open = results.filter((one) => one.got === null), topics = new Map<string, { got: number; of: number }>();
  for (const one of results) if (one.topic && one.got !== null) { const held = topics.get(one.topic) ?? { got: 0, of: 0 }; held.got += one.got; held.of += one.points; topics.set(one.topic, held); }
  const share = most ? got / most : 0, waiting = open.reduce((sum, one) => sum + one.points, 0);
  return { got: Number(got.toFixed(4)), of: most, share: Number(share.toFixed(4)), toMark: open.map((one) => one.id), passed: share >= pass ? true : most && (got + waiting) / most >= pass ? null : false, results, weakTopics: [...topics].filter(([, one]) => one.got / one.of < pass).sort((a, b) => a[1].got / a[1].of - b[1].got / b[1].of).map(([topic]) => topic) };
}
/** When to look at something again. Each good answer makes the pause longer, a wrong one starts over. grade: 0 forgot, 1 hard, 2 good, 3 easy. */
export function reviewNext(card: { pause?: number; ease?: number } | undefined, grade: 0 | 1 | 2 | 3, today: string): { pause: number; ease: number; due: string } {
  const ease = Math.min(3, Math.max(1.3, (card?.ease ?? 2.5) + [-0.2, -0.15, 0, 0.15][grade]!)), before = card?.pause ?? 0;
  const pause = grade === 0 ? 1 : before < 1 ? [1, 1, 2, 4][grade]! : Math.min(365, Math.max(before + 1, Math.round(before * (grade === 1 ? 1.2 : grade === 3 ? ease * 1.3 : ease))));
  return { pause, ease: Number(ease.toFixed(2)), due: addDays(today, pause) };
}
/** The same mixed order each time for one learner, so a page that is loaded again shows the same quiz. */
export function shuffleFor<T>(items: readonly T[], seed: string): T[] {
  let state = 2166136261;
  for (const letter of seed) state = Math.imul(state ^ letter.codePointAt(0)!, 16777619) >>> 0;
  const next = () => { state = (state + 0x6d2b79f5) >>> 0; let mixed = Math.imul(state ^ (state >>> 15), state | 1); mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61); return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296; };
  const out = [...items];
  for (let at = out.length - 1; at > 0; at -= 1) { const other = Math.floor(next() * (at + 1)); [out[at], out[other]] = [out[other]!, out[at]!]; }
  return out;
}

export interface Mark { learner: string; lesson: string; topic?: string; question?: string; right?: boolean; score?: number; done?: boolean; at?: string; minutes?: number }
/** What a teacher asks after a lesson: who needs help and with what, which questions were hard, and which did not separate those who know from those who do not. */
export function classReport(marks: readonly Mark[], learners: readonly string[], options: { today?: string; quietDays?: number; pass?: number } = {}) {
  const pass = options.pass ?? 0.6, share = (list: readonly Mark[]) => { const read = list.filter((one) => one.score !== undefined || one.right !== undefined); return read.length ? read.reduce((sum, one) => sum + (one.score ?? (one.right ? 1 : 0)), 0) / read.length : null; }, percent = (value: number | null) => (value === null ? null : Math.round(value * 100));
  const lessons = [...new Set(marks.map((one) => one.lesson))], by = new Map(learners.map((one) => [one, marks.filter((mark) => mark.learner === one)]));
  const people = learners.map((learner) => {
    const mine = by.get(learner)!, score = share(mine), last = mine.map((one) => one.at?.slice(0, 10)).filter((day): day is string => Boolean(day)).sort().at(-1), topics = [...new Set(mine.map((one) => one.topic).filter((one): one is string => Boolean(one)))].map((topic) => ({ topic, share: share(mine.filter((one) => one.topic === topic)), count: mine.filter((one) => one.topic === topic).length })).filter((one) => one.count >= 2 && one.share !== null && one.share < pass).map((one) => one.topic);
    const quiet = Boolean(options.today && (!last || (Date.parse(options.today) - Date.parse(last)) / 86_400_000 > (options.quietDays ?? 7))), state = !mine.length ? 'not started' as const : topics.length || (score !== null && score < pass) ? 'needs help' as const : lessons.every((lesson) => mine.some((one) => one.lesson === lesson && one.done !== false)) ? 'done' as const : 'at work' as const;
    return { learner, state, score: percent(score), ...(topics.length ? { helpWith: topics } : {}), ...(quiet ? { quiet: true } : {}), minutes: mine.reduce((sum, one) => sum + (one.minutes ?? 0), 0) };
  });
  const totals = new Map(people.map((one) => [one.learner, one.score ?? 0])), middle = [...totals.values()].sort((a, b) => a - b)[Math.floor(totals.size / 2)] ?? 0;
  const questions = [...new Set(marks.map((one) => one.question).filter((one): one is string => Boolean(one)))].map((question) => { const all = marks.filter((one) => one.question === question && one.right !== undefined), strong = all.filter((one) => (totals.get(one.learner) ?? 0) >= middle), weak = all.filter((one) => (totals.get(one.learner) ?? 0) < middle), right = share(all); return { question, answers: all.length, rightPercent: percent(right), hard: right !== null && all.length >= 3 && right < 0.5, ...(strong.length >= 5 && weak.length >= 5 && share(strong)! - share(weak)! < 0.05 ? { check: 'Strong and weak learners did equally well: the question or its answer may be wrong or unclear.' } : {}) }; }).sort((a, b) => (a.rightPercent ?? 101) - (b.rightPercent ?? 101));
  return { learners: people, needHelp: people.filter((one) => one.state === 'needs help').map((one) => one.learner), notStarted: people.filter((one) => one.state === 'not started').map((one) => one.learner), questions, lessons: lessons.map((lesson) => { const of = marks.filter((one) => one.lesson === lesson); return { lesson, score: percent(share(of)), doneBy: new Set(of.filter((one) => one.done !== false && learners.includes(one.learner)).map((one) => one.learner)).size, of: learners.length }; }) };
}
/** Who was there: rates, late arrivals, and those missing several times running. Someone excused is not counted against. */
export function attendance(records: ReadonlyArray<{ person: string; day: string; is: 'here' | 'late' | 'away' | 'excused' }>, warnBelow = 85, inRow = 3) {
  const people = [...new Set(records.map((one) => one.person))].map((person) => { const mine = records.filter((one) => one.person === person).sort((a, b) => a.day.localeCompare(b.day)), counted = mine.filter((one) => one.is !== 'excused'), here = counted.filter((one) => one.is !== 'away').length; let run = 0; for (let at = counted.length - 1; at >= 0 && counted[at]!.is === 'away'; at -= 1) run += 1; const percent = counted.length ? Math.round(here / counted.length * 100) : null; return { person, percent, here, late: counted.filter((one) => one.is === 'late').length, away: counted.length - here, excused: mine.length - counted.length, ...(run >= inRow ? { missingNow: run } : {}), ask: run >= inRow || (percent !== null && counted.length >= 5 && percent < warnBelow) }; });
  return { people, ask: people.filter((one) => one.ask).map((one) => one.person) };
}

export type ReadQuestion = Question & { text: string; title?: string; choices?: Array<{ id: string; text: string; answer?: string }>; pairs?: Array<{ left: string; right: string }>; note?: string };
const CODES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const shownText = (xml: string) => xml.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^<>]*>/g, ' ').replace(/&(#x?[\da-f]+|[a-z]+);/gi, (all, code: string) => (code[0] === '#' ? String.fromCodePoint(Math.min((/^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1))) || 32, 0x10ffff)) : CODES[code.toLowerCase()] ?? all)).replace(/\s+/g, ' ').trim();
/**
 * Reads the questions of a quiz file from another program: GIFT (Moodle), Aiken, or QTI 2 and 3 as one item or a file of
 * items. What it cannot read is named, and no question is changed quietly.
 */
export function readQuiz(file: string): { questions: ReadQuestion[]; problems: string[] } {
  const source = file.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').slice(0, 5_000_000), questions: ReadQuestion[] = [], problems: string[] = [];
  const letter = (index: number) => (index < 26 ? String.fromCharCode(97 + index) : `c${index + 1}`);
  if (/<(?:\w+:)?(?:qti-)?assessment-?item[\s>]/i.test(source)) {
    const attribute = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag)?.slice(1).find((one) => one !== undefined);
    for (const [index, piece] of source.split(/(?=<(?:\w+:)?(?:qti-)?assessment-?item[\s>])/i).filter((one) => /^<(?:\w+:)?(?:qti-)?assessment-?item[\s>]/i.test(one)).entries()) {
      // Version 3 writes the same names with a dash and qti- before them.
      const item = piece.replace(/(<\/?)(?:\w+:)?qti-([\w-]+)/gi, (_, open: string, name: string) => open + name.replace(/-(\w)/g, (_all, one: string) => one.toUpperCase())), head = /^<[^>]*>/.exec(item)?.[0] ?? '', id = attribute(head, 'identifier') ?? `q${index + 1}`, title = attribute(head, 'title');
      const declared = /<(?:\w+:)?responseDeclaration\b[^>]*>[\s\S]*?<\/(?:\w+:)?responseDeclaration>/i.exec(item)?.[0] ?? '', many = item.match(/<(?:\w+:)?responseDeclaration\b/gi)?.length ?? 0, right = Array.from((/<(?:\w+:)?correctResponse\b[\s\S]*?<\/(?:\w+:)?correctResponse>/i.exec(declared)?.[0] ?? '').matchAll(/<(?:\w+:)?value\b[^>]*>([\s\S]*?)<\/(?:\w+:)?value>/gi), (one) => shownText(one[1]!)), body = /<(?:\w+:)?itemBody\b[^>]*>([\s\S]*?)<\/(?:\w+:)?itemBody>/i.exec(item)?.[1] ?? '', kind = /<(?:\w+:)?(\w+Interaction)\b[^>]*>/i.exec(body);
      const say = shownText(body.replace(/<(?:\w+:)?(?:simpleChoice|inlineChoice)\b[\s\S]*?<\/(?:\w+:)?(?:simpleChoice|inlineChoice)>/gi, ' ').replace(/<(?:\w+:)?textEntryInteraction\b[^>]*\/?>/gi, ' ____ ')) || title || id, base = { id, text: say, ...(title ? { title } : {}) }, choices = Array.from(body.matchAll(/<(?:\w+:)?(?:simpleChoice|inlineChoice)\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?(?:simpleChoice|inlineChoice)>/gi), (one) => ({ id: attribute(` ${one[1]!}`, 'identifier') ?? '', text: shownText(one[2]!) }));
      if (many > 1) { problems.push(`“${id}” asks several things at once and was left out.`); continue; }
      if (!kind || !/^(?:choice|inlineChoice|order|textEntry|extendedText)Interaction$/i.test(kind[1]!)) { problems.push(`“${id}” is a kind of question that cannot be read here${kind ? ` (${kind[1]})` : ''}.`); continue; }
      const type = kind[1]!.toLowerCase();
      if (type === 'extendedtextinteraction') { questions.push({ ...base, kind: 'open' }); continue; }
      if (!right.length) { problems.push(`“${id}” does not say what is right; a person marks it.`); questions.push({ ...base, kind: 'open', ...(choices.length ? { choices } : {}) }); continue; }
      if (type === 'textentryinteraction') { const base_ = attribute(declared, 'baseType') ?? attribute(declared, 'base-type'), number = /^(?:float|integer)$/i.test(base_ ?? '') ? Number(right[0]) : NaN; questions.push(Number.isFinite(number) ? { ...base, kind: 'number', right: number } : { ...base, kind: 'text', right }); continue; }
      const lost = right.find((one) => !choices.some((choice) => choice.id === one)); if (lost) { problems.push(`“${id}” names “${lost}” as right, which is not one of its answers.`); continue; }
      questions.push({ ...base, choices, kind: type === 'orderinteraction' ? 'order' : /multiple/i.test(attribute(declared, 'cardinality') ?? '') ? 'many' : 'one', right });
    }
    return { questions, problems };
  }
  if (/^ANSWER:\s*[A-Z]\s*$/m.test(source) && !/(?<!\\)\{/.test(source)) {
    for (const [index, block] of source.split(/^ANSWER:\s*([A-Z])\s*$/m).entries()) if (index % 2) { const lines = source.split(/^ANSWER:\s*[A-Z]\s*$/m)[(index - 1) / 2]!.trim().split('\n').filter((line) => line.trim()), choices = lines.flatMap((line) => { const found = /^\s*([A-Z])[.)]\s*(.+)$/.exec(line); return found ? [{ id: found[1]!, text: found[2]!.trim() }] : []; }), text = lines.filter((line) => !/^\s*[A-Z][.)]\s/.test(line)).join(' ').trim(); if (choices.some((one) => one.id === block) && text) questions.push({ id: `q${(index + 1) / 2}`, text, kind: 'one', choices, right: [block] }); else problems.push(`Question ${(index + 1) / 2} has no answer ${block}.`); }
    return { questions, problems };
  }
  // GIFT: a sign after a backslash is only a sign, so it is hidden while the text is taken apart.
  const hide = (text: string) => text.replace(/\\([\\~=#{}:n])/g, (_, one: string) => String.fromCharCode(0xe000 + one.charCodeAt(0))), show = (text: string) => shownText(text.replace(/[\ue000-\ue07f]/g, (one) => { const sign = String.fromCharCode(one.charCodeAt(0) - 0xe000); return sign === 'n' ? ' ' : sign === '<' ? '&lt;' : sign; }).replace(/^\s*\[(?:html|moodle|plain|markdown)\]/i, ''));
  let count = 0;
  for (const block of hide(source).split('\n').filter((line) => !/^\s*(?:\/\/|\$CATEGORY:)/.test(line)).join('\n').split(/\n\s*\n/)) {
    if (!block.trim()) continue;
    count += 1;
    const named = /^\s*::([\s\S]*?)::/.exec(block), rest = named ? block.slice(named[0].length) : block, open = rest.indexOf('{'), close = rest.indexOf('}', open), title = named ? show(named[1]!) : undefined, id = title || `q${count}`;
    if (open < 0 || close < 0) { if (named || open >= 0) problems.push(`“${id}” has no answers in { }.`); else count -= 1; continue; }
    const after = rest.slice(close + 1).trim(), base = { id: questions.some((one) => one.id === id) ? `${id} (${count})` : id, ...(title ? { title } : {}), text: show(`${rest.slice(0, open)}${after ? ` ____ ${after}` : ''}`) }, inside = rest.slice(open + 1, close).trim(), feedback = inside.split('####'), body = feedback[0]!.trim(), note = feedback[1] ? { note: show(feedback[1]) } : {};
    if (!body) { questions.push({ ...base, ...note, kind: 'open' }); continue; }
    const truth = /^(T|TRUE|F|FALSE)(?:#|$)/i.exec(body); if (truth) { questions.push({ ...base, ...note, kind: 'one', choices: [{ id: 'true', text: 'True' }, { id: 'false', text: 'False' }], right: [/^t/i.test(truth[1]!) ? 'true' : 'false'] }); continue; }
    if (body.startsWith('#')) {
      const first = /^#\s*=?(?:%\d+%)?\s*(-?(?:\d+(?:\.\d+)?|\.\d+))\s*(?:(:|\.\.)\s*(-?(?:\d+(?:\.\d+)?|\.\d+)))?/.exec(body.replace(/\ue03a/g, ':')); if (!first) { problems.push(`The number of “${id}” cannot be read.`); continue; }
      const a = Number(first[1]), b = Number(first[3] ?? 0); questions.push({ ...base, ...note, kind: 'number', ...(first[2] === '..' ? { right: (a + b) / 2, within: Math.abs(b - a) / 2 } : { right: a, within: Math.abs(b) }) }); if ((body.match(/=/g)?.length ?? 0) > 1) problems.push(`Only the first right number of “${id}” was kept.`); continue;
    }
    const answers = Array.from(body.matchAll(/([=~])\s*(?:%(-?[\d.]+)%)?([^=~]*)/g), (one) => { const [text = '', hint] = one[3]!.split('#'); return { right: one[1] === '=' || Number(one[2] ?? 0) > 0, share: one[2] === undefined ? undefined : Number(one[2]), raw: text, text: show(text), hint: hint ? show(hint) : undefined }; }).filter((one) => one.text);
    if (!answers.length) { problems.push(`The answers of “${id}” cannot be read.`); continue; }
    if (answers.every((one) => one.raw.includes('->'))) { const pairs = answers.map((one) => { const [left = '', right = ''] = one.raw.split('->'); return { left: show(left), right: show(right) }; }); questions.push({ ...base, ...note, kind: 'pairs', right: Object.fromEntries(pairs.map((pair) => [pair.left, pair.right])), pairs }); continue; }
    if (!body.replace(/=[^~]*/g, '').includes('~') && answers.every((one) => one.right)) { questions.push({ ...base, ...note, kind: 'text', right: answers.map((one) => one.text) }); continue; }
    const right = answers.flatMap((one, index) => (one.right ? [letter(index)] : [])); if (!right.length) { problems.push(`“${id}” has no right answer.`); continue; }
    if (answers.some((one) => one.share !== undefined && one.share > 0 && one.share < 100 && Math.abs(one.share * right.length - 100) > 1)) problems.push(`The answers of “${id}” are not worth the same in the file; here each right one counts alike.`);
    questions.push({ ...base, ...note, kind: right.length > 1 ? 'many' : 'one', choices: answers.map((one, index) => ({ id: letter(index), text: one.text, ...(one.hint ? { answer: one.hint } : {}) })), right });
  }
  if (!questions.length && !problems.length) problems.push('No question was found. It can read GIFT, Aiken and QTI 2 or 3.');
  return { questions, problems };
}
