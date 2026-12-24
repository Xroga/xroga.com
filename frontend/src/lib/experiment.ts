/**
 * The result of a test between versions (two adverts, pages, subject lines, prices), worked out from the counts and never
 * by a language model. The same sums as compareVersions in browserBuilder/helpersProduct.ts; a test keeps the two equal.
 */
export interface TestRow { name: string; people: number; hits: number }
export interface TestRead extends TestRow { rate: number; change?: number; low?: number; high?: number; better?: number; verdict: 'first' | 'better' | 'worse' | 'no clear difference' | 'too early' }

const below = (z: number) => { const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.5 * x), y = t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))); return z >= 0 ? 1 - y / 2 : y / 2; };
const count = (text = '') => { const plain = text.replace(/[\s,'’_]/g, ''); return /^\d{1,12}$/.test(plain) ? Number(plain) : undefined; };

/** One line for each version: name | people who saw it | people who did it. The first is what the others are held against. */
export function testRows(code: string): TestRow[] | undefined {
  const rows = code.split(/\r?\n/).filter((line) => line.trim() && !/^[\s|:-]+$/.test(line)).map((line) => line.replace(/^\s*\||\|\s*$/g, '').split('|').map((cell) => cell.trim()));
  const read = rows.map(([name, people, hits]) => ({ name: name ?? '', people: count(people), hits: count(hits) })).filter((row, i) => i > 0 || row.people !== undefined);
  return read.length >= 2 && read.length <= 12 && read.every((row): row is TestRow => Boolean(row.name) && row.people !== undefined && row.people > 0 && row.hits !== undefined && row.hits <= row.people) ? read : undefined;
}

export function readTest(rows: readonly TestRow[], least = 100): { versions: TestRead[]; perVersion?: number } {
  const about = ({ people, hits }: TestRow) => { const mean = hits / people; return { mean, error: people > 1 ? (mean * (1 - mean)) / people : 0 }; }, first = rows[0]!, base = about(first);
  const versions = rows.map((row, i): TestRead => {
    const it = about(row), out = { ...row, rate: it.mean };
    if (!i) return { ...out, verdict: 'first' };
    if (!base.mean || !(it.error + base.error)) return { ...out, verdict: 'too early' };
    const change = (it.mean - base.mean) / base.mean, error = Math.sqrt(it.error / base.mean ** 2 + (base.error * it.mean ** 2) / base.mean ** 4), better = below(change / error), few = Math.min(row.people, first.people) < least || Math.min(row.hits, first.hits) < 5;
    // With several versions one of them looks good by luck more often, so each has to be surer.
    const risk = 0.05 / (rows.length - 1);
    return { ...out, change, low: change - 1.645 * error, high: change + 1.645 * error, better, verdict: few ? 'too early' : better >= 1 - risk ? 'better' : better <= risk ? 'worse' : 'no clear difference' };
  });
  // How many people would settle a difference of the size that was seen.
  const seen = versions.find((version) => version.change && (version.verdict === 'too early' || version.verdict === 'no clear difference'));
  return { versions, perVersion: seen && Math.abs(seen.change!) >= 0.01 ? Math.ceil((16 * base.mean * (1 - base.mean)) / (base.mean * seen.change!) ** 2 * Math.max(1, Math.sqrt(rows.length - 1))) : undefined };
}
