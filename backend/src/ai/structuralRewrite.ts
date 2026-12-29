/**
 * One rule that changes every place of the same shape: the model writes `oldCall($A, $$$REST)` and what it becomes, and
 * Xroga finds the places. It matches code by its tokens and brackets, so spacing, line breaks, text inside strings and
 * comments never mislead it. The placeholder form ($NAME for one piece, $$$NAME for any number) is the one ast-grep
 * (MIT) made known; the matcher is Xroga's own, needs no parser per language, and refuses what it cannot be sure of.
 */
import { readEdits, type Edit } from './builderEdits.js';

type Kind = 'word' | 'number' | 'string' | 'punct';
interface Token { kind: Kind; text: string; start: number; end: number; /** A line break stands before it. */ line: boolean; /** The index of the bracket that closes it. */ close?: number }
/** A rule, and what must hold for a place besides its shape. */
export interface Rule extends Edit { only?: string[] }
interface Piece extends Token { hole?: { name: string; many: boolean } }

/** Source files whose comments and strings are understood here. Others are left alone. */
const C_LIKE = /\.(?:[cm]?[jt]sx?|vue|svelte|java|kt|kts|cs|go|rs|swift|c|h|cc|cpp|hpp|m|scala|dart|php|css|scss|less)$/i;
const HASH = /\.(?:py|rb|sh|ya?ml|toml|php)$/i;
const SQL = /\.sql$/i;
export const canRewrite = (path: string) => C_LIKE.test(path) || HASH.test(path) || SQL.test(path);

const PAIRS: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
const LONG = ['>>>=', '...', '===', '!==', '**=', '<<=', '>>=', '&&=', '||=', '??=', '=>', '==', '!=', '<=', '>=', '&&', '||', '??', '?.', '++', '--', '+=', '-=', '*=', '/=', '%=', '->', '::', '**'];
/** Words after which a value starts, so a slash there opens a regular expression and not a division. */
const BEFORE_VALUE = new Set(['return', 'typeof', 'case', 'in', 'of', 'delete', 'void', 'throw', 'new', 'else', 'do', 'yield', 'await']);
/** Words that begin or join statements. One placeholder never swallows them. */
const STATEMENT = new Set(['const', 'let', 'var', 'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'return', 'throw', 'try', 'catch', 'finally', 'import', 'export', 'function', 'class', 'def', 'fn', 'func', 'break', 'continue']);

const WORD = /\$\$\$[A-Z_][A-Z0-9_]*|[\p{L}_$@#][\p{L}\p{N}_$]*/uy, NUMBER = /\d[\w.]*/y, REGEX = /\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/[a-z]*/y;
const here = (shape: RegExp, source: string, at: number) => { shape.lastIndex = at; return shape.exec(source)?.[0]; };

/** The tokens of a source text, or undefined when its brackets do not pair, which means it was not understood. */
export function tokenize(source: string, path: string): { tokens: Token[]; comments: Array<{ start: number; end: number }> } | undefined {
  const tokens: Token[] = [], comments: Array<{ start: number; end: number }> = [], open: number[] = [];
  const cLike = C_LIKE.test(path), hash = HASH.test(path), sql = SQL.test(path), style = /\.(?:css|scss|less)$/i.test(path);
  const script = /\.(?:[cm]?[jt]sx?|vue|svelte)$/i.test(path), python = /\.py$/i.test(path);
  let at = 0, line = false;
  const push = (kind: Kind, end: number) => {
    const token: Token = { kind, text: source.slice(at, end), start: at, end, line };
    if (kind === 'punct' && PAIRS[token.text]) open.push(tokens.length);
    else if (kind === 'punct' && (token.text === ')' || token.text === ']' || token.text === '}')) {
      const opener = open.pop();
      if (opener === undefined || PAIRS[tokens[opener]!.text] !== token.text) return false;
      tokens[opener]!.close = tokens.length;
    }
    tokens.push(token);
    at = end;
    line = false;
    return true;
  };
  const comment = (end: number) => { comments.push({ start: at, end }); if (source.slice(at, end).includes('\n')) line = true; at = end; };
  const endOfLine = () => { const end = source.indexOf('\n', at); return end < 0 ? source.length : end; };
  const until = (mark: string, from: number) => { const end = source.indexOf(mark, from); return end < 0 ? source.length : end + mark.length; };
  while (at < source.length) {
    const char = source[at]!, two = source.slice(at, at + 2);
    if (char === '\n') { line = true; at++; continue; }
    if (/\s/.test(char)) { at++; continue; }
    if (cLike && !style && two === '//' || hash && char === '#' || sql && two === '--') { comment(endOfLine()); continue; }
    if ((cLike || sql) && two === '/*') { comment(until('*/', at + 2)); continue; }
    if (script && source.startsWith('<!--', at)) { comment(until('-->', at + 4)); continue; }
    if (python && (source.startsWith('"""', at) || source.startsWith("'''", at))) { if (!push('string', until(source.slice(at, at + 3), at + 3))) return; continue; }
    if (char === '"' || char === "'") {
      let end = at + 1;
      while (end < source.length && source[end] !== char && source[end] !== '\n') end += source[end] === '\\' ? 2 : 1;
      // An apostrophe in the text of a page opens nothing.
      if (!push(source[end] === char ? 'string' : 'punct', source[end] === char ? end + 1 : at + 1)) return;
      continue;
    }
    if (char === '`' && (script || /\.go$/i.test(path))) {
      let end = at + 1, depth = 0;
      while (end < source.length && (depth || source[end] !== '`')) {
        if (source[end] === '\\') { end += 2; continue; }
        if (script && source.startsWith('${', end)) { depth++; end += 2; continue; }
        if (depth && source[end] === '{') depth++;
        if (depth && source[end] === '}') depth--;
        end++;
      }
      if (!push('string', Math.min(end + 1, source.length))) return;
      continue;
    }
    const word = here(WORD, source, at);
    if (word) { if (!push('word', at + word.length)) return; continue; }
    const number = here(NUMBER, source, at);
    if (number) { if (!push('number', at + number.length)) return; continue; }
    if (script && char === '/') {
      const before = tokens.at(-1);
      const value = !before || (before.kind === 'punct' && !/^[)\]}]$|^>$/.test(before.text)) || (before.kind === 'word' && BEFORE_VALUE.has(before.text));
      const regex = value && before?.text !== '<' ? here(REGEX, source, at) : undefined;
      if (regex) { if (!push('string', at + regex.length)) return; continue; }
    }
    const long = LONG.find((mark) => source.startsWith(mark, at));
    if (!push('punct', at + (long?.length ?? 1))) return;
  }
  return open.length ? undefined : { tokens, comments };
}

const HOLE = /^(\$\$\$|\$)([A-Z_][A-Z0-9_]*)$/;
const NAMES = /\$\$\$([A-Z_][A-Z0-9_]*)|\$([A-Z_][A-Z0-9_]*)/g;

/** What the rule looks for, or why it cannot be used. */
function pieces(pattern: string, path: string): Piece[] | { problem: string } {
  const read = tokenize(pattern, path);
  if (!read?.tokens.length) return { problem: read ? 'the pattern is empty' : 'the brackets of the pattern do not pair' };
  const found = read.tokens.map((token): Piece => {
    const hole = token.kind === 'word' ? HOLE.exec(token.text) : null;
    return hole ? { ...token, hole: { name: hole[2]!, many: hole[1] === '$$$' } } : token;
  });
  if (found.every((piece) => piece.hole)) return { problem: 'the pattern has only placeholders; write the code around them' };
  if (found.at(-1)!.hole) return { problem: 'the pattern ends with a placeholder, so where it stops is not known; add the text that follows it, such as ; or )' };
  if (found[0]!.hole?.many) return { problem: 'the pattern starts with a $$$ placeholder; start it with code or one $ placeholder' };
  return found;
}

const JOINS = /^(?:[.?:=+\-*/%&|^,<>]|\?\.|&&|\|\||\?\?|=>|===?|!==?|->|::)/;
const POSTFIX = /^(?:\.|\?\.|\(|\[)$/;

export interface Rewritten { content: string; count: number; /** Places that fit but were left, and why. */ left: string[] }

type Condition = { inside: boolean; not: boolean; pieces: Piece[] } | { name: string; not: boolean; kinds: string[] };
/** `inside: …`, `not inside: …`, `has: …`, `not has: …` with a pattern, and `where $A is string or "x"`. The relations are ast-grep's. */
function conditions(lines: readonly string[], path: string, named: ReadonlySet<string>): Condition[] | { problem: string } {
  const found: Condition[] = [];
  for (const line of lines) {
    const around = /^(not )?(inside|has):\s*(\S.*)$/s.exec(line), where = /^where \$+([A-Z_][A-Z0-9_]*) is (not )?(\S.*)$/s.exec(line);
    if (around) {
      const wanted = pieces(around[3]!, path);
      if ('problem' in wanted) return { problem: `in “${line.slice(0, 80)}” ${wanted.problem}` };
      found.push({ inside: around[2] === 'inside', not: !!around[1], pieces: wanted });
    } else if (where) {
      const kinds = where[3]!.split(/\s+or\s+/).map((kind) => kind.trim());
      if (!named.has(where[1]!) || where[1]!.startsWith('_')) return { problem: `“${line.slice(0, 80)}” names something the pattern does not capture` };
      if (kinds.some((kind) => !/^(?:string|number|name|"[^"]*"|'[^']*')$/.test(kind))) return { problem: `“${line.slice(0, 80)}” can ask for string, number, name or a "text"` };
      found.push({ name: where[1]!, not: !!where[2], kinds });
    } else return { problem: `the condition “${line.slice(0, 80)}” is not understood` };
  }
  return found;
}

/** The words of a name, however it is joined: `userID`, `user_id` and `user-id` are the same two. */
const wordsOf = (name: string) => name.replace(/([\p{Ll}\d])(\p{Lu})/gu, '$1 $2').replace(/(\p{Lu}+)(\p{Lu}\p{Ll})/gu, '$1 $2').split(/[^\p{L}\p{N}$]+/u).filter(Boolean);
const upperFirst = (word: string) => word.slice(0, 1).toUpperCase() + word.slice(1).toLowerCase();
/** Another writing of what was captured, for `let $B = snake $A`. The kinds are those of ast-grep's transforms. */
const WRITINGS: Record<string, (text: string) => string> = {
  camel: (text) => wordsOf(text).map((word, index) => (index ? upperFirst(word) : word.toLowerCase())).join(''),
  pascal: (text) => wordsOf(text).map(upperFirst).join(''),
  snake: (text) => wordsOf(text).join('_').toLowerCase(),
  kebab: (text) => wordsOf(text).join('-').toLowerCase(),
  constant: (text) => wordsOf(text).join('_').toUpperCase(),
  upper: (text) => text.toUpperCase(),
  lower: (text) => text.toLowerCase(),
  text: (text) => (/^(['"`])[\s\S]*\1$/.test(text) ? text.slice(1, -1) : text),
};
interface Writing { name: string; from: string; as: string; cut?: string }
const LET = /^let \$+([A-Z_][A-Z0-9_]*) = (?:([a-z]+) )?\$+([A-Z_][A-Z0-9_]*)(?: without "([^"]+)")?$/;
function writings(lines: readonly string[], named: Set<string>): { made: Writing[]; rest: string[] } | { problem: string } {
  const made: Writing[] = [], rest: string[] = [];
  for (const line of lines) {
    if (!line.startsWith('let ')) { rest.push(line); continue; }
    const [, name, as = 'text', from, cut] = LET.exec(line) ?? [];
    if (!name || !from || !WRITINGS[as]) return { problem: `“${line.slice(0, 80)}” is not understood; write it like: let $B = snake $A` };
    if (!named.has(from) || from.startsWith('_')) return { problem: `“${line.slice(0, 80)}” names something the pattern does not capture` };
    if (named.has(name)) return { problem: `“${line.slice(0, 80)}” gives a name that is already taken` };
    named.add(name);
    made.push({ name, from, as: /^let \$+\w+ = [a-z]+ /.test(line) ? as : '', ...(cut ? { cut } : {}) });
  }
  return { made, rest };
}

/** Applies one rule to one file. Places inside a changed place are changed too, once. `told` hears where each place starts. */
export function rewrite(content: string, path: string, rule: Rule, told?: (start: number) => void): Rewritten | { problem: string } {
  const wanted = pieces(rule.search, path);
  if ('problem' in wanted) return wanted;
  const named = new Set(wanted.flatMap((piece) => (piece.hole ? [piece.hole.name] : [])));
  const written = writings(rule.only ?? [], named);
  if ('problem' in written) return written;
  for (const [, many, one] of rule.replace.matchAll(NAMES)) {
    const name = (many ?? one)!;
    if (!named.has(name) || name.startsWith('_')) return { problem: `the new code uses $${name}, which the pattern does not capture` };
  }
  const asked = conditions(written.rest, path, named);
  if ('problem' in asked) return asked;
  // Most files hold nothing of the rule: they are told apart by its first plain word, without being read closely.
  const word = wanted.find((piece) => !piece.hole && piece.kind === 'word')?.text;
  if (word && !content.includes(word)) return { content, count: 0, left: [] };
  const read = tokenize(content, path);
  if (!read) return { content, count: 0, left: word ? [`${path} was not changed: its brackets do not pair, so it could not be read safely`] : [] };
  const { tokens, comments } = read;
  let steps = 0;
  type Found = Map<string, { from: number; to: number }>;

  const text = (from: number, to: number) => tokens.slice(from, to).map((token) => token.text).join('\u0000');
  const keep = (held: Found, name: string, from: number, to: number): Found | undefined => {
    if (name.startsWith('_')) return held;
    const before = held.get(name);
    // The same name twice must stand for the same code.
    if (before) return text(before.from, before.to) === text(from, to) ? held : undefined;
    return new Map(held).set(name, { from, to });
  };
  /** One value: a name or literal with everything called on it, or a bracketed group. */
  const operand = (from: number): number | undefined => {
    const first = tokens[from];
    if (!first || (first.kind === 'word' && (STATEMENT.has(first.text) || BEFORE_VALUE.has(first.text)))) return;
    if (first.kind === 'punct' && first.close === undefined) return;
    return first.close === undefined ? from + 1 : first.close + 1;
  };
  const match = (wanted: readonly Piece[], want: number, at: number, held: Found, depth: number): { end: number; held: Found } | undefined => {
    if (++steps > 4_000_000) return;
    if (want === wanted.length) return { end: at, held };
    const piece = wanted[want]!;
    const token = tokens[at];
    if (!piece.hole) {
      if (!token || token.text !== piece.text || token.kind !== piece.kind) return;
      const inner = piece.kind !== 'punct' ? 0 : PAIRS[piece.text] ? 1 : /^[)\]}]$/.test(piece.text) ? -1 : 0;
      return match(wanted, want + 1, at + 1, held, depth + inner);
    }
    const { name, many } = piece.hole;
    if (want === 0) {
      let end = operand(at);
      while (end !== undefined) {
        const kept = keep(held, name, at, end);
        const rest = kept && match(wanted, 1, end, kept, depth);
        if (rest) return rest;
        const next = tokens[end];
        if (!next || !(next.text === '.' || next.text === '?.' || ((next.text === '(' || next.text === '[') && !next.line))) return;
        end = next.close !== undefined ? next.close + 1 : tokens[end + 1]?.kind === 'word' ? end + 2 : undefined;
      }
      return;
    }
    // The shortest stretch that lets the rest fit. It never leaves the brackets it is in.
    for (let end = many ? at : at + 1; ; ) {
      if (!many && end === at + 1) {
        const first = tokens[at];
        if (!first || /^(?:[)\]},;]|=>)$/.test(first.text) || (!depth && STATEMENT.has(first.text))) return;
        if (first.close !== undefined) end = first.close + 1;
      }
      const kept = keep(held, name, at, end);
      const rest = kept && match(wanted, want + 1, end, kept, depth);
      if (rest) return rest;
      const next = tokens[end];
      if (!next || (next.kind === 'punct' && /^[)\]}]$/.test(next.text))) return;
      if (next.text === ';' && !(many && depth)) return;
      if (!many && next.text === ',') return;
      if (!depth && next.kind === 'word' && STATEMENT.has(next.text)) return;
      // Outside brackets a new line is a new statement, unless the code clearly goes on.
      if (!depth && next.line && !JOINS.test(next.text) && !(end > at && JOINS.test(tokens[end - 1]!.text))) return;
      end = next.close !== undefined ? next.close + 1 : end + 1;
    }
  };

  const first = wanted[0]!, last = wanted.at(-1)!, second = wanted[1];
  /** Whether an `if`, `for` and the like stands earlier on the line of each token. Read once: a file can be one long line. */
  const under: boolean[] = [];
  for (let at = 0, seen = false; at < tokens.length; at++) {
    if (tokens[at]!.line) seen = false;
    under.push(seen);
    if (/^(?:if|for|while|switch|match|guard)$/.test(tokens[at]!.text)) seen = true;
  }
  const rows = [0];
  for (let at = content.indexOf('\n'); at >= 0; at = content.indexOf('\n', at + 1)) rows.push(at + 1);
  /** The spaces before the line that holds this place. */
  const leadOf = (offset: number): string => {
    let low = 0, high = rows.length - 1;
    while (low < high) { const middle = (low + high + 1) >> 1; if (rows[middle]! <= offset) low = middle; else high = middle - 1; }
    let end = rows[low]!;
    while (content[end] === ' ' || content[end] === '\t') end++;
    return content.slice(rows[low]!, end);
  };
  /** Whether what stands around the place makes it a different thing from what the rule describes. */
  const standsAlone = (from: number, end: number): boolean => {
    const before = tokens[from - 1], after = tokens[end];
    if (before && (before.text === '.' || before.text === '?.' || before.text === '::' || before.text === '->') && first.text !== '.' ) return false;
    if (before && !before.line && /^(?:function|def|func|fn|fun|class|interface|enum|struct|trait)$/.test(before.text)) return false;
    // `a - $X === y` is not about $X alone: a placeholder that opens a comparison or sum must open the whole value.
    if (first.hole && second && !POSTFIX.test(second.text) && before && !/^(?:[=(,;{}[?:]|=>|&&|\|\||\?\?|return|case)$/.test(before.text) && !tokens[from]!.line) return false;
    if (last.kind !== 'punct' && after && !after.line && POSTFIX.test(after.text)) return false;
    if (last.text === ')' && after) {
      const starts = !before || /^[;{}]$/.test(before.text) || /^(?:public|private|protected|static|async|override|get|set|abstract|final)$/.test(before.text);
      const controlled = under[from]!;
      // `name(args) {` and `name(args): Type` declare it; they do not call it.
      if (after.text === '{' && !after.line && !controlled && first.kind === 'word' && !first.hole) return false;
      if (after.text === ':' && starts && !controlled && first.kind === 'word' && !first.hole) return false;
    }
    return true;
  };

  /** Every place of a condition's pattern, found once for the file. */
  const spans = asked.map((one) => ('pieces' in one ? tokens.flatMap((_, at) => { const found = match(one.pieces, 0, at, new Map(), 0); return found ? [{ from: at, to: found.end }] : []; }) : []));
  const allowed = (from: number, end: number, held: Found) => asked.every((one, index) => {
    if ('pieces' in one) return one.not !== spans[index]!.some((span) => (one.inside ? span.from <= from && span.to >= end : span.from >= from && span.to <= end) && !(span.from === from && span.to === end));
    const range = held.get(one.name)!, single = range.to - range.from === 1 ? tokens[range.from]! : undefined;
    const whole = tokens.slice(range.from, range.to).map((token) => token.text).join('');
    return one.not !== one.kinds.some((kind) => (kind === 'string' || kind === 'number' ? single?.kind === kind : kind === 'name' ? single?.kind === 'word' && !/^(?:true|false|null|undefined|None|True|False)$/.test(single.text) : whole === kind.slice(1, -1) || (single?.kind === 'string' && whole.slice(1, -1) === kind.slice(1, -1))));
  });

  const left: string[] = [];
  let count = 0;
  const lineAt = (offset: number) => content.slice(0, offset).split('\n').length;
  /** The source from one token to another with every place inside it changed. */
  const changed = (from: number, to: number): string => {
    if (from >= to) return '';
    let out = '', copied = tokens[from]!.start;
    for (let at = from; at < to; ) {
      const found = fits(at) ? match(wanted, 0, at, new Map(), 0) : undefined;
      if (!found || found.end > to || !standsAlone(at, found.end) || !allowed(at, found.end, found.held)) { at++; continue; }
      const start = tokens[at]!.start, end = tokens[found.end - 1]!.end;
      told?.(start);
      const kept = [...found.held.values()].filter((range) => range.to > range.from).map((range) => [tokens[range.from]!.start, tokens[range.to - 1]!.end] as const);
      const lost = comments.find((note) => note.start >= start && note.end <= end && !kept.some(([a, b]) => note.start >= a && note.end <= b));
      if (lost) {
        left.push(`${path} line ${lineAt(start)} was not changed: a comment stands inside it and would be lost`);
        at++;
        continue;
      }
      const lead = leadOf(start);
      const becomes = filled(found.held, lead);
      out += content.slice(copied, start) + becomes;
      copied = end;
      count++;
      const before = tokens[at - 1]?.text ?? '', after = tokens[found.end]?.text ?? '';
      at = found.end;
      if (becomes.trim()) continue;
      // An item taken out of a list takes its comma along: `[, 1]` would be a hole, which is another value.
      if (/^[([{,]$/.test(before) && after === ',' && at < to && !content.slice(end, tokens[at]!.start).trim()) copied = tokens[at++]!.end;
      else if (before === ',' && /^[)\]}]$/.test(after)) out = out.replace(/,\s*$/, path.endsWith('.py') ? ',' : '');
      // And a line that held nothing else goes as a whole.
      let row = out.length, next = copied;
      while (row && /[ \t]/.test(out[row - 1]!)) row--;
      while (next < content.length && /[ \t\r]/.test(content[next]!)) next++;
      if ((!row ? from === 0 && !content.slice(0, tokens[0]!.start).trim() : out[row - 1] === '\n') && content[next] === '\n') { out = out.slice(0, row); copied = next + 1; }
      else if (copied > end) while (/[ \t]/.test(content[copied] ?? '')) copied++;
    }
    return out + content.slice(copied, tokens[to - 1]!.end);
  };
  const fits = (at: number) => first.hole !== undefined || (tokens[at]!.text === first.text && tokens[at]!.kind === first.kind);
  const filled = (held: Found, lead: string): string => {
    let out = '', copied = 0;
    const template = rule.replace.split('\n').map((line, index) => (index && line.trim() ? lead + line : line)).join('\n');
    /** A captured text by its name, as it stands or written the way a `let` line asks. */
    const valueOf = (name: string, stands: string): string => {
      const making = written.made.find((one) => one.name === name);
      if (making) {
        const text = valueOf(making.from, stands), cut = making.cut === undefined ? text : text.split(making.cut).join('');
        return making.as ? WRITINGS[making.as]!(cut) : cut;
      }
      const range = held.get(name)!, value = changed(range.from, range.to);
      // Several lines move together to where they now stand (ast-grep's indentation rule). A text over several lines is
      // left exactly as it is, since the spaces in it are part of it.
      if (!value.includes('\n') || tokens.slice(range.from, range.to).some((token) => token.kind === 'string' && token.text.includes('\n'))) return value;
      const start = tokens[range.from]!.start, was = leadOf(start);
      return was === stands ? value : value.split('\n').map((line, index) => (index && line.startsWith(was) ? stands + line.slice(was.length) : line)).join('\n');
    };
    for (const hole of template.matchAll(NAMES)) {
      const name = (hole[1] ?? hole[2])!;
      out += template.slice(copied, hole.index);
      copied = hole.index + hole[0].length;
      const row = template.slice(0, hole.index).split('\n');
      const value = valueOf(name, row.length > 1 ? /^[ \t]*/.exec(row.at(-1)!)![0] : lead);
      out += value;
      if (value) continue;
      // Nothing was captured: the comma that would have joined it goes too.
      const next = /^\s*,\s*/.exec(template.slice(copied));
      if (next) copied += next[0].length;
      else out = out.replace(/,\s*$/, '');
    }
    return out + template.slice(copied);
  };

  if (!tokens.length) return { content, count, left };
  let next: string;
  try { next = content.slice(0, tokens[0]!.start) + changed(0, tokens.length) + content.slice(tokens.at(-1)!.end); }
  catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return { content, count: 0, left: [`${path} was not changed: its code is nested too deeply to be read safely`] };
  }
  if (steps > 4_000_000) return { content, count: 0, left: [`${path} was not changed: the pattern fits too many ways there; make it more exact`] };
  return { content: next, count, left };
}

/** The rules of a reply, each written like an edit inside a ```rewrite block. */
export const rewriteBlocks = /^```rewrite[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm;

/** The rules in the body of such a block. Lines before an edit say where it holds. */
export function readRules(body: string): Rule[] | undefined {
  const edits = readEdits(body);
  if (!edits) return;
  const before = body.split(/^<{5,9} SEARCH[ \t]*$/m).slice(0, -1).map((part) => (part.split(/^>{5,9} REPLACE[ \t]*$/m).at(-1) ?? '').split('\n').map((line) => line.trim()).filter(Boolean));
  return edits.map((edit, index) => (before[index]?.length ? { ...edit, only: before[index] } : edit));
}

/** Applies every rule, in order, to every file. A rule that fits nowhere is told, never passed over. */
export function rewriteFiles(files: Readonly<Record<string, string>>, rules: readonly Rule[]): { changed: Record<string, string>; counts: number[]; problems: string[] } {
  const changed: Record<string, string> = {}, problems: string[] = [], counts: number[] = [];
  for (const rule of rules) {
    let count = 0, refused: string | undefined;
    for (const path of Object.keys(files)) {
      if (!canRewrite(path)) continue;
      const done = rewrite(changed[path] ?? files[path]!, path, rule);
      if ('problem' in done) { refused = done.problem; continue; }
      count += done.count;
      problems.push(...done.left);
      if (done.count && done.content !== (changed[path] ?? files[path])) changed[path] = done.content;
    }
    counts.push(count);
    if (refused && !count) problems.push(`The rewrite of “${rule.search.trim().slice(0, 120)}” was not made: ${refused}.`);
  }
  return { changed, counts, problems };
}
