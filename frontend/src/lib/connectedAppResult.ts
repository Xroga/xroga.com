const RESULT_MARKER = 'Connected app result (untrusted data):';
const ACTION_REVIEW_PATH = /^\/dashboard\/actions\/confirm\/([\da-f]{8}-[\da-f]{4}-[1-5][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12})\/?$/i;
const SAVED_SEARCH_REVIEW = /^(?:Review the request before Xroga searches the web|Review the exact (?:external )?research request(?: before it is sent)?):\s*(\[[^\]]+\]\(([^()\s]+)\))\.?\s*(?:No live evidence has been retrieved\.)?$/i;
const LEGACY_PUBLIC_SEARCH_LEAD = /^Review the request before Xroga searches the web:/i;
export const WEB_SEARCH_NOT_RUN = 'Web search didn’t run for this request. Try sending the prompt again.';

export function workspaceReviewId(href?: string): string | null {
  return href?.match(ACTION_REVIEW_PATH)?.[1] ?? null;
}

/** A card to connect an app or approve an action is written as a link. Only the usual renderer draws it: anywhere else it is a link nobody can approve with. */
export const holdsAppCard = (text: string): boolean =>
  [...text.matchAll(/\]\(\s*<?([^)\s>]+)/g)].some(([, href]) => Boolean(workspaceReviewId(href)) || /(?:^|\/)xroga\/tool-ui(?:[/?#]|$)/.test(href ?? ''));

export function readableActionSpend(microUsd: string | null, currency: string | null): string | null {
  if (currency !== 'USD' || microUsd === null || !/^\d+$/.test(microUsd)) return null;
  const amount = Number(microUsd);
  return Number.isSafeInteger(amount) ? new Intl.NumberFormat('en-US', {
    style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 6,
  }).format(amount / 1_000_000) : null;
}

type AppResultPreview = {
  summary: string;
  details: string | null;
};

function itemNames(value: unknown, depth = 0): string[] {
  if (!value || typeof value !== 'object' || depth > 3) return [];
  if (Array.isArray(value)) {
    const names = value.slice(0, 3).map((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
      const record = item as Record<string, unknown>;
      const name = record.name ?? record.title ?? record.subject;
      return typeof name === 'string' && name.trim() ? name.trim() : null;
    }).filter((name): name is string => Boolean(name));
    if (names.length) return names;
    return [];
  }
  const record = value as Record<string, unknown>;
  for (const [key, nested] of Object.entries(record)) {
    if (/^(?:owners|permissions|lastModifyingUser|metadata)$/i.test(key)) continue;
    const names = itemNames(nested, depth + 1);
    if (names.length) return names;
  }
  return [];
}

/** Keep raw provider payload available for inspection, but never put it in the compact card by default. */
export function previewConnectedAppResult(response: string): AppResultPreview {
  const marker = response.indexOf(RESULT_MARKER);
  if (marker < 0) return { summary: response, details: null };

  const raw = response.slice(marker + RESULT_MARKER.length).trim();
  const fenced = /^```(?:json)?\s*\n([\s\S]*?)\n```/i.exec(raw);
  let names: string[] = [];
  if (fenced) {
    try {
      names = itemNames(JSON.parse(fenced[1]));
    } catch {
      // The provider result may be truncated or non-JSON. Keep it inspectable below.
    }
  }

  return {
    summary: names.length ? `Completed · ${names.join(' · ')}` : 'Completed',
    details: response,
  };
}

export function compactConnectedAppConfirmationMarkdown(markdown: string): string {
  const legacyPublicSearch = markdown.trim().replace(/\s*\n\nThe saved research result is currently unavailable\.$/, '');
  if (isLegacyPublicSearchReview(legacyPublicSearch)) return WEB_SEARCH_NOT_RUN;
  const search = savedSearchReviewLink(markdown);
  if (search) return search;
  const writeReview = markdown.match(/\n\nNothing has been changed yet\.\n\n(\[Review action\]\(\/dashboard\/actions\/confirm\/[0-9a-f-]{36}\))$/i);
  if (writeReview) return writeReview[1];
  return markdown.replace(
    /^Review this exact private connected-app read before its parameters are sent:\s*(\[[^\]]+\]\([^)]+\))\.\s*No application data has been retrieved\.$/,
    '$1',
  );
}

export function savedSearchReviewLink(markdown: string): string | null {
  const search = markdown.trim().match(SAVED_SEARCH_REVIEW);
  return search && workspaceReviewId(search[2]) ? search[1] : null;
}

export function isLegacyPublicSearchReview(markdown: string): boolean {
  return LEGACY_PUBLIC_SEARCH_LEAD.test(markdown.trim()) && Boolean(savedSearchReviewLink(markdown));
}

/** Keep the useful outcome while omitting the route's internal receipt identifier. */
export function readableActionResult(response: string): string {
  return previewConnectedAppResult(response).summary.replace(
    /^The provider reported completion: ([^\r\n]*?)\. Receipt [\da-f-]{36}\./i,
    'Done: $1.',
  );
}

// A private read confirmed on the review page returns its result to that page only; the server keeps no copy and never shows it to a
// model. Hand it to the chat card in this same browser tab, once, so the conversation shows what was read.
const CONFIRMED_READ_KEY = 'xroga:confirmed-read:';
const CONFIRMED_READ_ID = /^[\da-f]{8}-[\da-f]{4}-[1-5][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

export function rememberConfirmedReadResult(confirmationId: string, response: string, storage: Pick<Storage, 'setItem'> | undefined = browserSession()): void {
  if (!storage || !CONFIRMED_READ_ID.test(confirmationId) || !response) return;
  try { storage.setItem(CONFIRMED_READ_KEY + confirmationId.toLowerCase(), response); } catch { /* storage full or blocked: the review page still shows it */ }
}

export function takeConfirmedReadResult(confirmationId: string, storage: Pick<Storage, 'getItem' | 'removeItem'> | undefined = browserSession()): string | null {
  if (!storage || !CONFIRMED_READ_ID.test(confirmationId)) return null;
  try {
    const key = CONFIRMED_READ_KEY + confirmationId.toLowerCase(), value = storage.getItem(key);
    storage.removeItem(key);
    return value || null;
  } catch { return null; }
}

function browserSession(): Storage | undefined {
  try { return typeof window === 'undefined' ? undefined : window.sessionStorage; } catch { return undefined; }
}

export type ReadableResultRow = { title: string; detail?: string };

const TITLE_KEYS = ['summary', 'subject', 'title', 'name', 'filename', 'displayName', 'snippet', 'text', 'messageText'];
const DETAIL_KEYS = ['start', 'startTime', 'start_time', 'date', 'due', 'modifiedTime', 'updated', 'createdTime', 'created_at', 'from', 'sender', 'status', 'mimeType'];

function plainValue(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim().replace(/\s+/g, ' ').slice(0, 160);
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    return plainValue(record.dateTime ?? record.date ?? record.email ?? record.name ?? null);
  }
  return null;
}

function readableDate(text: string): string {
  if (!/^\d{4}-\d{2}-\d{2}(?:T[\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(text)) return text;
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return text;
  return text.length <= 10
    ? date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
    : date.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function largestRecordList(value: unknown, depth = 0): Record<string, unknown>[] {
  if (!value || typeof value !== 'object' || depth > 4) return [];
  if (Array.isArray(value)) {
    const records = value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item));
    if (records.length && records.some((record) => TITLE_KEYS.some((key) => plainValue(record[key])))) return records;
    return value.reduce<Record<string, unknown>[]>((best, item) => { const found = largestRecordList(item, depth + 1); return found.length > best.length ? found : best; }, []);
  }
  return Object.entries(value as Record<string, unknown>)
    .filter(([key]) => !/^(?:owners|permissions|lastModifyingUser|metadata|headers|payload|parts)$/i.test(key))
    .reduce<Record<string, unknown>[]>((best, [, item]) => { const found = largestRecordList(item, depth + 1); return found.length > best.length ? found : best; }, []);
}

/**
 * What a confirmed read found, as plain rows (a title and a date, sender or status) instead of the app's raw data.
 * Null when the result has no list of named items; the caller then shows only the one-line summary.
 */
export function readableResultRows(response: string, limit = 25): { rows: ReadableResultRow[]; total: number } | null {
  const marker = response.indexOf(RESULT_MARKER);
  if (marker < 0) return null;
  const raw = response.slice(marker + RESULT_MARKER.length).trim();
  const fenced = /^```(?:json)?\s*\n([\s\S]*?)\n```/i.exec(raw);
  let data: unknown;
  try { data = JSON.parse(fenced ? fenced[1] : raw); } catch { return null; }
  const records = largestRecordList(data);
  const rows = records.map((record) => {
    const title = TITLE_KEYS.map((key) => plainValue(record[key])).find(Boolean);
    if (!title) return null;
    const detail = DETAIL_KEYS.map((key) => plainValue(record[key])).find(Boolean);
    return detail ? { title, detail: readableDate(detail) } : { title };
  }).filter((row): row is ReadableResultRow => Boolean(row));
  return rows.length ? { rows: rows.slice(0, limit), total: rows.length } : null;
}
