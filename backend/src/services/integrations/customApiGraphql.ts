// A person's own API that speaks GraphQL. Such an API describes itself, so its actions are read from the API and each becomes one
// ordinary operation of customApi.ts: the same classes, the same approval, the same key handling. (The mapping of root fields to
// tools follows executor, MIT; written here without its libraries, no code copied.)
type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json => !!value && typeof value === 'object' && !Array.isArray(value);

export interface GraphqlCall {
  kind: 'query' | 'mutation';
  /** The one field this operation calls. Without it (the API does not describe itself) the caller writes the fields at the top. */
  field?: string;
  /** The fields around it, for an API that groups its changes: ["customers"] for customers { delete(id: 1) }. */
  path?: string[];
  /** What it gives back can itself make changes, so its name does not say all that it does. */
  open?: true;
  /** The arguments of the field with their GraphQL types, as "ID!" or "[String!]". */
  args: Array<{ name: string; type: string }>;
  /** What is asked for when the caller does not say; empty for a field that gives a plain value. */
  select?: string;
}
export interface GraphqlOperation { name: string; description: string; call: GraphqlCall; schema: Json; required: boolean }

/** The name of the argument that says what to give back. */
export const GIVE_BACK = 'returnFields';
const question = (levels: number) => {
  const type = `${'kind name ofType{'.repeat(levels)}kind name${'}'.repeat(levels)}`, value = `name description type{${type}} defaultValue`;
  // The name every GraphQL tool gives this question; services with a limit on depth know it by that.
  return `query IntrospectionQuery{__schema{queryType{name} mutationType{name} types{kind name fields{name description args{${value}} type{${type}}} inputFields{${value}} enumValues{name}}}}`;
};
/** The whole question, then a shallower one for a service that limits how deep a question may go; three levels hold "[Item!]!". */
export const DESCRIBE_YOURSELF = [question(6), question(3)] as const;

/** An address that names GraphQL itself, as such APIs do: graphql.example.com or example.com/graphql. */
export const looksLikeGraphql = (url: URL): boolean => /(?:^|[./_-])g(?:raph)?ql(?:[./_-]|$)/i.test(url.host + url.pathname);

/** A field that does something, by its first word: "delete" and "sendInvite", not "deletedAt". */
const ACTS = /^(?:add|create|insert|upsert|update|edit|set|delete|remove|destroy|purge|clear|archive|cancel|close|send|post|publish|share|invite|grant|revoke|pay|charge|refund|transfer|execute|run|trigger|reset|start|stop)(?=[A-Z_]|$)/;

interface Ref { kind: string; name?: string | null; ofType?: Ref | null }
interface Value { name: string; description?: string | null; type: Ref; defaultValue?: string | null }
interface Field { name: string; description?: string | null; args: Value[]; type: Ref }
interface Type { kind: string; name: string; fields: Field[]; inputFields: Value[]; enumValues: string[] }

const NAME = /^[_A-Za-z]\w*$/;
const named = (ref: Ref): Ref => ref.ofType ? named(ref.ofType) : ref;
const isList = (ref: Ref): boolean => ref.kind === 'LIST' || (ref.kind === 'NON_NULL' && !!ref.ofType && isList(ref.ofType));
const written = (ref: Ref): string => ref.kind === 'NON_NULL' ? `${written(ref.ofType!)}!` : ref.kind === 'LIST' ? `[${written(ref.ofType!)}]` : ref.name ?? '';
const needed = (value: Value) => value.type.kind === 'NON_NULL' && (value.defaultValue === null || value.defaultValue === undefined);
const composite = (ref: Ref) => ['OBJECT', 'INTERFACE', 'UNION'].includes(named(ref).kind);

function soundRef(ref: unknown, depth = 0): ref is Ref {
  if (!isRecord(ref) || depth > 8) return false;
  return ref.kind === 'NON_NULL' || ref.kind === 'LIST' ? soundRef(ref.ofType, depth + 1) : typeof ref.name === 'string' && NAME.test(ref.name);
}
const values = (list: unknown): Value[] => (Array.isArray(list) ? list : []).filter((one): one is Value & Json => isRecord(one) && typeof one.name === 'string' && NAME.test(one.name) && soundRef(one.type));

/** The JSON form of an argument. A type that holds itself, or a very large one, is left open; the API checks it anyway. */
function inputSchema(ref: Ref, types: Map<string, Type>, left: { fields: number }, seen: readonly string[] = []): Json {
  if (ref.kind === 'NON_NULL') return inputSchema(ref.ofType!, types, left, seen);
  if (ref.kind === 'LIST') return { type: 'array', items: inputSchema(ref.ofType!, types, left, seen) };
  const name = ref.name!, type = types.get(name);
  if (type?.kind === 'ENUM') return { type: 'string', enum: type.enumValues };
  if (type?.kind === 'INPUT_OBJECT') {
    if (seen.includes(name) || seen.length > 5 || left.fields <= 0) return { type: 'object', description: `GraphQL ${name}` };
    left.fields -= type.inputFields.length;
    const must = type.inputFields.filter(needed).map(field => field.name);
    return { type: 'object', properties: Object.fromEntries(type.inputFields.map(field => [field.name, described(field, inputSchema(field.type, types, left, [...seen, name]))])),
      ...(must.length ? { required: must } : {}) };
  }
  return name === 'Int' ? { type: 'integer' } : name === 'Float' ? { type: 'number' } : name === 'Boolean' ? { type: 'boolean' }
    : name === 'String' || name === 'ID' ? { type: 'string' } : { description: `GraphQL ${name}` };
}
const described = (value: Value, schema: Json): Json => value.description?.trim() ? { ...schema, description: value.description.replace(/\s+/g, ' ').trim().slice(0, 200) } : schema;

/** A useful answer without being asked: the plain values, those of the things beside them, and where a list goes on. */
function usualFields(type: Type | undefined, types: Map<string, Type>, depth: number, room: { left: number }, most = 40, change = false): string {
  const open = (type?.fields ?? []).filter(field => !field.args.some(needed) && !(change && ACTS.test(field.name)));
  const plain = open.filter(field => !composite(field.type)).slice(0, most).map(field => field.name);
  room.left -= plain.length;
  const parts = [...plain];
  const lists = open.some(field => field.name === 'nodes') ? ['nodes', 'pageInfo'] : open.some(field => field.name === 'edges') ? ['edges', 'pageInfo'] : undefined;
  for (const field of open) {
    if (!composite(field.type) || depth <= 0 || room.left <= 0) continue;
    if (lists && !lists.includes(field.name)) continue;
    const target = types.get(named(field.type).name ?? '');
    const connection = target?.fields.some(one => one.name === 'pageInfo') ?? false;
    // Beside plain values only single things are followed; a list there can be long and slow.
    if (!lists && plain.length && (isList(field.type) || connection)) continue;
    const wrapper = lists || !plain.length || connection;
    const inner = usualFields(target, types, wrapper ? depth : depth - 1, wrapper ? { left: room.left } : room, wrapper ? 40 : 8, change);
    if (inner && inner !== '__typename') parts.push(`${field.name}{${inner}}`);
    room.left -= 4;
    if (wrapper && !lists) depth -= 1;
  }
  return parts.join(' ') || (type ? '__typename' : '');
}

/** The operations of a GraphQL API from its own description, or undefined when the text is something else. */
export function graphqlOperations(description: unknown): GraphqlOperation[] | undefined {
  const top = isRecord(description) ? (isRecord(description.data) ? description.data : description) : {};
  const schema = top.__schema;
  if (!isRecord(schema) || !Array.isArray(schema.types)) return undefined;
  const types = new Map<string, Type>();
  for (const one of schema.types) {
    if (!isRecord(one) || typeof one.name !== 'string' || typeof one.kind !== 'string') continue;
    types.set(one.name, { kind: one.kind, name: one.name, inputFields: values(one.inputFields),
      fields: values(one.fields).map(field => ({ ...field, args: values((field as unknown as Json).args) })),
      enumValues: (Array.isArray(one.enumValues) ? one.enumValues : []).flatMap(item => isRecord(item) && typeof item.name === 'string' ? [item.name] : []) });
  }
  const operations: GraphqlOperation[] = [];
  // Groups that hold each other would be walked without end: the walk stops at the most actions an API keeps.
  let visits = 0;
  const take = (kind: GraphqlCall['kind'], from: Type | undefined, path: string[]) => {
    for (const field of from?.fields ?? []) {
      if (operations.length >= 5000 || (visits += 1) > 20_000) return;
      if (field.name.startsWith('__') || field.args.some(arg => arg.name === GIVE_BACK)) continue;
      const within = types.get(named(field.type).name ?? '');
      // Changes grouped under a name are each an operation of their own, so each is classed by what it does.
      if (kind === 'mutation' && !field.args.length && !isList(field.type) && within?.kind === 'OBJECT' && path.length < 4) { take(kind, within, [...path, field.name]); continue; }
      const open = kind === 'mutation' && !!within && (/mutations?$/i.test(within.name) || within.fields.some(one => ACTS.test(one.name)));
      const left = { fields: 150 }, output = named(field.type), target = types.get(output.name ?? '');
      const select = open ? '__typename' : composite(field.type) ? usualFields(target, types, 2, { left: 60 }, 40, kind === 'mutation') || '__typename' : undefined;
      const more = (target?.fields ?? []).filter(one => composite(one.type)).map(one => `${one.name}${one.args.length ? `(${one.args.map(arg => arg.name).join(', ')})` : ''}`).join(', ');
      const must = field.args.filter(needed).map(arg => arg.name);
      operations.push({ name: [...path, field.name].join(' '), description: field.description ?? '', required: must.length > 0,
        call: { kind, field: field.name, ...(path.length ? { path } : {}), ...(open ? { open } : {}), args: field.args.map(arg => ({ name: arg.name, type: written(arg.type) })), ...(select ? { select } : {}) },
        schema: { type: 'object', additionalProperties: false, ...(must.length ? { required: must } : {}), properties: {
          ...Object.fromEntries(field.args.map(arg => [arg.name, described(arg, inputSchema(arg.type, types, left))])),
          ...(select ? { [GIVE_BACK]: { type: 'string', description: `The fields to give back, in GraphQL, without the outer braces. Left out: ${select.slice(0, 900)}${more ? `. Also there, each with {fields}: ${more.slice(0, 600)}` : ''}` } } : {}),
        } } });
    }
  };
  for (const [kind, root] of [['query', schema.queryType], ['mutation', schema.mutationType]] as const) take(kind, types.get(isRecord(root) ? String(root.name) : ''), []);
  return operations;
}

/** Two operations for a GraphQL API that keeps its description to itself. */
export const UNDESCRIBED: GraphqlOperation[] = (['query', 'mutation'] as const).map(kind => ({
  name: `graphql_${kind === 'query' ? 'read' : 'change'}`, required: true, call: { kind, args: [] },
  description: kind === 'query' ? 'Read data with a GraphQL query' : 'Change data with a GraphQL mutation',
  schema: { type: 'object', additionalProperties: false, required: [GIVE_BACK], properties: {
    [GIVE_BACK]: { type: 'string', description: `The fields of the ${kind} in GraphQL, without the outer braces and with their arguments written in place, for example: ${kind === 'query' ? 'orders(first: 10) { nodes { id name } }' : 'updateItem(id: "1", title: "Lamp") { id title }'}` } } },
}));

/**
 * The fields to give back, checked to be only that. Every bracket is closed in the order it was opened and none closes what is
 * around them, so a read stays a read: no second operation can be written behind it. Undefined when it is anything else.
 */
export function onlyFields(text: string): string | undefined {
  let fields = text.trim();
  if (fields.startsWith('{') && fields.endsWith('}')) fields = fields.slice(1, -1).trim();
  if (!fields || fields.length > 100_000 || fields.includes('"""')) return undefined;
  const bare = fields.replace(/"(?:[^"\\\r\n]|\\.)*"/g, ' 0 ');
  if (!/^[\w\s,:.!$@|&=\-+(){}[\]]*$/.test(bare)) return undefined;
  const open: string[] = [];
  for (const mark of bare.match(/[(){}[\]]/g) ?? []) {
    if ('({['.includes(mark)) open.push(mark);
    else if (open.pop() !== ({ ')': '(', '}': '{', ']': '[' } as Record<string, string>)[mark]) return undefined;
  }
  return open.length ? undefined : fields;
}

/** The body of one call, or undefined when an argument is missing, unknown or not what it should be. */
export function graphqlBody(call: GraphqlCall, args: Json, required: readonly string[] = []): Json | undefined {
  const known = new Map(call.args.map(arg => [arg.name, arg.type]));
  if (Object.keys(args).some(name => name !== GIVE_BACK && !known.has(name)) || required.some(name => args[name] === undefined || args[name] === null)) return undefined;
  const wanted = typeof args[GIVE_BACK] === 'string' && args[GIVE_BACK].trim() ? onlyFields(args[GIVE_BACK]) : call.select;
  if (!call.field) return typeof args[GIVE_BACK] === 'string' && wanted ? { query: `${call.kind} { ${wanted} }` } : undefined;
  if (call.select && !wanted) return undefined;
  // What a change gives back is only read: a field there that takes arguments, or is named as an action, could be another change.
  const back = (wanted ?? '').replace(/"(?:[^"\\\r\n]|\\.)*"/g, '');
  if (call.kind === 'mutation' && call.field && !call.open && (back.includes('(') || (back.match(/\w+/g) ?? []).some(name => ACTS.test(name)))) return undefined;
  const used = call.args.filter(arg => args[arg.name] !== undefined);
  const around = call.path ?? [];
  return {
    query: `${call.kind} ${used.length ? `(${used.map(arg => `$${arg.name}: ${arg.type}`).join(', ')}) ` : ''}{ ${around.map(name => `${name} { `).join('')}${call.field}${used.length ? `(${used.map(arg => `${arg.name}: $${arg.name}`).join(', ')})` : ''}${wanted && call.select ? ` { ${wanted} }` : ''}${' }'.repeat(around.length)} }`,
    ...(used.length ? { variables: Object.fromEntries(used.map(arg => [arg.name, args[arg.name]])) } : {}),
  };
}

/**
 * GraphQL answers "200 OK" to a failure too. What was given is returned with what went wrong beside it; when nothing was given,
 * `failed` says why. `before` is true when the API refused before it did anything, which only an answer without "data" proves.
 */
export function openGraphqlAnswer(call: GraphqlCall, answer: unknown): { data?: unknown; failed?: unknown[]; before?: boolean } {
  if (!isRecord(answer)) return { data: answer };
  const errors = Array.isArray(answer.errors) && answer.errors.length ? answer.errors : undefined;
  let given: unknown = isRecord(answer.data) ? answer.data : undefined;
  if (call.field) for (const name of [...(call.path ?? []), call.field]) if (isRecord(given) && Object.keys(given).length === 1) given = given[name];
  const empty = given === undefined || given === null || (isRecord(given) && !call.field && Object.values(given).every(one => one === null));
  if (errors && empty) return { failed: errors, before: !('data' in answer) };
  return { data: errors ? { result: given, errors } : given === undefined ? answer : given };
}
