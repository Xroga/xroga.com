export interface ChangedLine { mark: '+' | '-' | ' '; text: string }

/** The removed and added lines of a file, each with a little of what surrounds it. */
export function lineChanges(before: string, now: string, around = 2): { added: number; removed: number; lines: ChangedLine[] } {
  const a = before.split('\n'), b = now.split('\n');
  let start = 0, end = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const x = a.slice(start, a.length - end), y = b.slice(start, b.length - end);
  const middle: ChangedLine[] = [];
  // Longest common run of lines; a very large rewrite is shown as removed then added instead.
  if (x.length * y.length <= 4_000_000) {
    const width = y.length + 1, table = new Uint32Array((x.length + 1) * width);
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) {
      table[i * width + j] = x[i] === y[j] ? table[(i + 1) * width + j + 1]! + 1 : Math.max(table[(i + 1) * width + j]!, table[i * width + j + 1]!);
    }
    for (let i = 0, j = 0; i < x.length || j < y.length;) {
      if (i < x.length && j < y.length && x[i] === y[j]) { middle.push({ mark: ' ', text: x[i]! }); i++; j++; }
      else if (i < x.length && (j >= y.length || table[(i + 1) * width + j]! >= table[i * width + j + 1]!)) middle.push({ mark: '-', text: x[i++]! });
      else middle.push({ mark: '+', text: y[j++]! });
    }
  } else middle.push(...x.map((text): ChangedLine => ({ mark: '-', text })), ...y.map((text): ChangedLine => ({ mark: '+', text })));
  const same = (text: string): ChangedLine => ({ mark: ' ', text });
  const all = [...a.slice(Math.max(0, start - around), start).map(same), ...middle, ...a.slice(a.length - end, a.length - end + around).map(same)];
  const near = all.map((_, index) => all.slice(Math.max(0, index - around), index + around + 1).some((line) => line.mark !== ' '));
  const lines = all.flatMap((line, index) => (near[index] ? [line] : near[index - 1] ? [same('…')] : []));
  return { added: middle.filter((line) => line.mark === '+').length, removed: middle.filter((line) => line.mark === '-').length, lines };
}
