// A tool's argument schema as the model needs to read it. The schema generator adds what only a validator uses: the draft marker, and the bounds of a safe integer on every
// whole number. Each tool is re-sent every turn, so the bytes are paid again and again; validation of the arguments is done by the extension, not by the model's reading.
const MAX_SAFE = 9007199254740991;

type Node = { type?: string; description?: string; properties?: Record<string, Node>; enum?: unknown[] };

/** An object's fields in one line: `url (the page address contains this), exists{role, name} (an element is on the page), …`. Names and meanings stay; the repeated boilerplate goes. */
function fieldsLine(node: Node, depth = 0): string {
  return Object.entries(node.properties ?? {}).map(([k, v]) => {
    const inner = v.type === 'object' && v.properties && depth < 2 ? `{${Object.keys(v.properties).join(', ')}}` : '';
    const kind = v.enum ? `: ${v.enum.map(String).join('|')}` : '';
    return `${k}${inner}${kind}${v.description ? ` (${v.description})` : ''}`;
  }).join('; ');
}

/** A postcondition object is the same in every acting tool (about 1.7 KB each, sent every turn): it is described once per tool in a line instead of as a nested schema. The extension still validates it exactly. */
const COLLAPSED = new Set(['expect']);

/** The ways of naming an element. Every tool that takes one (click, type, scroll, drag from/to, each fill_form field) spelled all of them out, about 20 times a request. */
const TARGET_KEYS = new Set(['ref', 'role', 'name', 'nth', 'within', 'selector', 'x', 'y']);

/** A choice between those forms becomes one object with every field still named and typed, and the forms said in a line. Null when it is any other kind of choice. */
function flatTarget(node: Record<string, unknown>): Record<string, unknown> | null {
  const any = node.anyOf as Array<{ type?: string; properties?: Record<string, Node & { type?: string }> }> | undefined;
  if (!any || any.length < 2 || !any.every(m => m.type === 'object' && m.properties && Object.keys(m.properties).every(k => TARGET_KEYS.has(k)))) return null;
  const properties: Record<string, unknown> = {};
  for (const m of any) for (const [k, v] of Object.entries(m.properties!)) properties[k] = { type: v.type };
  const forms = any.map(m => `{${Object.keys(m.properties!).join(', ')}}`).join(' or ');
  const says = typeof node.description === 'string' ? `${node.description}. ` : '';
  return {
    type: 'object',
    description: `${says}Give ONE of ${forms}: ref is from the latest observation; role and name must match one element (nth counts matches from 0, within is a ref or \`dialog "Name"\`)${'x' in properties ? '; x, y are CSS pixels of the last screenshot' : ''}.`,
    properties,
    additionalProperties: false,
  };
}

export function leanSchema<T>(schema: T): T {
  if (Array.isArray(schema)) return schema.map(leanSchema) as unknown as T;
  if (!schema || typeof schema !== 'object') return schema;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(schema as Record<string, unknown>)) {
    if (k === '$schema') continue;
    if ((k === 'minimum' && v === -MAX_SAFE) || (k === 'maximum' && v === MAX_SAFE)) continue;
    out[k] = leanSchema(v);
  }
  // Only a property called `expect` inside `properties` is collapsed, never a field of a user's own tool that happens to share the word.
  const props = out.properties as Record<string, Node> | undefined;
  if (props) {
    for (const name of COLLAPSED) {
      const n = props[name];
      if (n?.type === 'object' && n.properties) props[name] = { type: 'object', description: `${n.description ?? name}. Fields: ${fieldsLine(n)}` } as Node;
    }
  }
  return (flatTarget(out) ?? out) as T;
}
