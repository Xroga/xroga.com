// What the person's own request fixes for the whole task, read from their words once so every tool call keeps it: how far back to look, and which kinds of
// post count as a client. A tool call that names its own value wins; a call that leaves it out takes the person's, never a silent default (a hunt for
// "the last 6 days" searched 30 because the call left the window out, live run 2026-12-24). Written here after chrono's idea of anchoring relative dates
// to the moment of the request (MIT, idea only): English, Hindi/Urdu in Latin script, and the common European forms.
import { INTENT_KINDS, type IntentKind, type Judged } from './intent-judge';

const UNIT_DAYS: Array<[RegExp, number]> = [
  [/^(h|hr|hrs|hour|hours|ghante|ghanta|ghanton|stunden?|heures?|horas?)$/i, 1 / 24],
  [/^(d|day|days|din|dino|dinon|roz|tage?n?|jours?|d[ií]as?|giorni|dagen|dni)$/i, 1],
  [/^(w|wk|wks|week|weeks|hafte?|hafton|haftay|wochen?|semaines?|semanas?|settimane?)$/i, 7],
  [/^(month|months|mahine?|mahina|maheene|monate?|mois|meses?|mesi)$/i, 31],
];
// Numbers people spell out, in English and Hindi/Urdu written in Latin letters ("last six days", "pichle chhe din").
const NUMBER_WORDS: Record<string, string> = Object.fromEntries(
  [
    ['one', 'ek'], ['two', 'do'], ['three', 'teen'], ['four', 'char', 'chaar'], ['five', 'paanch', 'panch'], ['six', 'chhe', 'chhah', 'che'], ['seven', 'saat'],
    ['eight', 'aath'], ['nine', 'nau'], ['ten', 'das'], ['eleven'], ['twelve'], ['thirteen'], ['fourteen'], ['fifteen', 'pandrah'], ['sixteen'], ['seventeen'],
    ['eighteen'], ['nineteen'], ['twenty', 'bees'],
  ].flatMap((words, i) => words.map(w => [w, String(i + 1)])).concat([['thirty', '30'], ['tees', '30']]),
);
const NUMBER = '(\\d{1,3})(?:\\s*(?:-|–|to|se|or|ya)\\s*(\\d{1,3}))?';

/** The window the person named, in days (rounded up to whole days), or undefined when they named none. A range such as "5-6 days" takes its far end. */
export function windowDays(text: string | undefined): number | undefined {
  if (!text) return undefined;
  const t = text.toLowerCase().replace(/[a-z]+/g, w => NUMBER_WORDS[w] ?? w).replace(/\b(a|an|ek)\s+(week|month|day|hafte|hafta|mahina|din)\b/g, '1 $2');
  let best: number | undefined;
  for (const m of t.matchAll(new RegExp(`${NUMBER}\\s*-?\\s*([a-zäéíè]+)`, 'gi'))) {
    const n = Math.max(Number(m[1]), Number(m[2] ?? 0));
    const unit = UNIT_DAYS.find(([re]) => re.test(m[3]!));
    if (!unit || !n) continue;
    const days = Math.max(1, Math.ceil(n * unit[1]));
    best = best === undefined ? days : Math.min(best, days);
  }
  if (best !== undefined) return best;
  if (/\b(today|aaj|heute|aujourd'hui|hoy|oggi)\b/.test(t)) return 1;
  if (/\b(yesterday|kal|gestern|hier|ayer|ieri)\b/.test(t)) return 2;
  if (/\b(this|past|last) week\b|\bis hafte\b|\bdiese woche\b/.test(t)) return 7;
  if (/\b(this|past|last) month\b|\bis mahine\b|\bdiesen monat\b/.test(t)) return 31;
  return undefined;
}

/** Someone asking for the service itself: the default for a client hunt. */
export const DIRECT_KINDS: readonly IntentKind[] = ['asks_for_service', 'asks_recommendation', 'asks_quote', 'replacing_vendor', 'urgent_problem', 'outsourcing'];

/** The kinds a call asks for, checked against the judge's kinds; the direct kinds when none (or none valid) are given. */
export function acceptedKinds(value: unknown): readonly IntentKind[] {
  const given = (Array.isArray(value) ? value : []).map(String).filter((k): k is IntentKind => (INTENT_KINDS as readonly string[]).includes(k));
  return given.length ? given : DIRECT_KINDS;
}

/** Whether a judged post counts for this task: its kind is one the request asks for. A post the judge could not read (null) stays, for the model to see. */
export function qualifies(judged: Judged | null | undefined, accept: readonly IntentKind[]): boolean {
  return !judged || accept.includes(judged.kind);
}

export const ACCEPT_PARAM = {
  type: 'array',
  items: { type: 'string', enum: [...INTENT_KINDS] },
  description:
    'Which kinds of post count for this request (default: people asking for the service: asks_for_service, asks_recommendation, asks_quote, replacing_vendor, urgent_problem, outsourcing). Add hiring_staff when the person also wants job posts, business_change for businesses that just opened, launched or expanded, public_tender when public contracts suit them, marketplace_project when projects on freelance marketplaces suit them (they want projects to bid on, name such a platform, or need no direct contact: the buyer there is reached only through the site, never by e-mail).',
} as const;
