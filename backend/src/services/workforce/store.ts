/**
 * The workforce's own rows. Two stores with one shape: the database (service role, every query bound to a company the actor
 * was already checked against) and memory, used by tests and the local preview. Neither decides who may do what: that is
 * service.ts.
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export type Row = Record<string, unknown>;
export const TABLES = ['workforce_companies', 'workforce_people', 'workforce_employees', 'workforce_projects', 'workforce_tasks', 'workforce_notes', 'workforce_duties', 'workforce_events'] as const;
export type Table = (typeof TABLES)[number];

export interface Query {
  eq?: Record<string, string | number | boolean | null>;
  /** column <= value */
  lte?: Record<string, string>;
  in?: Record<string, readonly string[]>;
  order?: { column: string; descending?: boolean };
  limit?: number;
}

export interface WorkforceStore {
  insert<T>(table: Table, row: Row): Promise<T>;
  select<T>(table: Table, query: Query): Promise<T[]>;
  /** Returns the rows changed, so a claim on a value that has since moved changes nothing and says so. */
  update<T>(table: Table, query: Query, patch: Row): Promise<T[]>;
  remove(table: Table, query: Query): Promise<void>;
}

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function matches(row: Row, query: Query): boolean {
  return Object.entries(query.eq ?? {}).every(([k, v]) => (row[k] ?? null) === v)
    && Object.entries(query.lte ?? {}).every(([k, v]) => typeof row[k] === 'string' && (row[k] as string) <= v)
    && Object.entries(query.in ?? {}).every(([k, v]) => v.includes(row[k] as string));
}

/** Rows in memory, optionally kept in one JSON file so the local preview survives a restart. */
export class MemoryStore implements WorkforceStore {
  private rows = new Map<Table, Row[]>(TABLES.map((name) => [name, []]));
  private counter = 0;

  constructor(private readonly file?: string) {
    if (!file) return;
    try {
      const saved = JSON.parse(readFileSync(file, 'utf8')) as Record<string, Row[]>;
      for (const name of TABLES) this.rows.set(name, saved[name] ?? []);
      this.counter = Math.max(0, ...TABLES.flatMap((name) => this.rows.get(name)!.map((row) => Number(row.seq ?? 0))));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }

  private save() {
    if (!this.file) return;
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(`${this.file}.tmp`, JSON.stringify(Object.fromEntries(this.rows)));
    renameSync(`${this.file}.tmp`, this.file);
  }

  async insert<T>(table: Table, row: Row): Promise<T> {
    const saved = copy({ id: randomUUID(), created_at: new Date().toISOString(), seq: ++this.counter, ...row });
    this.rows.get(table)!.push(saved);
    this.save();
    return copy(saved) as T;
  }

  async select<T>(table: Table, query: Query): Promise<T[]> {
    const found = this.rows.get(table)!.filter((row) => matches(row, query));
    const { order } = query;
    if (order) {
      found.sort((a, b) => {
        const left = String(a[order.column] ?? ''), right = String(b[order.column] ?? '');
        const by = left === right ? Number(a.seq) - Number(b.seq) : left < right ? -1 : 1;
        return order.descending ? -by : by;
      });
    }
    return copy(found.slice(0, query.limit ?? found.length)) as T[];
  }

  async update<T>(table: Table, query: Query, patch: Row): Promise<T[]> {
    const found = this.rows.get(table)!.filter((row) => matches(row, query));
    for (const row of found) Object.assign(row, copy(patch));
    if (found.length) this.save();
    return copy(found) as T[];
  }

  async remove(table: Table, query: Query): Promise<void> {
    this.rows.set(table, this.rows.get(table)!.filter((row) => !matches(row, query)));
    this.save();
  }
}
