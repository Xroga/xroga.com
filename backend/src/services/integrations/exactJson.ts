/** JavaScript rounds whole numbers above 2^53, so the id of an advert or a message would come back as another id. Such a
 * number is kept as its exact digits in text (the exact-JSON care of MCP Inspector, MIT; written here). */
export function parseExactJson(text: string): unknown {
  // Only a run of 16 digits can be affected, so ordinary answers keep the fast built-in reading.
  if (!/\d{16}/.test(text)) return JSON.parse(text);
  const exact = (_key: string, value: unknown, context?: { source?: string }) =>
    typeof value === 'number' && !Number.isSafeInteger(value) && /^-?\d+$/.test(context?.source ?? '') ? context!.source : value;
  return JSON.parse(text, exact as (key: string, value: unknown) => unknown);
}

/** Postgres refuses a whole save when its JSON holds half of an emoji (text cut at a fixed length) or a null character.
 * Only those characters are replaced; an escaped backslash before the same letters is ordinary text and stays. */
export function storableJson(body: string): string {
  if (!/\\u(?:0000|d[89a-f])/i.test(body)) return body;
  return body.replace(/\\(?:u(d[89ab][0-9a-f]{2})\\u(d[c-f][0-9a-f]{2})|u0000|ud[89a-f][0-9a-f]{2}|[\s\S])/gi, (whole, high?: string) =>
    high ? whole : /^\\u0000$/.test(whole) ? '' : /^\\ud/i.test(whole) ? '\ufffd' : whole);
}

/** The way back: digits that were kept as text go out as an exact number where the tool's own schema asks for a number. */
export function withExactNumbers<T>(value: T, schema: unknown): T {
  const rule = (schema && typeof schema === 'object' ? schema : {}) as { type?: unknown; properties?: Record<string, unknown>; items?: unknown };
  const types = [rule.type].flat();
  if (typeof value === 'string') {
    const number = /^-?[1-9]\d{15,}$/.test(value) && !types.includes('string') && (types.includes('integer') || types.includes('number'));
    return number ? (JSON as unknown as { rawJSON(text: string): T }).rawJSON(value) : value;
  }
  if (Array.isArray(value)) return (rule.items ? value.map((item) => withExactNumbers(item, rule.items)) : value) as T;
  if (!value || typeof value !== 'object' || !rule.properties) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, withExactNumbers(item, rule.properties![key])])) as T;
}
