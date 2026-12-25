/**
 * The arguments chosen for a connected app's tool, checked against that tool's own schema before it is called, so a wrong
 * field name or a missing one is put right by the model and not discovered by the app. Every problem is told at once. Only
 * the form of a value is ever changed here ("5" for a whole number, one item for a list): a name, a recipient or an
 * amount is never guessed. The method is OpenConnector's and Context7's; the code is Xroga's own.
 */
import { closest } from '../../ai/textRank.js';

type Json = Record<string, unknown>;
const obj = (value: unknown): Json | undefined => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : undefined);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

function resolve(root: Json, value: unknown): Json {
  let node = obj(value);
  for (let hops = 0; node && typeof node.$ref === 'string' && hops < 8; hops++) {
    if (!node.$ref.startsWith('#/')) return {};
    let at: unknown = root, path = node.$ref.slice(2);
    try { path = decodeURIComponent(path); } catch { /* written plainly */ }
    for (const part of path.split('/')) at = Array.isArray(at) ? at[Number(part)] : obj(at)?.[part.replace(/~1/g, '/').replace(/~0/g, '~')];
    node = obj(at);
  }
  return node ?? {};
}

const typesOf = (schema: Json): string[] => (typeof schema.type === 'string' ? [schema.type] : list(schema.type).filter((item): item is string => typeof item === 'string'));
const kindOf = (value: unknown): string => (value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value === 'number' && Number.isInteger(value) ? 'integer' : typeof value);
const fits = (types: readonly string[], value: unknown): boolean => !types.length || types.includes(kindOf(value)) || (kindOf(value) === 'integer' && types.includes('number'));

/** The same value in the form the schema asks for, when there is only one way to read it. */
function formed(types: readonly string[], value: unknown): unknown {
  if (fits(types, value)) return value;
  if (typeof value === 'string') {
    const text = value.trim();
    if ((types.includes('integer') && /^-?\d{1,15}$/.test(text)) || (types.includes('number') && /^-?\d{1,15}(\.\d{1,10})?$/.test(text))) return Number(text);
    if (types.includes('boolean') && /^(true|false)$/i.test(text)) return text.toLowerCase() === 'true';
    if (types.includes('object') || types.includes('array')) {
      try { const parsed: unknown = JSON.parse(text); if (fits(types, parsed)) return parsed; } catch { /* it is not a list or an object written as text */ }
    }
  }
  if (types.length === 1 && types[0] === 'string' && (typeof value === 'number' || typeof value === 'boolean')) return String(value);
  if (types.includes('array') && value !== null && !Array.isArray(value)) return [value];
  return value;
}

export interface ArgumentCheck { arguments: Json; problems: string[] }

export function checkArguments(schema: unknown, args: Json): ArgumentCheck {
  const root = obj(schema);
  if (!root) return { arguments: args, problems: [] };
  const problems: string[] = [];
  const visit = (raw: unknown, given: unknown, at: string, depth: number): unknown => {
    const rule = resolve(root, raw);
    if (depth > 10) return given;
    const choices = [...list(rule.anyOf), ...list(rule.oneOf)].map((choice) => resolve(root, choice));
    if (choices.length) {
      // One of several forms: the first that takes the value is used, and only a value none of them takes is a problem.
      for (const choice of choices) {
        const before = problems.length;
        const value = visit(choice, given, at, depth + 1);
        if (problems.length === before) return value;
        problems.length = before;
      }
      problems.push(`${at || 'arguments'} matches none of its allowed forms`);
      return given;
    }
    const types = typesOf(rule);
    const value = formed(types, given);
    if (!fits(types, value)) { problems.push(`${at || 'arguments'} must be ${types.join(' or ')}, not ${kindOf(given)}`); return given; }
    const allowed = list(rule.enum);
    if (allowed.length && !allowed.some((item) => item === value)) {
      const same = typeof value === 'string' ? allowed.filter((item) => typeof item === 'string' && item.toLowerCase() === value.toLowerCase()) : [];
      if (same.length === 1) return same[0];
      problems.push(`${at} must be one of ${allowed.slice(0, 30).map((item) => JSON.stringify(item)).join(', ')}`);
      return value;
    }
    if (typeof value === 'number') {
      if (typeof rule.minimum === 'number' && value < rule.minimum) problems.push(`${at} must be at least ${rule.minimum}`);
      if (typeof rule.maximum === 'number' && value > rule.maximum) problems.push(`${at} must be at most ${rule.maximum}`);
    }
    if (Array.isArray(value)) return rule.items && !Array.isArray(rule.items) ? value.map((item, index) => visit(rule.items, item, `${at}[${index}]`, depth + 1)) : value;
    const record = obj(value), fields = obj(rule.properties);
    if (!record || !fields) return value;
    const name = (key: string) => (at ? `${at}.${key}` : key);
    const known = Object.keys(fields), needed = list(rule.required).filter((key): key is string => typeof key === 'string');
    const next: Json = {};
    for (const [key, item] of Object.entries(record)) {
      if (Object.hasOwn(fields, key)) {
        const field = resolve(root, fields[key]);
        // A null for something optional means it was left out.
        if (item === null && !needed.includes(key) && field.nullable !== true && !typesOf(field).includes('null') && !list(field.anyOf).concat(list(field.oneOf)).some((choice) => typesOf(resolve(root, choice)).includes('null'))) continue;
        next[key] = visit(fields[key], item, name(key), depth + 1);
      } else {
        next[key] = item;
        if (known.length && !obj(rule.additionalProperties) && rule.additionalProperties !== true && !rule.patternProperties) {
          const near = closest(key, known, 1, 0.4)[0];
          problems.push(`${name(key)} is not a field of this tool${near ? `; did you mean ${name(near)}` : ''}`);
        }
      }
    }
    for (const key of needed) if (next[key] === undefined && obj(fields[key])?.default === undefined) problems.push(`${name(key)} is required and missing`);
    return next;
  };
  const checked = obj(visit(root, args, '', 0)) ?? args;
  return { arguments: checked, problems: [...new Set(problems)].slice(0, 20) };
}

/**
 * Checks each reply of the model that picks a tool. The first time something is wrong the model is told all of it and
 * asked again; after that the best form is passed on, since the app's own answer is then the most exact one there is.
 */
export function argumentGate(tools: ReadonlyArray<{ slug: string; inputSchema?: unknown }>): (slug: string, args: Json) => { arguments: Json; error?: string } {
  let told = false;
  return (slug, args) => {
    const { arguments: next, problems } = checkArguments(tools.find((tool) => tool.slug === slug)?.inputSchema, args);
    if (!problems.length || told) return { arguments: next };
    told = true;
    return { arguments: next, error: `the arguments do not fit ${slug}: ${problems.join('; ')}. Use only what the request and the evidence give; leave out an optional field you have no value for.` };
  };
}

/**
 * A tool's schema in the room there is, always whole JSON. It was cut in the middle of the text, which hid the fields after
 * the cut, required ones included. Here the words go first (examples, then long descriptions), then the inside of
 * optional fields; a field's name, type and whether it is required are kept to the last.
 */
export function compactSchema(schema: unknown, room: number): unknown {
  const size = (value: unknown) => JSON.stringify(value)?.length ?? 0;
  if (!obj(schema) || size(schema) <= room) return schema ?? {};
  const trim = (value: unknown, words: number, depth: number, inProperties = false): unknown => {
    if (Array.isArray(value)) return value.map((item) => trim(item, words, depth));
    const record = obj(value);
    if (!record) return value;
    if (depth <= 0 && !inProperties) return Object.fromEntries(Object.entries({ type: record.type ?? (record.properties ? 'object' : undefined), enum: list(record.enum).length ? list(record.enum).slice(0, 12) : undefined, required: record.required }).filter(([, item]) => item !== undefined));
    return Object.fromEntries(Object.entries(record).flatMap(([key, item]) => {
      if (inProperties) return [[key, trim(item, words, depth - 1)]];
      if (/^(examples?|title|\$schema|\$id|\$comment|markdownDescription|deprecated|x-.*)$/.test(key)) return [];
      if (key === 'description') return typeof item === 'string' && words > 0 ? [[key, item.length > words ? `${item.slice(0, words)}…` : item]] : [];
      if (key === 'enum' && Array.isArray(item)) return [[key, item.slice(0, 60)]];
      return [[key, trim(item, words, key === 'properties' || key === '$defs' || key === 'definitions' ? depth : depth - 1, key === 'properties' || key === '$defs' || key === 'definitions')]];
    }));
  };
  for (const [words, depth] of [[300, 20], [120, 20], [60, 6], [0, 6], [0, 3]] as const) {
    const next = trim(schema, words, depth);
    if (size(next) <= room) return next;
  }
  // Hundreds of fields: the required ones with their form, and every other one by name.
  const fields = obj(obj(schema)!.properties) ?? {}, needed = list(obj(schema)!.required).map(String);
  const kept = Object.fromEntries(needed.filter((key) => Object.hasOwn(fields, key)).map((key) => [key, trim(resolve(obj(schema)!, fields[key]), 60, 2)]));
  const others = Object.keys(fields).filter((key) => !needed.includes(key));
  const result = { type: 'object', properties: kept, required: needed, optionalFieldNames: [] as string[] };
  let left = room - size(result);
  for (const name of others) { if (left < name.length + 3) break; result.optionalFieldNames.push(name); left -= name.length + 3; }
  return result;
}
