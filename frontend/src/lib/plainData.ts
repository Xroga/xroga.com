/** Turns the technical shapes an app describes itself with into words a person can read. */

/** "spreadsheetId" and "SPREADSHEET_ID" both read "Spreadsheet ID". */
export function plainName(name: string): string {
  const words = name.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[_\-.\s]+/g, ' ').trim().toLowerCase()
    .replace(/\b(?:id|url|uri|html|csv|pdf|api|utc)s?\b/g, (word) => (/^(?:ids|urls|uris|pdfs|apis)$/.test(word) ? word.slice(0, -1).toUpperCase() + 's' : word.toUpperCase()));
  return words ? words[0]!.toUpperCase() + words.slice(1) : name;
}

export interface PlainField { name: string; kind: string; required: boolean; about?: string; choices?: string[] }
type Shape = { type?: unknown; properties?: Record<string, Shape>; items?: Shape; required?: unknown; description?: unknown; enum?: unknown; anyOf?: Shape[]; oneOf?: Shape[] };

const KINDS: Record<string, string> = { string: 'Text', integer: 'Whole number', number: 'Number', boolean: 'Yes or no', array: 'List', object: 'Details' };
function kindOf(shape: Shape): string {
  const type = [shape.type].flat().find((one): one is string => typeof one === 'string' && one !== 'null');
  if (!type) { const inner = (shape.anyOf ?? shape.oneOf)?.find((one) => one.type !== 'null'); return inner ? kindOf(inner) : 'Any value'; }
  if (type === 'array' && shape.items) { const inside = kindOf(shape.items); return inside === 'Any value' ? 'List' : inside.startsWith('List') ? 'List of lists' : `List of ${{ Text: 'texts', 'Whole number': 'numbers', Number: 'numbers', 'Yes or no': 'yes or no values', Details: 'entries' }[inside] ?? 'values'}`; }
  return KINDS[type] ?? 'Any value';
}

/** What an action asks for or gives back, needed things first. */
export function plainFields(schema: unknown): PlainField[] {
  const shape = (schema ?? {}) as Shape, needed = new Set(Array.isArray(shape.required) ? shape.required : []);
  return Object.entries(shape.properties ?? {}).map(([name, one]) => ({
    name: plainName(name), kind: kindOf(one ?? {}), required: needed.has(name),
    ...(typeof one?.description === 'string' && one.description.trim() ? { about: one.description.trim() } : {}),
    ...(Array.isArray(one?.enum) && one.enum.length ? { choices: one.enum.map(String) } : {}),
  })).sort((a, b) => Number(b.required) - Number(a.required));
}

/** Every value of a prepared action as its own line, so nothing that will be sent is left out of what is shown. */
export function plainValues(value: unknown, name = ''): Array<{ name: string; value: string }> {
  if (Array.isArray(value)) {
    if (!value.length) return [{ name, value: 'Empty list' }];
    if (value.every((one) => one === null || typeof one !== 'object')) return [{ name, value: value.map(shown).join(', ') }];
    return value.flatMap((one, at) => plainValues(one, `${name} ${at + 1}`.trim()));
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value);
    if (!entries.length) return [{ name, value: 'Nothing' }];
    return entries.flatMap(([key, one]) => plainValues(one, name ? `${name} › ${plainName(key)}` : plainName(key)));
  }
  return [{ name, value: shown(value) }];
}
const shown = (value: unknown): string => value === true ? 'Yes' : value === false ? 'No' : value === null || value === undefined || value === '' ? 'Empty' : String(value);
