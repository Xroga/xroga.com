/**
 * A small program of steps the model sends in one reply (DeepSeek calls this programmatic tool calling): a later step uses
 * what an earlier one returned, and one step is done for each thing in a list, without asking the model in between. Every
 * call inside is still an ordinary call: described, allowed or refused, and recorded on its own.
 *
 *   {"tool":"list","args":{"path":"C:\\in"},"as":"files"}
 *   {"each":"{{files.entries}}","do":[{"tool":"document","args":{"path":"{{item.path}}"}}]}
 *   {"tool":"write","args":{"path":"C:\\out.txt","text":"{{texts}}"}}          with "as":"texts" beside "each"
 */
export interface Call { tool: string; args?: Record<string, unknown>; as?: string; /** Adds its result to this list, for the steps after a loop. */ into?: string; keep?: Record<string, unknown>; /** The steps that follow it in the same part, when parts run side by side. */ after?: Call[] }
export interface Each { each: unknown; do: Array<Call | Each>; as?: string; into?: string; keep?: Record<string, unknown> }
export type Line = Call | Each;

const NAME = /\{\{\s*([\p{L}\p{N}_$.-]+)\s*\}\}/gu;

const printed = (value: unknown): value is { output: string } => value !== null && typeof value === 'object' && 'exitCode' in value && typeof (value as { output?: unknown }).output === 'string';
/** Without the line end that would spoil a path. */
const text = (result: { output: string }) => result.output.replace(/[\r\n]+$/, '');

function look(path: string, known: Record<string, unknown>): unknown {
  let value: unknown = known;
  for (const part of path.split('.')) {
    // A command's result stands for what it printed; what prints JSON can be looked into like any other result.
    if (printed(value)) { if (part === 'output') { value = text(value); continue; } if (!Object.hasOwn(value, part)) value = text(value); }
    if (typeof value === 'string') try { value = JSON.parse(value); } catch { /* said below */ }
    if (value === null || typeof value !== 'object' || !Object.hasOwn(value, part)) throw new Error(`"${path}" is not in the earlier results`);
    value = (value as Record<string, unknown>)[part];
  }
  return printed(value) ? text(value) : value;
}

/** Puts earlier results in the places that name them. A value alone in its place keeps its kind (a number, a list). */
export function fill(value: unknown, known: Record<string, unknown>): unknown {
  if (typeof value === 'string') {
    const [whole] = value.matchAll(NAME);
    // Two braces also belong to templates the person asked for: only a name this program knows is replaced.
    const ours = (path: string) => Object.hasOwn(known, path.split('.')[0]!);
    if (whole && whole[0] === value.trim() && ours(whole[1]!)) return look(whole[1]!, known);
    return value.replace(NAME, (text, path: string) => {
      if (!ours(path)) return text;
      const found = look(path, known);
      return typeof found === 'string' ? found : JSON.stringify(found);
    });
  }
  if (Array.isArray(value)) return value.map(item => fill(item, known));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fill(item, known)]));
  return value;
}

/** Whether a piece of a command ends inside quotes. Anything that makes that hard to say gives "unknown". */
function quoting(before: string, posix: boolean): 'outside' | 'inside' | 'unknown' {
  if (/[#`\u2018-\u201f]|[@$]['"]|<<|\$[({]|--%/.test(before)) return 'unknown';
  let quote = '';
  for (let at = 0; at < before.length; at += 1) {
    const char = before[at]!;
    if (posix && char === '\\' && quote !== "'") at += 1;
    else if (quote) { if (char === quote) quote = ''; } else if (char === "'" || char === '"') quote = char;
  }
  return quote ? 'inside' : 'outside';
}

/** Characters that cannot end, escape or expand anything within quotes, and one single argument without any. */
const PLAIN = /^[\p{L}\p{N} ._:\\/@+=,~-]*$/u, ONE = /^[\p{L}\p{N}_./\\][\p{L}\p{N}._:\\/+-]*$/u;

/**
 * The arguments of a call with earlier results in place. In a command a result is data, never part of the command: a file
 * named `a'; Remove-Item x` stays a name. As an argument of its own (with or without quotes around it) it is quoted here;
 * anywhere inside other quotes or text only plain characters are let through.
 */
export function fillCall(tool: string, args: Record<string, unknown>, known: Record<string, unknown>, posix = false): Record<string, unknown> {
  if (tool !== 'run' || typeof args.command !== 'string') return fill(args, known) as Record<string, unknown>;
  const { command, ...rest } = args as { command: string };
  let text = '', last = 0;
  for (const match of command.matchAll(NAME)) {
    const path = match[1]!;
    if (!Object.hasOwn(known, path.split('.')[0]!)) continue;
    const found = look(path, known), value = typeof found === 'string' ? found : JSON.stringify(found);
    let from = match.index, to = from + match[0].length;
    if (/['"]/.test(command[from - 1] ?? '') && command[to] === command[from - 1]) { from -= 1; to += 1; }
    const state = quoting(command.slice(0, from), posix);
    if (state === 'outside' && /^[\s=(,]?$/.test(command[from - 1] ?? '') && /^[\s),;|]?$/.test(command[to] ?? '')) {
      // Windows PowerShell also reads typographic quotes as quotes.
      if (args.on && /['\u2018-\u201b]/.test(value)) throw new Error(`"${path}" has a quote in it and cannot be used in a command on another computer; use a file action`);
      text += `${command.slice(last, from)}'${posix ? value.replace(/'/g, "'\\''") : value.replace(/['\u2018-\u201b]/g, '$&$&')}'`;
    } else {
      // Judged at the value itself, not at the quote before it. To bash a backslash at the end would escape what follows.
      if ((posix && value.includes('\\')) || !(quoting(command.slice(0, match.index), posix) === 'inside' ? PLAIN : ONE).test(value)) throw new Error(`"${path}" has characters that would change the command; use {{${path}}} as an argument of its own, outside quotes, and it is quoted for you`);
      text += `${command.slice(last, from)}${command.slice(from, match.index)}${value}${command.slice(match.index + match[0].length, to)}`;
    }
    last = to;
  }
  return { ...fill(rest, known) as Record<string, unknown>, command: text + command.slice(last) };
}

/** A list as it is, or in a command's output: JSON, or one thing on each line. */
function listed(value: unknown): unknown[] {
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { value = (value as string).split(/\r?\n/).map(line => line.trim()).filter(Boolean); }
  }
  if (Array.isArray(value)) return value;
  // A result that holds one list means that list; anything else is a list of one (PowerShell writes one thing without brackets).
  const lists = value !== null && typeof value === 'object' ? Object.values(value).filter(Array.isArray) : [];
  if (lists.length > 1) throw new Error('"each" was given a result with several lists: name the one to use, as in {{name.entries}}');
  return lists[0] ?? (value === undefined || value === null ? [] : [value]);
}

/** Turns the first line into ordinary calls, one round at a time. Gives the call to make now and what is left after it. */
export function advance(lines: Line[], results: Record<string, unknown>, posix = false): { call?: Call; rest: Line[] } {
  let rest = [...lines];
  while (rest.length) {
    const line = rest.shift()!;
    const known = { ...results, ...line.keep };
    if (!('each' in line)) return { call: { ...line, args: fillCall(line.tool, line.args ?? {}, known, posix) }, rest };
    const list = listed(fill(line.each, known));
    if (line.as) results[line.as] = [];
    rest = [...list.flatMap((item, index) => {
      // One object for all steps of a round, so that a round which fails can be left without ending the others.
      const keep = { ...line.keep, item, index };
      return line.do.map((step, at) => ({ ...step, keep, ...(line.as && at === line.do.length - 1 ? { into: line.as } : {}) }));
    }), ...rest];
  }
  return { rest };
}
