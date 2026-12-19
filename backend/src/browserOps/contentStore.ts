// Chunked, verified storage for large run content. No fixed size cap: text of any length is sent in chunks and sealed with a SHA-256 of the whole.
import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

export class ContentError extends Error {
  constructor(readonly code: 'CONTENT_INVALID' | 'CONTENT_NOT_FOUND' | 'CONTENT_SEALED' | 'CONTENT_INCOMPLETE' | 'CONTENT_CHECKSUM', message: string) { super(message); }
}
export interface ContentStore {
  begin(ownerId: string, runId: string): Promise<string>;
  /** Same index with the same text again is accepted (a retry); different text for a stored index is refused. */
  putChunk(ownerId: string, runId: string, id: string, idx: number, text: string): Promise<void>;
  seal(ownerId: string, runId: string, id: string, chunks: number, sha256: string): Promise<{ chars: number }>;
  /** The whole text, only when sealed, only for its owner and run. */
  read(ownerId: string, runId: string, id: string): Promise<string | null>;
  /** Removes every piece of a run's content (the run ended). The text lives here only to reach the model, never as the user's archive; the device keeps its own copy. */
  purgeRun(ownerId: string, runId: string): Promise<void>;
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const need = (...ids: string[]) => { for (const i of ids) if (!uuid.test(i)) throw new ContentError('CONTENT_INVALID', 'malformed identifier'); };
const digest = (t: string) => createHash('sha256').update(t, 'utf8').digest('hex');

export class PostgresContentStore implements ContentStore {
  constructor(private readonly pool: Pick<Pool, 'query'>) {}
  async begin(ownerId: string, runId: string) {
    need(ownerId, runId);
    // Content older than a day belongs to a run that ended without finishing; it is not kept.
    await this.pool.query("delete from public.run_content where owner_id=$1 and created_at < now() - interval '1 day'", [ownerId]).catch(() => undefined);
    const r = await this.pool.query('insert into public.run_content (owner_id, run_id) values ($1,$2) returning id', [ownerId, runId]);
    return r.rows[0].id as string;
  }
  private async header(ownerId: string, runId: string, id: string) {
    need(ownerId, runId, id);
    const r = await this.pool.query('select status, chunk_count, sha256, total_chars from public.run_content where id=$1 and owner_id=$2 and run_id=$3', [id, ownerId, runId]);
    if (!r.rows[0]) throw new ContentError('CONTENT_NOT_FOUND', 'no such content');
    return r.rows[0] as { status: string; chunk_count: number | null; sha256: string | null; total_chars: string | null };
  }
  async putChunk(ownerId: string, runId: string, id: string, idx: number, text: string) {
    const h = await this.header(ownerId, runId, id);
    if (h.status !== 'open') throw new ContentError('CONTENT_SEALED', 'content is already sealed');
    if (!Number.isInteger(idx) || idx < 0) throw new ContentError('CONTENT_INVALID', 'bad chunk index');
    const r = await this.pool.query('insert into public.run_content_chunks (content_id, idx, data) values ($1,$2,$3) on conflict (content_id, idx) do nothing returning idx', [id, idx, text]);
    if (!r.rows[0]) {
      const same = await this.pool.query('select data = $3 as same from public.run_content_chunks where content_id=$1 and idx=$2', [id, idx, text]);
      if (!same.rows[0]?.same) throw new ContentError('CONTENT_INVALID', 'chunk already stored with different text');
    }
  }
  private async assemble(id: string): Promise<string | null> {
    const r = await this.pool.query('select idx, data from public.run_content_chunks where content_id=$1 order by idx', [id]);
    return r.rows.map((x: { data: string }) => x.data).join('');
  }
  async seal(ownerId: string, runId: string, id: string, chunks: number, sha256: string) {
    const h = await this.header(ownerId, runId, id);
    if (h.status === 'sealed') {
      if (h.chunk_count === chunks && h.sha256 === sha256) return { chars: Number(h.total_chars) };
      throw new ContentError('CONTENT_SEALED', 'content is already sealed');
    }
    const idx = await this.pool.query('select idx from public.run_content_chunks where content_id=$1 order by idx', [id]);
    if (idx.rows.length !== chunks || idx.rows.some((x: { idx: number }, i: number) => x.idx !== i)) throw new ContentError('CONTENT_INCOMPLETE', 'chunks are missing');
    const text = (await this.assemble(id)) ?? '';
    if (digest(text) !== sha256) throw new ContentError('CONTENT_CHECKSUM', 'checksum does not match');
    await this.pool.query("update public.run_content set status='sealed', chunk_count=$2, total_chars=$3, sha256=$4, sealed_at=now() where id=$1 and status='open'", [id, chunks, text.length, sha256]);
    return { chars: text.length };
  }
  async purgeRun(ownerId: string, runId: string) {
    need(ownerId, runId);
    await this.pool.query('delete from public.run_content where owner_id=$1 and run_id=$2', [ownerId, runId]);
  }
  async read(ownerId: string, runId: string, id: string) {
    const h = await this.header(ownerId, runId, id).catch(() => null);
    if (!h || h.status !== 'sealed') return null;
    return this.assemble(id);
  }
}

export class MemoryContentStore implements ContentStore {
  private items = new Map<string, { owner: string; run: string; sealed: boolean; chunks: Map<number, string>; sha?: string; count?: number }>();
  async begin(ownerId: string, runId: string) { need(ownerId, runId); const id = randomUUID(); this.items.set(id, { owner: ownerId, run: runId, sealed: false, chunks: new Map() }); return id; }
  private get(o: string, r: string, id: string) { need(o, r, id); const x = this.items.get(id); if (!x || x.owner !== o || x.run !== r) throw new ContentError('CONTENT_NOT_FOUND', 'no such content'); return x; }
  async putChunk(o: string, r: string, id: string, idx: number, text: string) {
    const x = this.get(o, r, id);
    if (x.sealed) throw new ContentError('CONTENT_SEALED', 'content is already sealed');
    if (!Number.isInteger(idx) || idx < 0) throw new ContentError('CONTENT_INVALID', 'bad chunk index');
    const prev = x.chunks.get(idx);
    if (prev !== undefined && prev !== text) throw new ContentError('CONTENT_INVALID', 'chunk already stored with different text');
    x.chunks.set(idx, text);
  }
  async seal(o: string, r: string, id: string, chunks: number, sha256: string) {
    const x = this.get(o, r, id);
    const text = Array.from({ length: chunks }, (_, i) => x.chunks.get(i));
    if (x.sealed) { if (x.count === chunks && x.sha === sha256) return { chars: text.join('').length }; throw new ContentError('CONTENT_SEALED', 'content is already sealed'); }
    if (x.chunks.size !== chunks || text.some(t => t === undefined)) throw new ContentError('CONTENT_INCOMPLETE', 'chunks are missing');
    const whole = text.join('');
    if (digest(whole) !== sha256) throw new ContentError('CONTENT_CHECKSUM', 'checksum does not match');
    x.sealed = true; x.sha = sha256; x.count = chunks;
    return { chars: whole.length };
  }
  async purgeRun(o: string, r: string) { need(o, r); for (const [id, x] of this.items) if (x.owner === o && x.run === r) this.items.delete(id); }
  async read(o: string, r: string, id: string) {
    let x; try { x = this.get(o, r, id); } catch { return null; }
    if (!x.sealed) return null;
    return Array.from({ length: x.count! }, (_, i) => x.chunks.get(i)).join('');
  }
}
