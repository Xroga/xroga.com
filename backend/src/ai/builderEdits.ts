/**
 * Targeted edits for the builder: the model names the lines to change instead of rewriting a file. The matching rules
 * follow Aider's edit blocks (Apache-2.0) and Pi's edit tool (MIT): exact lines first, then lines that differ only in
 * trailing space, typographic punctuation or one uniform indent. A change that fits no place or several is not guessed.
 */
export interface Edit { search: string; replace: string }

const BLOCK = /^<{5,9} SEARCH[ \t]*\n([\s\S]*?)^={5,9}[ \t]*\n([\s\S]*?)^>{5,9} REPLACE[ \t]*$/gm;

/** The edits in one fenced block, or undefined when the block is a whole file. */
export function readEdits(body: string): Edit[] | undefined {
  if (!/^<{5,9} SEARCH[ \t]*$/m.test(body)) return;
  return [...body.matchAll(BLOCK)].map(([, search, replace]) => ({ search: search!.replace(/\n$/, ''), replace: replace!.replace(/\n$/, '') }));
}

const plain = (line: string) => line.trimEnd().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/ /g, ' ');
const indentOf = (line: string) => /^[ \t]*/.exec(line)![0];

function places(lines: string[], wanted: string[], same: (line: string, want: string) => boolean): number[] {
  const found: number[] = [];
  for (let at = 0; at + wanted.length <= lines.length; at++) if (wanted.every((want, i) => same(lines[at + i]!, want))) found.push(at);
  return found;
}

/** The indent the model left out, when it is the same for every line of the place; otherwise undefined. */
function missingIndent(lines: string[], wanted: string[], at: number): string | undefined {
  const added = new Set<string>();
  for (let i = 0; i < wanted.length; i++) {
    const have = lines[at + i]!, want = wanted[i]!;
    if (!want.trim()) continue;
    if (!plain(have).endsWith(plain(want))) return;
    added.add(have.slice(0, plain(have).length - plain(want).length));
  }
  const [indent, ...others] = [...added];
  return indent !== undefined && !others.length && /^[ \t]*$/.test(indent) ? indent : undefined;
}

/** The lines of the file that look most like the ones asked for, so the next try can copy them. */
function closest(lines: string[], wanted: string[]): string {
  const want = new Set(wanted.map((line) => line.trim()).filter(Boolean));
  let best = 0, at = -1;
  for (let i = 0; i < lines.length; i++) {
    const score = lines.slice(i, i + wanted.length).filter((line) => want.has(line.trim())).length;
    if (score > best) { best = score; at = i; }
  }
  return at < 0 ? '' : lines.slice(at, at + Math.min(wanted.length, 8)).join('\n').slice(0, 500);
}

/** A line of three dots stands for lines left as they are (Aider's edit blocks). */
const GAP = /^[ \t]*(?:\.\.\.|…)[ \t]*$/m;

/** Each stretch between the dots is its own edit. Undefined when the two sides do not skip the same way. */
function aroundGaps(content: string, edit: Edit): { content: string } | { problem: string } | undefined {
  const search = edit.search.split(GAP), replace = edit.replace.split(GAP);
  if (search.length < 2 || search.length !== replace.length) return;
  const piece = (text: string) => text.replace(/^\n/, '').replace(/\n$/, '');
  let done = content;
  for (let at = 0; at < search.length; at++) {
    const part = { search: piece(search[at]!), replace: piece(replace[at]!) };
    if (!part.search.trim()) { if (part.replace.trim()) return; continue; }
    if (part.search === part.replace) continue;
    const result = applyEdit(done, part);
    if ('problem' in result) return result;
    done = result.content;
  }
  return { content: done };
}

export function applyEdit(content: string, edit: Edit): { content: string } | { problem: string } {
  // A file with Windows line endings keeps them (Pi's edit tool): it is matched without them and put back after.
  if (content.includes('\r\n')) {
    const done = applyEdit(content.replace(/\r\n/g, '\n'), edit);
    return 'content' in done ? { content: done.content.replace(/\n/g, '\r\n') } : done;
  }
  const lines = content.split('\n'), wanted = edit.search.split('\n');
  if (!edit.search.trim()) return { problem: 'the SEARCH part was empty' };
  let replacement = edit.replace === '' ? [] : edit.replace.split('\n');
  let found = places(lines, wanted, (line, want) => line === want);
  if (!found.length) found = places(lines, wanted, (line, want) => plain(line) === plain(want));
  if (!found.length) {
    found = places(lines, wanted, (line, want) => plain(line).trimStart() === plain(want).trimStart())
      .filter((at) => missingIndent(lines, wanted, at) !== undefined);
    if (found.length === 1) {
      const indent = missingIndent(lines, wanted, found[0]!)!;
      replacement = replacement.map((line) => (line.trim() ? indent + line : indentOf(line)));
    }
  }
  // A stray blank line above the search is a known slip (Aider).
  if (!found.length && wanted.length > 2 && !wanted[0]!.trim()) {
    const replace = edit.replace.split('\n');
    return applyEdit(content, { search: wanted.slice(1).join('\n'), replace: (replace[0]!.trim() ? replace : replace.slice(1)).join('\n') });
  }
  if (!found.length) {
    const skipped = aroundGaps(content, edit);
    if (skipped) return skipped;
    // The file already reads as asked, as after a reply that was sent twice (OpenCode's edit tool): nothing to redo.
    if (edit.replace.trim().length >= 40 && places(lines, replacement, (line, want) => plain(line) === plain(want)).length === 1) return { content };
  }
  if (found.length > 1) return { problem: `the SEARCH lines appear ${found.length} times; include more lines around them` };
  if (!found.length) {
    const near = closest(lines, wanted);
    return { problem: 'the SEARCH lines are not in the file' + (near ? `. The nearest lines are:\n${near}` : '') };
  }
  lines.splice(found[0]!, wanted.length, ...replacement);
  return { content: lines.join('\n') };
}

/** A comment standing in for code that was left out. */
export const LEFT_OUT = /^[ \t]*(?:\/\/|#|\/\*|<!--|\{\/\*)\s*(?:\.\.\.|…)?\s*(?:the )?(?:rest of|existing|previous|remaining|same as)\b[^\n]{0,60}?(?:code|file|unchanged|before|here|styles|content|logic|functions?)\b[^\n]*$|^[ \t]*(?:\/\/|#)\s*(?:\.\.\.|…)\s*$/im;
