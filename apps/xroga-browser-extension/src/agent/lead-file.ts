// The lead list a run ends with: which saved leads meet the request, and exactly how many are handed over. The rest stay in the lead book.
import type { Asked } from './task-judge';

type Row = Record<string, unknown>;

const setAside = (l: Row) => (Array.isArray(l.tags) && l.tags.includes('pending')) || l.stage === 'do_not_contact';

/** Asked for the service, or shows a real sign of needing it now. */
export const meetsRequest = (l: Row): boolean => !setAside(l) && (l.intent === 'explicit' || l.intent === 'strong_inferred');

const strength = (l: Row) => (l.intent === 'explicit' ? 3 : l.intent === 'strong_inferred' ? 2 : 1) * 10 + (l.email ? 5 : 0);

/** The leads delivered: only those who want it when the request says so, the strongest and newest first, and no more than the number asked for. */
export function pickDelivered(book: Row[], asked?: Asked): Row[] {
  const fit = book.filter(l => (asked?.wanting ? meetsRequest(l) : !setAside(l)));
  const sorted = [...fit].sort((a, b) => strength(b) - strength(a) || String(b.publishedAt ?? '').localeCompare(String(a.publishedAt ?? '')));
  return asked && asked.count > 0 && !asked.atLeast ? sorted.slice(0, asked.count) : sorted;
}
