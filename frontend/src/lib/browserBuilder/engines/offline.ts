/**
 * Work without a connection: changes are kept on the device, sent later, each of them once, and joined with what others
 * changed meanwhile. Large files go in pieces and carry on where they stopped. Studied in Batch 7 (Kolibri); the code is
 * Xroga's own.
 */
export type Fields = Record<string, unknown>;
export interface Keep { read(): Promise<unknown> | unknown; write(value: unknown): Promise<void> | void }
interface Copy { fields: Fields; base: Fields | null; version: number; gone?: boolean }
export interface Change { key: string; id: string; fields: Fields | null; version: number; before: Fields | null }
export interface Answer { ok?: boolean; version?: number; fields?: Fields | null; error?: string; again?: boolean }
export interface Clash { id: string; field: string; mine: unknown; theirs: unknown; at: number }
const equal = (a: unknown, b: unknown): boolean => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
function sorted(value: unknown): unknown { return Array.isArray(value) ? value.map(sorted) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, inside]) => [name, sorted(inside)])) : value ?? null; }
/** Joins two changes to one record, field by field. Only a field both sides changed differently is a clash; then `mine` is kept and the other value reported. */
export function joinChanges(base: Fields | null, mine: Fields, theirs: Fields): { fields: Fields; clashes: Array<{ field: string; mine: unknown; theirs: unknown }> } {
  const fields: Fields = {}, clashes: Array<{ field: string; mine: unknown; theirs: unknown }> = [];
  for (const field of new Set([...Object.keys(theirs), ...Object.keys(mine), ...Object.keys(base ?? {})])) {
    const was = base?.[field], here = mine[field], there = theirs[field], changedHere = !equal(was, here), changedThere = !equal(was, there);
    if (changedHere && changedThere && !equal(here, there)) clashes.push({ field, mine: here, theirs: there });
    const value = changedHere ? here : there;
    if (value !== undefined) fields[field] = value;
  }
  return { fields, clashes };
}
/** A place to keep things in the browser that holds more than localStorage. Falls back to memory where the browser allows none. */
export function deviceStore(name: string): Keep {
  let held: unknown;
  const open = () => new Promise<IDBDatabase>((done, fail) => { const ask = indexedDB.open(name, 1); ask.onupgradeneeded = () => { ask.result.createObjectStore('kept'); }; ask.onsuccess = () => done(ask.result); ask.onerror = () => fail(ask.error); });
  const run = async (mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest): Promise<unknown> => { const db = await open(); try { return await new Promise((done, fail) => { const work = db.transaction('kept', mode), ask = act(work.objectStore('kept')); work.oncomplete = () => done(ask.result); work.onerror = work.onabort = () => fail(work.error); }); } finally { db.close(); } };
  return {
    async read() { try { return await run('readonly', (store) => store.get('all')); } catch { return held; } },
    async write(value) { held = value; try { await run('readwrite', (store) => store.put(value, 'all')); } catch (error) { if (typeof indexedDB !== 'undefined' && (error as { name?: string })?.name === 'QuotaExceededError') throw new Error('This device has no room left to keep more.'); } },
  };
}

/**
 * createOffline({ store, send, pull }): records that can be read and changed at once, connected or not.
 * send(change) gives { ok, version, fields } or { error } when refused for good, or { again: true } or throws to try later.
 * The server must count change.key once. pull(since) gives { rows: [{ id, fields | null, version }], cursor }.
 */
export async function createOffline(setup: { store: Keep; send(change: Change): Promise<Answer>; pull?(cursor: unknown): Promise<{ rows: Array<{ id: string; fields: Fields | null; version: number }>; cursor?: unknown }>; now?(): number; newId?(): string; onChange?(): void }) {
  const now = setup.now ?? Date.now, newId = setup.newId ?? (() => (globalThis.crypto?.randomUUID?.() ?? `${now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`));
  const kept = (await setup.store.read()) as { records?: Record<string, Copy>; queue?: Change[]; clashes?: Clash[]; refused?: Array<{ change: Change; error: string }>; cursor?: unknown } | undefined;
  const records = new Map(Object.entries(kept?.records ?? {})), queue: Change[] = [...(kept?.queue ?? [])], clashes: Clash[] = [...(kept?.clashes ?? [])], refused = [...(kept?.refused ?? [])];
  let cursor = kept?.cursor, running: Promise<{ sent: number; left: number }> | undefined, sending: string | undefined, wait = 0, writing: Promise<void> = Promise.resolve();
  const save = () => { const all = JSON.parse(JSON.stringify({ records: Object.fromEntries(records), queue, clashes, refused, cursor: cursor ?? null })) as unknown; const next = writing.catch(() => undefined).then(() => setup.store.write(all)); writing = next; setup.onChange?.(); return next; };
  const put = async (id: string, fields: Fields | null) => {
    const one = records.get(id), version = one?.version ?? 0, before = one && !one.gone ? one.fields : null;
    // A change that has not been sent yet simply grows, so ten quick edits are one message.
    const waiting = queue.findLast((change) => change.id === id && change.key !== sending);
    if (waiting) { waiting.fields = fields; if (!fields && waiting.version === 0 && !waiting.before) { queue.splice(queue.indexOf(waiting), 1); if (sending === undefined || !queue.some((change) => change.id === id)) { records.delete(id); return save(); } } }
    else if (fields || one) queue.push({ key: newId(), id, fields, version, before });
    records.set(id, { fields: fields ?? before ?? {}, base: one ? one.base : null, version, ...(fields ? {} : { gone: true }) });
    return save();
  };
  const receive = (id: string, theirs: Fields | null, version: number) => {
    const one = records.get(id), waiting = queue.findLast((change) => change.id === id);
    if (one && version <= one.version) return;
    if (!waiting) { if (theirs) records.set(id, { fields: theirs, base: theirs, version }); else records.delete(id); return; }
    if (!theirs || !waiting.fields) {
      // One side took it away while the other changed it: the changed one is kept, since a lost edit cannot be got back.
      if (!theirs && waiting.fields) { clashes.push({ id, field: '', mine: waiting.fields, theirs: null, at: now() }); records.set(id, { fields: waiting.fields, base: null, version }); }
      else records.set(id, { fields: theirs ?? {}, base: theirs, version, gone: true });
      waiting.version = version; return;
    }
    const joined = joinChanges(one?.base ?? null, waiting.fields, theirs);
    clashes.push(...joined.clashes.map((clash) => ({ id, ...clash, at: now() })));
    waiting.fields = joined.fields; waiting.version = version; waiting.before = theirs;
    records.set(id, { fields: joined.fields, base: theirs, version });
  };
  const run = async () => {
    let sent = 0;
    try {
      if (setup.pull) { const got = await setup.pull(cursor); for (const row of got.rows) receive(row.id, row.fields, row.version); if (got.cursor !== undefined) cursor = got.cursor; await save(); }
      while (queue.length) {
        const change = queue[0]!;
        sending = change.key;
        const answer = await setup.send(JSON.parse(JSON.stringify(change)) as Change);
        if (answer.again) throw new Error('later');
        queue.splice(queue.indexOf(change), 1); sending = undefined;
        const one = records.get(change.id), more = queue.some((other) => other.id === change.id);
        if (answer.error !== undefined || answer.ok === false) {
          // Refused for good: it is set aside with the reason, so it blocks nothing behind it.
          refused.push({ change, error: answer.error ?? 'refused' });
          if (!more && one) { if (one.base) records.set(change.id, { fields: one.base, base: one.base, version: one.version }); else records.delete(change.id); }
        } else {
          sent += 1;
          const version = answer.version ?? change.version + 1, fields = answer.fields === undefined ? change.fields : answer.fields;
          if (more) { if (one) { one.version = version; one.base = fields; } for (const other of queue) if (other.id === change.id) { other.version = version; other.before = fields; } }
          else if (fields) records.set(change.id, { fields, base: fields, version }); else records.delete(change.id);
        }
        await save();
      }
      wait = 0;
    } catch { sending = undefined; wait = Math.min(wait ? wait * 2 : 2_000, 300_000); }
    return { sent, left: queue.length };
  };
  const sync = () => (running ??= run().finally(() => { running = undefined; }));
  return {
    get: (id: string): Fields | undefined => { const one = records.get(id); return one && !one.gone ? { ...one.fields } : undefined; },
    all: () => [...records].filter(([, one]) => !one.gone).map(([id, one]) => ({ id, ...one.fields, waiting: queue.some((change) => change.id === id) })),
    async add(fields: Fields, id = newId()) { await put(id, { ...fields }); return id; },
    async change(id: string, fields: Fields) { const one = records.get(id); if (!one || one.gone) throw new Error('This record is not here any more.'); await put(id, { ...one.fields, ...fields }); },
    remove: (id: string) => put(id, null),
    sync, waiting: () => queue.length, clashes: () => [...clashes], refused: () => refused.map((one) => ({ ...one })),
    /** Settles a clash after the person chose a value. */
    async settle(id: string, field: string, value: unknown) { clashes.splice(0, clashes.length, ...clashes.filter((clash) => clash.id !== id || clash.field !== field)); const one = records.get(id); if (one && !one.gone && field && !equal(one.fields[field], value)) await put(id, { ...one.fields, [field]: value }); else await save(); },
    /** Syncs now, whenever the connection comes back, and again after a failure, with longer pauses. Gives a function that stops it. */
    start() {
      let stopped = false, timer: ReturnType<typeof setTimeout> | undefined;
      const go = async () => { if (stopped) return; clearTimeout(timer); await sync(); if (!stopped && wait) timer = setTimeout(() => void go(), wait * (0.75 + Math.random() / 2)); };
      const back = () => { wait = 0; void go(); };
      globalThis.addEventListener?.('online', back); void go();
      return () => { stopped = true; clearTimeout(timer); globalThis.removeEventListener?.('online', back); };
    },
  };
}

const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
/** What a file is made of: its pieces and a SHA-256 for each, to send first so the other side knows what to expect. */
export async function describeFile(file: Blob, piece = 512 * 1024): Promise<{ size: number; piece: number; hashes: string[] }> {
  const hashes: string[] = [];
  for (let at = 0; at < file.size; at += piece) hashes.push(hex(await crypto.subtle.digest('SHA-256', await file.slice(at, at + piece).arrayBuffer())));
  return { size: file.size, piece, hashes };
}
/**
 * Moves a file in pieces, a few at a time, and goes on where it stopped. has() tells which pieces are there already;
 * put(index, bytes, hash) sends one. Each piece is tried again with a pause; `signal` stops it. For a download, make
 * `take` read a piece and `put` store it: a piece whose hash is wrong is fetched again and never kept.
 */
export async function moveInPieces(plan: { size: number; piece: number; hashes: readonly string[] }, way: { has(): Promise<Iterable<number>> | Iterable<number>; take(index: number, from: number, to: number): Promise<ArrayBuffer>; put(index: number, bytes: ArrayBuffer, hash: string): Promise<void>; onProgress?(done: number, all: number): void; atOnce?: number; tries?: number; signal?: AbortSignal; pause?(ms: number): Promise<void> }): Promise<void> {
  const there = new Set(await way.has()), left = plan.hashes.map((_, index) => index).filter((index) => !there.has(index)), all = plan.hashes.length, tries = way.tries ?? 5, pause = way.pause ?? ((ms: number) => new Promise<void>((done) => { setTimeout(done, ms); }));
  let done = all - left.length, failed: unknown;
  way.onProgress?.(done, all);
  const worker = async () => {
    for (let index = left.shift(); index !== undefined && !failed; index = left.shift()) for (let round = 1; ; round += 1) {
      way.signal?.throwIfAborted();
      try {
        const bytes = await way.take(index, index * plan.piece, Math.min((index + 1) * plan.piece, plan.size));
        if (hex(await crypto.subtle.digest('SHA-256', bytes)) !== plan.hashes[index]) throw new Error(`Piece ${index + 1} arrived damaged.`);
        await way.put(index, bytes, plan.hashes[index]!);
        way.onProgress?.(done += 1, all); break;
      } catch (error) { if (round >= tries || way.signal?.aborted) { failed ??= error; throw error; } await pause(Math.min(500 * 2 ** (round - 1), 15_000)); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(way.atOnce ?? 3, Math.max(left.length, 1)) }, worker));
}
/** Which kept files to drop when room is needed: never a pinned one or one in use, and the longest unused first. */
export function makeRoom(files: ReadonlyArray<{ id: string; size: number; used: number; pinned?: boolean; busy?: boolean }>, need: number): { drop: string[]; enough: boolean } {
  const drop: string[] = [];
  let free = 0;
  for (const file of [...files].sort((a, b) => a.used - b.used)) { if (free >= need) break; if (!file.pinned && !file.busy) { drop.push(file.id); free += file.size; } }
  return { drop: free >= need ? drop : [], enough: free >= need };
}

export interface TextOp { id: string; /** The letter it stands after; '' is the start. */ after?: string; text?: string; /** Letters taken away. */ gone?: readonly string[] }
/**
 * createSharedText(who): one text that several people change at once, also without a connection. Each side sends its ops
 * to the others in any order, any number of times; when all have arrived, all show the same text and no letter is lost.
 */
export function createSharedText(who: string, saved: readonly TextOp[] = []) {
  if (!/^[\w-]{1,40}$/.test(who)) throw new Error('Give this device a short name of letters and digits.');
  interface Letter { id: string; count: number; who: string; text: string; gone: boolean; next?: Letter }
  const head: Letter = { id: '', count: 0, who: '', text: '', gone: true }, known = new Map<string, Letter>([['', head]]), dead = new Set<string>(), waiting = new Map<string, TextOp[]>(), log = new Map<string, TextOp>();
  let count = 0;
  const later = (a: Letter, b: Letter) => a.count > b.count || (a.count === b.count && a.who > b.who);
  const put = (op: TextOp): void => {
    // A run of typed letters travels as one op; its letters are numbered on from the first.
    const queue = [op];
    for (let one = queue.pop(); one; one = queue.pop()) {
      const cut = one.id.lastIndexOf('.'), name = one.id.slice(0, cut), first = Number(one.id.slice(cut + 1));
      if (one.text !== undefined) {
        if (known.has(one.id)) continue;
        const after = known.get(one.after ?? '');
        if (!after) { waiting.set(one.after!, [...(waiting.get(one.after!) ?? []), one]); continue; }
        let at = after;
        for (const [index, text] of [...one.text].entries()) {
          const letter: Letter = { id: `${name}.${first + index}`, count: first + index, who: name, text, gone: dead.has(`${name}.${first + index}`) };
          while (at.next && later(at.next, letter)) at = at.next;
          letter.next = at.next; at.next = letter; known.set(letter.id, letter); at = letter; count = Math.max(count, letter.count);
          const held = waiting.get(letter.id); if (held) { waiting.delete(letter.id); queue.push(...held); }
        }
      }
      for (const id of one.gone ?? []) { dead.add(id); const letter = known.get(id); if (letter) letter.gone = true; }
      if (Number.isFinite(first)) count = Math.max(count, first);
    }
  };
  const letters = () => { const out: Letter[] = []; for (let at = head.next; at; at = at.next) if (!at.gone) out.push(at); return out; };
  const add = (op: TextOp) => { if (log.has(op.id)) return; log.set(op.id, op); put(op); };
  saved.forEach(add);
  return {
    text: () => letters().map((letter) => letter.text).join(''), ops: () => [...log.values()], apply: (ops: readonly TextOp[]) => ops.forEach(add),
    /** Tells what the text is now, after typing; gives back the ops to send. Only what differs is changed. */
    set(text: string): TextOp[] {
      const old = letters(), now = [...text]; let start = 0, end = 0;
      while (start < old.length && start < now.length && old[start]!.text === now[start]) start += 1;
      while (end < old.length - start && end < now.length - start && old[old.length - 1 - end]!.text === now[now.length - 1 - end]) end += 1;
      const gone = old.slice(start, old.length - end).map((letter) => letter.id), fresh = now.slice(start, now.length - end).join('');
      if (!gone.length && !fresh) return [];
      const op: TextOp = { id: `${who}.${count + 1}`, ...(fresh ? { after: old[start - 1]?.id ?? '', text: fresh } : {}), ...(gone.length ? { gone } : {}) };
      add(op); return [op];
    },
    /** Where a cursor stands after others have typed: remember the letter before it, then ask for its place. */
    markAt: (place: number) => letters()[place - 1]?.id ?? '', placeOf(mark: string) { let place = 0, at: Letter | undefined = head.next; if (!mark) return 0; for (; at; at = at.next) { if (!at.gone) place += 1; if (at.id === mark) return place; } return place; },
  };
}
