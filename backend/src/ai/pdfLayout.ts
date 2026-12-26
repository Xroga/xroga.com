/**
 * What the place and size of the words on a PDF page say about them: headings, raised numbers, two columns printed side by
 * side, lines repeated on every page, words broken at a line's end, and a table that goes on over a page. The cases are the
 * ones MinerU and GROBID take care of; they read them from pictures of the page with trained models, this from the text the
 * file already holds, in milliseconds. The code is Xroga's.
 */
export interface Item { str: string; width?: number; transform: number[] }
export interface Line { text: string; size: number; /** Where each cell begins. */ at: number[] }

/** Letters set as one piece (ﬁ, ﬂ) are the letters they stand for: nobody searches for the piece. A hyphen that shows only at a line's end is kept for joining the lines. */
const clean = (text: string) => text.replace(/[\uFB00-\uFB06]/g, (one) => one.normalize('NFKC')).replace(/\u00AD(?=\S)/g, '').replace(/[\u200B\u2060\uFEFF]/g, '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/[^\S\n]+/g, ' ').trim();

/** The lines of a page in the order the file gives them. Words set far apart on one line are cells, and stay apart. */
export function linesOf(items: readonly Item[], view?: readonly number[]): Line[] {
  const lines: Array<{ text: string; at: number[]; sizes: Map<number, number>; y: number; size: number }> = [];
  let end = 0;
  for (const item of items) {
    const size = Math.abs(item.transform[0] || item.transform[3] || 10), x = item.transform[4]!, y = item.transform[5]!, gap = x - end;
    // Words nobody can see, too small to read or wholly off the page, are left out: they are a place to hide orders to an assistant.
    if (size < 1 || (view && (x > view[2]! + 2 || y > view[3]! + 2 || y < view[1]! - 2 || x + (item.width ?? 0) < view[0]! - 2))) continue;
    let line = lines.at(-1), text = item.str;
    const off = line ? y - line.y : 0;
    // A small raised or lowered piece right after a word belongs to it: 10^6, a footnote mark, H2O.
    const small = !!line && size < line.size * 0.85 && Math.abs(off) < line.size * 0.7 && gap > -line.size * 0.3 && gap < line.size * 0.5;
    const back = !!line && !small && line.size < size * 0.85 && lines.length === 1 && !line.text.trim();
    if (!line || back || (!small && Math.abs(off) > Math.max(size, line.size) * 0.3)) {
      line = { text: '', at: [x], sizes: new Map(), y, size };
      lines.push(line);
    } else if (gap > Math.max(size, line.size) * 1.5) { line.text += ' | '; line.at.push(x); }
    else if (small && off > line.size * 0.15 && /^\d/.test(text.trim()) && /[\p{L}\p{N})\]”"'.,;%]$/u.test(line.text)) text = '^' + text.trim();
    else if (gap > size * 0.15 && !/\s$/.test(line.text) && !/^\s/.test(text)) line.text += ' ';
    line.text += text;
    line.sizes.set(size, (line.sizes.get(size) ?? 0) + text.trim().length);
    if (!small) line.size = Math.max(line.size, size);
    end = x + (item.width ?? 0);
  }
  return lines.map((line) => ({ text: clean(line.text), at: line.at, size: [...line.sizes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? line.size })).filter((line) => line.text);
}

const cells = (line: Line) => line.text.split(' | ');

/**
 * A cell whose words did not fit went on below, in its own column. It is put back into its row, or the table would end
 * there. Only when the words themselves show that they go on: a small letter first, or an open end before them. A list set
 * in one column of a table stays a list.
 */
function wholeCells(lines: readonly Line[]): Line[] {
  const out: Line[] = [];
  for (const line of lines) {
    const row = out.at(-1), held = row ? cells(row) : [];
    const column = row && line.at.length === 1 && held.length > 1 && held.length === row.at.length ? row.at.findIndex((x) => Math.abs(x - line.at[0]!) <= 2) : -1;
    const before = held[column] ?? '';
    const goesOn = column > 0 && Math.abs(row!.size - line.size) < 0.6 && before.length >= 12 && /\s/.test(before) && !/[.!?:。]$/.test(before)
      && (/^\p{Ll}/u.test(line.text) || /[-\u00AD,(\/&]$|\b(?:and|or|of|the|to|for|with|in)$/i.test(before));
    if (!goesOn) { out.push(line); continue; }
    held[column] = /\p{L}\u00AD$/u.test(before) ? before.slice(0, -1) + line.text : /\p{L}-$/u.test(before) ? before + line.text : `${before} ${line.text}`;
    out[out.length - 1] = { ...row!, text: held.join(' | ') };
  }
  return out;
}

/**
 * Two, three or four columns of prose the file gives row by row are read one after the other. A table stays a table.
 * Where one column has ended or has a gap, each piece of a row still goes to the column it starts in.
 */
export function columnsApart(lines: readonly Line[]): Line[] {
  for (const count of [4, 3, 2]) {
    const split = lines.filter((line) => line.at.length === count && cells(line).length === count);
    if (split.length < 8) continue;
    // Where each column after the first starts, as most rows have it.
    const starts = [0];
    for (let column = 1; column < count; column++) {
      const seen = new Map<number, number>();
      for (const line of split) { const x = Math.round(line.at[column]! / 4); seen.set(x, (seen.get(x) ?? 0) + 1); }
      starts.push([...seen].sort((a, b) => b[1] - a[1])[0]![0] * 4);
    }
    const near = (x: number, column: number) => Math.abs(x - starts[column]!) <= 6;
    const full = split.filter((line) => starts.every((_, column) => !column || near(line.at[column]!, column)));
    const prose = starts.every((_, column) => full.reduce((sum, line) => sum + cells(line)[column]!.split(' ').length, 0) / (full.length || 1) >= (count > 2 ? 4 : 5));
    if (full.length < 6 || full.length < lines.length * 0.5 / (count - 1) || !prose) continue;
    const first = lines.indexOf(full[0]!);
    let last = lines.lastIndexOf(full.at(-1)!);
    // One column often runs on below the others: what starts exactly where a column starts belongs to them still.
    while (last + 1 < lines.length && lines[last + 1]!.at.every((x) => starts.some((_, column) => near(x, column) || (!column && Math.abs(x - full[0]!.at[0]!) <= 6)))) last++;
    const columns: Line[][] = starts.map(() => []);
    const columnOf = (x: number) => starts.reduce((found, start, column) => (column && x >= start - 6 ? column : found), 0);
    for (const line of lines.slice(first, last + 1)) {
      const parts = cells(line), places = line.at.map(columnOf);
      // A row whose pieces each begin a column of their own is shared out; any other line stays whole where it starts.
      if (parts.length > 1 && parts.length === line.at.length && places.every((place, i) => (i ? place > places[i - 1]! && near(line.at[i]!, place) : true))) {
        parts.forEach((text, i) => columns[places[i]!]!.push({ ...line, text, at: [line.at[i]!] }));
      } else columns[places[0]!]!.push(line);
    }
    return [...lines.slice(0, first), ...columns.flat(), ...lines.slice(last + 1)];
  }
  return [...lines];
}

/** A manuscript with numbered lines: the numbers count on from line to line, and are not part of what the lines say. */
function withoutLineNumbers(pages: ReadonlyArray<readonly Line[] | undefined>): Array<readonly Line[] | undefined> {
  const total = pages.reduce((sum, lines) => sum + (lines?.length ?? 0), 0);
  for (const shape of [/(?:^|\s)(\d{1,4})$/, /^(\d{1,4})(?:\s|$)/]) {
    // The longest count n, n + 1, n + 2 … through the text. A number that belongs to a sentence breaks no such count.
    interface Step { line: Line; length: number; before?: Step }
    const counted = new Set<Line>(), upTo = new Map<number, Step>();
    for (const line of pages.flatMap((lines) => lines ?? [])) {
      const value = Number(shape.exec(line.text)?.[1] ?? NaN);
      if (!(value >= 0)) continue;
      const before = upTo.get(value - 1), step: Step = { line, length: (before?.length ?? 0) + 1, before };
      if (step.length < (upTo.get(value)?.length ?? 0)) continue;
      upTo.set(value, step);
      if (step.length >= 20) for (let one: Step | undefined = step; one && !counted.has(one.line); one = one.before) counted.add(one.line);
    }
    if (!counted.size || counted.size < total * 0.5) continue;
    return pages.map((lines) => lines?.flatMap((line) => {
      if (!counted.has(line)) return [line];
      const text = line.text.replace(shape, '').replace(/^\s*\|\s*|\s*\|\s*$/g, '').trim();
      return text ? [{ ...line, text, at: line.at.slice(0, text.split(' | ').length) }] : [];
    }));
  }
  return [...pages];
}

/** The text of all pages. `undefined` stands for a page that gave nothing. */
export function pagesText(given: ReadonlyArray<readonly Line[] | undefined>): { pages: Array<string | undefined>; every: string[] } {
  const pages = withoutLineNumbers(given).map((lines) => (lines?.length ? wholeCells(columnsApart(lines)) : undefined));
  const full = pages.filter((lines) => lines !== undefined);

  // A line at the top or bottom of most pages is the page's frame. It is said once and not between two halves of a sentence.
  // It is the same each time but for a number that counts the pages; any other number that differs is content.
  const seen = new Map<string, number>(), EDGE = 2;
  const keysOf = (text: string, index: number) => [text, ...[...text.matchAll(/\d{1,4}/g)].map((found) => `${text.slice(0, found.index)}\u0000${Number(found[0]) - index}\u0000${text.slice(found.index + found[0].length)}`)];
  const edgesOf = (lines: readonly Line[]) => lines.filter((line, at) => (at < EDGE || at >= lines.length - EDGE)
    // A row that stands with others like it belongs to a table.
    && !(line.at.length > 1 && [lines[at - 1], lines[at + 1]].some((beside) => beside?.at.length === line.at.length)));
  pages.forEach((lines, index) => { for (const key of new Set(edgesOf(lines ?? []).flatMap((line) => keysOf(line.text, index)))) seen.set(key, (seen.get(key) ?? 0) + 1); });
  const often = (key: string) => (seen.get(key) ?? 0) >= Math.max(3, full.length * 0.4);
  const every = [...seen.keys()].filter((key) => often(key) && !key.includes('\u0000') && /\p{L}{3}/u.test(key));

  const weight = new Map<number, number>();
  for (const lines of full) for (const line of lines) { const size = Math.round(line.size * 2) / 2; weight.set(size, (weight.get(size) ?? 0) + line.text.length); }
  const body = [...weight].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  const opening = pages[0]?.slice(0, 25) ?? [], largest = Math.max(0, ...opening.filter((line) => /\p{L}{2}/u.test(line.text)).map((line) => line.size));
  const words = new Set(full.flatMap((lines) => lines.flatMap((line) => line.text.toLowerCase().match(/\p{L}{4,}/gu) ?? [])));

  let table: { head: string; cells: number; page: number } | undefined;
  const out = pages.map((lines, index) => {
    if (!lines) return undefined;
    const edges = edgesOf(lines), kept = lines.filter((line) => !(edges.includes(line) && keysOf(line.text, index).some(often)));
    const text: string[] = [];
    let run = 0;
    kept.forEach((line, at) => {
      const count = cells(line).length;
      if (count > 1) {
        run++;
        // A table that opens a page after one that ended the page before: its columns are named again, once.
        const goesOn = at === 0 && table && table.page === index - 1 && table.cells === count;
        if (goesOn) {
          const same = line.text === table!.head;
          text.push(`[The table of page ${index} goes on. Its columns: ${table!.head}]`);
          table = { ...table!, page: index };
          if (same) return;
        } else if (run === 1 || !table || table.cells !== count || table.page !== index) table = { head: line.text, cells: count, page: index };
      } else {
        run = 0;
        // Text after the table: it ended here.
        if (table && !/^(?:continued|\(?cont)/i.test(line.text)) table = undefined;
      }
      const big = body > 0 && line.size >= body * 1.15 && line.text.length <= 160 && /\p{L}{2}/u.test(line.text) && count === 1 && kept.length > 1;
      const before = kept[at - 1], last = text.at(-1);
      // A heading set over two lines is one heading.
      if (big && last?.startsWith('#') && before && Math.abs(before.size - line.size) < 0.6 && last.length + line.text.length < 200) { text[text.length - 1] = `${last} ${line.text}`; return; }
      // A word broken at the end of a line is whole again when the paper writes it whole elsewhere, or no hyphen can be meant.
      const broken = !big && last && !last.startsWith('#') && /(\p{L}{2,})[-\u00AD]$/u.exec(last), rest = /^\p{Ll}+/u.exec(line.text)?.[0];
      if (broken && rest && (last!.endsWith('\u00AD') || words.has((broken[1]! + rest).toLowerCase()))) {
        const [head, ...tail] = line.text.split(' ');
        text[text.length - 1] = last!.slice(0, -1) + head!;
        if (tail.length) text.push(tail.join(' '));
        return;
      }
      text.push(big ? `${index === 0 && line.size >= largest * 0.97 && opening.includes(line) && !text.some((one) => one.startsWith('# ')) ? '#' : '##'} ${line.text}` : line.text);
    });
    return text.join('\n').replace(/\u00AD/g, '-') || undefined;
  });
  return { pages: out, every };
}
