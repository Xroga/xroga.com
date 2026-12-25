/** Reading code as text, shared by the rules that look for weak places. */
export const lineAt = (body: string, at: number) => { let line = 1; for (let i = 0; i < at; i += 1) if (body.charCodeAt(i) === 10) line += 1; return line; };
export const literal = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The text of a call's first argument (or all of it), from just after its opening bracket. */
export function argument(body: string, from: number, all = false, most = 2_000): string {
  let depth = 0, quote = '';
  for (let i = from; i < Math.min(body.length, from + most); i += 1) {
    const letter = body[i]!;
    if (quote) { if (letter === '\\') i += 1; else if (letter === quote) quote = ''; continue; }
    if (letter === '"' || letter === "'" || letter === '`') quote = letter;
    else if ('([{'.includes(letter)) depth += 1;
    else if (')]}'.includes(letter)) { if (!depth) return body.slice(from, i); depth -= 1; }
    else if (letter === ',' && !depth && !all) return body.slice(from, i);
  }
  return '';
}
/** The parts of a list of values, split at its own commas. */
export function parts(text: string): string[] {
  const out: string[] = [];
  for (let at = 0; at <= text.length;) { const one = argument(`${text},`, at, false, text.length + 2); out.push(one.trim()); at += one.length + 1; }
  return out;
}
