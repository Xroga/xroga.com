/**
 * What a source file is made of, and one part of it by name or by lines, so a file too long to show whole can still be
 * read and changed where it matters. It goes by the indentation code is written with, so it needs no parser and works
 * for any formatted language. Reading by symbol is how Serena works and the outline is ast-grep's idea; the code is
 * Xroga's. The same file is kept in backend/src/ai and frontend/src/lib, for repositories and for attached ZIPs.
 */
export interface Part { name: string; line: number; end: number; text: string; parts: Part[] }

const ACCESS = '(?:(?:export|default|declare|public|private|protected|internal|static|final|abstract|sealed|override|virtual|async|pub(?:\\([^)]*\\))?|unsafe|partial|open|data|inline|suspend|readonly)\\s+)*';
const TOP = new RegExp(`^${ACCESS}(function\\*?|class|interface|enum|namespace|module|struct|trait|impl(?:<[^>]*>)?|object|record|protocol|extension|type|def|func|fun|fn|const|let|var|val|mod)\\s+(?:\\([^)]*\\)\\s*)?(?:self\\.)?([A-Za-z_$][\\w$]*)`);
const TABLE = /^create\s+(?:or\s+replace\s+)?(?:unique\s+)?(?:table|view|materialized\s+view|function|policy|trigger|index|type)\s+(?:if\s+not\s+exists\s+)?"?([\w.]+)/i;
const METHOD = new RegExp(`^${ACCESS}(?:(?:get|set)\\s+|\\*\\s*)?(?:[\\w$][\\w$<>\\[\\],.?]*\\s+)?(#?[A-Za-z_$][\\w$]*)\\s*(?:<[^>]*>)?\\(`);
const HELD = new RegExp(`^${ACCESS}(#?[A-Za-z_$][\\w$]*)\\s*(?:(?::[^=]+)?=|:)\\s*(?:async\\s*)?(?:\\(|function\\b|[\\w$]+\\s*=>)`);
const NOT_METHOD = /^(?:if|for|while|switch|catch|return|else|do|try|with|throw|await|new|super|yield|assert|elif|except|print|using|lock|when|match|constructor$)$/;
const HOLDS = /^(?:class|interface|enum|namespace|module|struct|trait|impl|object|record|protocol|extension|mod|type)/;
const indent = (line: string) => /^[ \t]*/.exec(line)![0].replace(/\t/g, '    ').length;

/** The last line of what starts at `from`: everything deeper than it, with the bracket that closes it. */
function endOf(lines: readonly string[], from: number): number {
  const at = indent(lines[from]!);
  let end = from;
  for (let i = from + 1; i < lines.length; i++) {
    const line = lines[i]!;
    if (!line.trim()) continue;
    if (indent(line) > at) { end = i; continue; }
    if (indent(line) < at || !/^\s*(?:[)\]}>]|\{|end\b)/.test(line)) break;
    end = i;
    // `) {` and a lone `{` open the body; a bracket that opens nothing closes it.
    if (!/[({[:,]\s*$|=>\s*$/.test(line)) break;
  }
  return end;
}

/** The definitions of a file in order, each with those directly inside it. Lines count from 1. */
export function partsOf(content: string): Part[] {
  const lines = content.split('\n');
  const within = (from: number, to: number, inside: boolean, deep: number): Part[] => {
    const found: Part[] = [];
    let level: number | undefined;
    for (let i = from; i <= to; i++) {
      const line = lines[i]!, text = line.trim();
      if (!text || /^(?:[{}]|\/\/|\*|\/\*|#(?!\w)|@|--)/.test(text)) continue;
      level ??= indent(line);
      if (indent(line) !== level) continue;
      const top = TOP.exec(text), method = inside && !top ? METHOD.exec(text) ?? HELD.exec(text) : null;
      const name = top?.[2] ?? TABLE.exec(text)?.[1] ?? (method && (method[1] === 'constructor' || !NOT_METHOD.test(method[1]!)) ? method[1] : undefined);
      if (!name) continue;
      const end = Math.min(endOf(lines, i), to);
      const holds = top && (HOLDS.test(top[1]!) || (/^(?:const|let|var|val)$/.test(top[1]!) && /\{\s*$/.test(text) && !/=>\s*\{\s*$|\)\s*\{\s*$/.test(text)));
      found.push({ name, line: i + 1, end: end + 1, text: text.replace(/\s*[{=:(]\s*$/, ''), parts: holds && deep < 3 && end > i ? within(i + 1, end - (/^\s*[)\]}]/.test(lines[end]!) ? 1 : 0), true, deep + 1) : [] });
      i = end;
    }
    return found;
  };
  return within(0, lines.length - 1, false, 0);
}

/** `Class.method` or a name anywhere in the file. */
export function findPart(parts: readonly Part[], name: string): Part | undefined {
  const [first, ...rest] = name.split(/[./]/).filter(Boolean);
  const all = (list: readonly Part[]): Part[] => list.flatMap((part) => [part, ...all(part.parts)]);
  const found = all(parts).find((part) => part.name === first && (!rest.length || findPart(part.parts, rest.join('.'))));
  return found && rest.length ? findPart(found.parts, rest.join('.')) : found;
}

/** What stands around a line, such as `Cart.total`. */
export function around(parts: readonly Part[], line: number): { name: string; part: Part } | undefined {
  const part = parts.find((one) => line >= one.line && line <= one.end);
  if (!part) return;
  const deeper = around(part.parts, line);
  return deeper ? { name: `${part.name}.${deeper.name}`, part: deeper.part } : { name: part.name, part };
}

/** One line for each definition, with where it stands. */
export function outlineLines(parts: readonly Part[], most: number, lead = '  '): string[] {
  const out: string[] = [];
  // Functions and classes before single lines, with room kept for what is inside them.
  const room = parts.some((part) => part.parts.length) ? Math.ceil(most * 2 / 3) : most;
  const top = parts.length <= room ? parts : [...parts].sort((a, b) => Number(b.end > b.line) - Number(a.end > a.line)).slice(0, room).sort((a, b) => a.line - b.line);
  let left = most - top.length;
  for (const part of top) {
    out.push(`${lead}${part.text.slice(0, 120)}  [${part.line}${part.end > part.line ? `-${part.end}` : ''}]`);
    const inside = part.parts.slice(0, Math.max(0, left));
    left -= inside.length;
    for (const one of inside) out.push(`${lead}  ${one.text.slice(0, 90)}  [${one.line}]`);
  }
  return out;
}

/** `src/big.ts#save`, `src/big.ts#Cart.save` or `src/big.ts:120-240`. */
export function partAsked(item: string): { path: string; name?: string; from?: number; to?: number } | undefined {
  const lines = /^(.+?):(\d{1,7})(?:-(\d{1,7}))?$/.exec(item);
  if (lines) return { path: lines[1]!, from: Number(lines[2]), to: Number(lines[3] ?? Number(lines[2]) + 200) };
  const name = /^(.+?)#([A-Za-z_$#][\w$#./]*)$/.exec(item);
  return name ? { path: name[1]!, name: name[2] } : undefined;
}

/** The asked part of a file as the model is shown it, or why it cannot be. */
export function readPart(item: string, content: string, room: number): string {
  const asked = partAsked(item)!, lines = content.split('\n'), parts = partsOf(content);
  let from = asked.from ?? 0, to = asked.to ?? 0;
  if (asked.name) {
    const part = findPart(parts, asked.name);
    if (!part) return `${asked.path} defines nothing named ${asked.name}. It holds:\n${outlineLines(parts, 60).join('\n')}`;
    from = part.line;
    // The comment and the decorators above it belong to it.
    while (from > 1 && /^\s*(?:\/\/|\*|\/\*|#|@|--)/.test(lines[from - 2]!)) from--;
    to = part.end;
  }
  from = Math.max(1, Math.min(from, lines.length));
  to = Math.max(from, Math.min(to, lines.length));
  let body = lines.slice(from - 1, to).join('\n'), cut = '';
  if (body.length > room) { body = body.slice(0, body.lastIndexOf('\n', room) + 1 || room); to = from + body.split('\n').length - 2; cut = ` It goes on; ask for ${asked.path}:${to + 1}-${to + 300} for more.`; }
  return `${item} (lines ${from}-${to} of ${lines.length}).${cut}\n\`\`\`\n${body.replace(/\n$/, '')}\n\`\`\``;
}

/** The parts of a file in which a text stands, for a file too long to give whole. */
export function partsHolding(path: string, content: string, text: string, room: number, most = 3): string {
  const lines = content.split('\n'), low = text.toLowerCase(), parts = partsOf(content), taken = new Set<string>(), out: string[] = [];
  // Where it is defined comes before where it is mentioned.
  const at = lines.flatMap((line, index) => (line.toLowerCase().includes(low) ? [index + 1] : []));
  const own = findPart(parts, text);
  for (const line of own ? [own.line, ...at] : at) {
    const inside = around(parts, line);
    const item = inside && inside.part.end - inside.part.line < 400 ? `${path}#${inside.name}` : `${path}:${Math.max(1, line - 15)}-${line + 25}`;
    if (taken.has(item) || [...taken].some((one) => { const seen = partAsked(one)!; return seen.from !== undefined && line >= seen.from && line <= seen.to!; })) continue;
    if (taken.size >= most || room < 400) break;
    taken.add(item);
    const shown = readPart(item, content, Math.min(room, 20_000));
    out.push(shown);
    room -= shown.length;
  }
  return out.join('\n\n');
}
