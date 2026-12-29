/**
 * Forms that think: fields shown, required or locked by earlier answers, pages that branch, answers checked in one place
 * for the page and the server, points, and where a finished form goes. Studied in Batch 7 (EspoCRM, Odoo surveys, Cal
 * routing forms, Twenty); the code is Xroga's own.
 */
import { matches, type Conditions } from './crm.js';
import { addDays, dayNumber } from './dates.js';
import { checkKind } from './kinds.js';
import { readNumber } from './learn.js';

export interface Choice { value: string; label?: string; points?: number; show?: Conditions }
export interface FormField {
  id: string; label?: string; kind?: 'text' | 'number' | 'date' | 'choice' | 'choices' | 'yes or no' | 'file' | 'note' | string; page?: string;
  options?: readonly Choice[]; other?: boolean; required?: boolean | Conditions; show?: Conditions; lock?: Conditions;
  /** For numbers and dates the limits; for text how long; for choices how many. A date may be {today+7}. */ least?: number | string; most?: number | string; whole?: boolean; pattern?: string; sameAs?: string; accept?: readonly string[]; mostMb?: number;
  /** What to say instead, in the language of the form. */ say?: string;
}
export interface FormPage { id: string; title?: string; show?: Conditions; next?: ReadonlyArray<{ when?: Conditions; to: string }> }
export interface Form { fields: readonly FormField[]; pages?: readonly FormPage[]; results?: ReadonlyArray<{ from: number; id: string; text?: string }>; routes?: ReadonlyArray<{ when?: Conditions; to: string }>; words?: Readonly<Record<string, string>> }
export interface FormProblem { field: string; is: string; text: string }
const empty = (value: unknown) => value === undefined || value === null || value === false || (typeof value === 'string' && !value.trim()) || (Array.isArray(value) && !value.length);
const fieldsOf = (rule: Conditions): string[] => ('all' in rule ? rule.all.flatMap(fieldsOf) : 'any' in rule ? rule.any.flatMap(fieldsOf) : 'not' in rule ? fieldsOf(rule.not) : [rule.field.split('.')[0]!]);
const dated = (value: unknown, today: string): unknown => (typeof value === 'string' ? value.replace(/^\{today(?:([+-]\d+))?\}$/, (_, days?: string) => addDays(today, Number(days ?? 0))) : Array.isArray(value) ? value.map((one) => dated(one, today)) : value);
const filled = (rule: Conditions, today: string): Conditions => ('all' in rule ? { all: rule.all.map((one) => filled(one, today)) } : 'any' in rule ? { any: rule.any.map((one) => filled(one, today)) } : 'not' in rule ? { not: filled(rule.not, today) } : { ...rule, value: dated(rule.value, today) });
const isDay = (value: string) => { try { return dayNumber(value) >= 0 || true; } catch { return false; } };
const WORDS: Record<string, string> = { required: 'Please fill this in.', number: 'Write a number.', whole: 'Write a whole number.', date: 'Write a date such as 2027-03-28.', choice: 'Choose one of the answers.', least: 'At least {least}.', most: 'At most {most}.', short: 'Write at least {least} characters.', long: 'Write at most {most} characters.', few: 'Choose at least {least}.', many: 'Choose at most {most}.', pattern: 'This is not in the right form.', same: 'The two do not match.', file: 'This kind of file is not taken.', big: 'The file is larger than {most} MB.', kind: 'Please check this: {why}.' };

/** What is wrong with the form itself, before anyone fills it in. An empty list means it can be used. */
export function checkForm(form: Form): string[] {
  const out: string[] = [], ids = new Set<string>(), pages = (form.pages ?? []).map((page) => page.id), known = new Set(form.fields.map((field) => field.id));
  const see = (at: string, rule?: Conditions | boolean) => { if (rule && typeof rule === 'object') for (const name of fieldsOf(rule)) if (!known.has(name)) out.push(`${at} asks about “${name}”, which is not in the form.`); };
  for (const field of form.fields) {
    if (ids.has(field.id)) out.push(`Two fields are called “${field.id}”.`); ids.add(field.id);
    if (field.page && !pages.includes(field.page)) out.push(`“${field.id}” is on page “${field.page}”, which does not exist.`);
    if (/^choices?$/.test(field.kind ?? '') && !field.options?.length) out.push(`“${field.id}” has nothing to choose from.`);
    if (new Set(field.options?.map((one) => one.value)).size !== (field.options?.length ?? 0)) out.push(`“${field.id}” offers the same answer twice.`);
    if (field.sameAs && !known.has(field.sameAs)) out.push(`“${field.id}” must equal “${field.sameAs}”, which is not in the form.`);
    if (field.pattern && (field.pattern.length > 300 || /\([^)]*[+*][^)]*\)\s*[+*{]/.test(field.pattern))) out.push(`The pattern of “${field.id}” could take for ever.`);
    see(`“${field.id}”`, field.show); see(`“${field.id}”`, field.lock); see(`“${field.id}”`, field.required); field.options?.forEach((one) => see(`An answer of “${field.id}”`, one.show));
  }
  if (new Set(pages).size !== pages.length) out.push('Two pages have the same name.');
  form.pages?.forEach((page, index) => { see(`Page “${page.id}”`, page.show); for (const step of page.next ?? []) { see(`Page “${page.id}”`, step.when); if (step.to !== 'end' && pages.indexOf(step.to) <= index) out.push(pages.includes(step.to) ? `Page “${page.id}” goes back to “${step.to}”, so the form might never end.` : `Page “${page.id}” goes to “${step.to}”, which does not exist.`); } });
  form.routes?.forEach((route) => see(`The way to “${route.to}”`, route.when));
  if (!out.length) try { formState(form, {}); } catch (error) { out.push((error as Error).message); }
  return out;
}
/**
 * The form as it is now: which fields are seen, asked for and locked, on which pages the person comes, what is wrong, and
 * the answers that count. An answer to a hidden field counts nowhere. Call it on every change in the page and again on the
 * server with the same form, and save `answers`, not what was sent.
 */
export function formState(form: Form, given: Readonly<Record<string, unknown>>, options: { today?: string; before?: Readonly<Record<string, unknown>> } = {}) {
  const today = options.today ?? new Date().toISOString().slice(0, 10), pages = form.pages?.length ? form.pages : [{ id: '' } as FormPage], fields = new Map(form.fields.map((field) => [field.id, field])), seen = new Map<string, boolean>(), asking: string[] = [];
  const holds = (rule: Conditions) => matches(Object.fromEntries([...new Set(fieldsOf(rule))].map((name) => [name, fields.has(name) && shown(name) ? given[name] : undefined])), filled(rule, today));
  /** The pages this person comes to, as far as they are needed to know about one of them. */
  const way = (until?: string): string[] => {
    const out: string[] = [];
    for (let at = 0; at < pages.length;) {
      const page = pages[at]!;
      if (page.show && !holds(page.show)) { if (page.id === until) return out; at += 1; continue; }
      out.push(page.id); if (page.id === until) return out;
      const step = page.next?.find((one) => !one.when || holds(one.when)); if (step?.to === 'end') return out;
      const to = step ? pages.findIndex((one) => one.id === step.to) : at + 1; if (to <= at) throw new Error(`Page “${page.id}” cannot go to “${step!.to}”.`); at = to;
    }
    return out;
  };
  function shown(id: string): boolean {
    const known = seen.get(id); if (known !== undefined) return known;
    if (asking.includes(id)) throw new Error(`${[...asking.slice(asking.indexOf(id)), id].join(' → ')}: these fields wait for each other.`);
    asking.push(id);
    const field = fields.get(id)!, page = field.page ?? pages[0]!.id, found = way(page).includes(page) && (!field.show || holds(field.show));
    asking.pop(); seen.set(id, found); return found;
  }
  const answers: Record<string, unknown> = {}, problems: FormProblem[] = [];
  let points = 0, asked = 0, done = 0;
  const rows = form.fields.map((field) => {
    const visible = shown(field.id);
    if (!visible) return { id: field.id, shown: false, required: false, locked: false };
    const required = typeof field.required === 'object' ? holds(field.required) : Boolean(field.required), locked = field.lock ? holds(field.lock) : false, choices = field.options?.filter((one) => !one.show || holds(one.show)), kind = field.kind ?? 'text';
    const wrong = (is: string, more: Record<string, unknown> = {}) => { problems.push({ field: field.id, is, text: field.say && is !== 'required' ? field.say : (form.words?.[is] ?? WORDS[is]!).replace(/\{(\w+)\}/g, (_, name: string) => String(({ least: field.least, most: field.most, ...more } as Record<string, unknown>)[name] ?? '')) }); };
    // A locked field keeps what was saved, whatever the page sends.
    let value = locked && options.before ? options.before[field.id] : given[field.id];
    const row = { id: field.id, shown: true, required, locked, ...(choices ? { options: choices.map((one) => one.value) } : {}) };
    if (kind === 'note') return row;
    asked += 1;
    if (empty(value) && !(value === false && kind === 'yes or no' && !required)) { if (required && !locked) wrong('required'); return row; }
    done += 1; if (typeof value === 'string') value = value.trim();
    const least = dated(field.least, today), most = dated(field.most, today), within = (size: number, low: string, high: string) => { if (least !== undefined && size < Number(least)) wrong(low); else if (most !== undefined && size > Number(most)) wrong(high); };
    if (kind === 'number') { const read = typeof value === 'number' ? value : readNumber(value); if (!Number.isFinite(read)) wrong('number'); else { value = read; if (field.whole && !Number.isInteger(read)) wrong('whole'); else within(read, 'least', 'most'); } }
    else if (kind === 'date') { const day = String(value); if (!isDay(day)) wrong('date'); else if (least !== undefined && day < String(least)) wrong('least', { least }); else if (most !== undefined && day > String(most)) wrong('most', { most }); }
    else if (kind === 'choice' || kind === 'choices') {
      const picked = [...new Set((Array.isArray(value) ? value : [value]).map(String))]; value = kind === 'choice' ? picked[0] : picked;
      if ((kind === 'choice' && picked.length > 1) || (!field.other && picked.some((one) => !choices?.some((option) => option.value === one)))) wrong('choice'); else { if (kind === 'choices') within(picked.length, 'few', 'many'); points += (choices ?? []).filter((one) => picked.includes(one.value)).reduce((sum, one) => sum + (one.points ?? 0), 0); }
    } else if (kind === 'yes or no') value = value === true || /^(?:true|yes|on|1)$/i.test(String(value));
    else if (kind === 'file') for (const file of (Array.isArray(value) ? value : [value]) as Array<{ name?: string; type?: string; size?: number }>) { if (field.accept && !field.accept.some((one) => (one.startsWith('.') ? file.name?.toLowerCase().endsWith(one.toLowerCase()) : one.endsWith('/*') ? file.type?.startsWith(one.slice(0, -1)) : file.type === one))) wrong('file'); else if (field.mostMb !== undefined && !(Number(file.size) <= field.mostMb * 1_048_576)) wrong('big', { most: field.mostMb }); }
    else {
      if (kind !== 'text') { const read = checkKind(value, kind); if (!read.ok) wrong('kind', { why: read.why }); }
      const size = [...String(value)].length; if (least !== undefined || most !== undefined) within(size, 'short', 'long');
      if (field.pattern && !new RegExp(`^(?:${field.pattern})$`, 'u').test(String(value).slice(0, 5_000))) wrong('pattern');
    }
    if (field.sameAs && shown(field.sameAs) && String(given[field.sameAs] ?? '').trim() !== String(value)) wrong('same');
    answers[field.id] = value;
    return row;
  });
  const path = way(), ready = !problems.length, page = (problem: FormProblem) => fields.get(problem.field)!.page ?? pages[0]!.id;
  const result = form.results && [...form.results].sort((a, b) => b.from - a.from).find((one) => points >= one.from);
  const answered = (rule: Conditions) => matches(answers, filled(rule, today));
  return { fields: rows, pages: path, answers, problems, ready, progress: asked ? Number((done / asked).toFixed(2)) : 1, points, ...(ready ? {} : { firstPage: path.find((one) => problems.some((problem) => page(problem) === one)) }), ...(result ? { result: { id: result.id, ...(result.text ? { text: result.text } : {}) } } : {}), ...(form.routes ? { to: form.routes.find((route) => !route.when || answered(route.when))?.to ?? null } : {}) };
}
