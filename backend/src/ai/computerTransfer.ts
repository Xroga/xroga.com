/**
 * Files moved between one person's computers over the internet. A file waits in the private bucket for a day under its
 * owner's prefix; each computer sends or fetches it with a short-lived signed address. Nothing here reads the file.
 */
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { ObjectStore } from '../storage/objectStore.js';

const PREFIX = 'transfers/';
const DAY = 24 * 60 * 60 * 1000;
/** The provider's limit for one upload, and the most one person can have waiting at once. */
export const MAX_WAITING_BYTES = 5 * 1024 ** 3;
const HOUR_SECONDS = 3600;

export const transferSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('send'), name: z.string().min(1).max(400), size: z.number().int().positive() }).strict(),
  z.object({ action: z.literal('list') }).strict(),
  z.object({ action: z.enum(['get', 'remove']), name: z.string().min(1).max(400) }).strict(),
]);
export type TransferRequest = z.infer<typeof transferSchema>;

export class TransferRefused extends Error {}
type Store = Pick<ObjectStore, 'presignPut' | 'presignGet' | 'list' | 'delete'>;
interface Waiting { key: string; name: string; size: number; expires: number }

/** A file name only: no folders, no characters Windows refuses. */
export const transferName = (name: string): string =>
  name.split(/[\\/]/).pop()!.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_').replace(/^\.+/, '').trim().slice(-150) || 'file';

async function waiting(store: Store, bucket: string, prefix: string): Promise<Waiting[]> {
  const found: Waiting[] = [];
  let cursor: string | undefined;
  do {
    const page = await store.list(bucket, prefix, cursor, 1000);
    for (const { key, size } of page.keys) {
      const match = /\/(\d+)-[a-f0-9]{8}-([^/]+)$/.exec(key);
      if (match) found.push({ key, size, expires: Number(match[1]), name: match[2]! });
    }
    cursor = page.next;
  } while (cursor);
  return found;
}

let swept = 0;
/** Removes what has had its day, whoever sent it; at most once an hour. */
async function sweep(store: Store, bucket: string, now: number): Promise<void> {
  if (Math.abs(now - swept) < HOUR_SECONDS * 1000) return;
  swept = now;
  for (const old of await waiting(store, bucket, PREFIX)) if (old.expires < now) await store.delete(bucket, old.key);
}

export async function transfer(userId: string, request: TransferRequest, store: Store, bucket: string, now = Date.now()) {
  if (!/^[a-f0-9-]{36}$/i.test(userId)) throw new TransferRefused('Sign in again and retry.');
  const mine = (await waiting(store, bucket, `${PREFIX}${userId}/`)).filter(item => item.expires >= now).sort((a, b) => b.expires - a.expires);
  if (request.action === 'list') {
    return { files: mine.map(item => ({ name: item.name, bytes: item.size, sent: new Date(item.expires - DAY).toISOString(), until: new Date(item.expires).toISOString() })) };
  }
  const name = transferName(request.name);
  if (request.action === 'send') {
    await sweep(store, bucket, now).catch(() => { swept = 0; });
    if (mine.reduce((sum, item) => sum + item.size, request.size) > MAX_WAITING_BYTES) {
      throw new TransferRefused('Up to 5 GB can be on its way at once. Remove a sent file (transfer remove) or wait, then send again.');
    }
    const signed = await store.presignPut({ bucket, key: `${PREFIX}${userId}/${now + DAY}-${randomUUID().slice(0, 8)}-${name}`, contentType: 'application/octet-stream', size: request.size, ttlSeconds: HOUR_SECONDS });
    return { name, url: signed.url };
  }
  const matches = mine.filter(item => item.name === name);
  if (!matches.length) throw new TransferRefused(`No sent file is called ${name}. Use transfer list to see what is waiting.`);
  if (request.action === 'remove') {
    for (const item of matches) await store.delete(bucket, item.key);
    return { removed: name };
  }
  const signed = await store.presignGet({ bucket, key: matches[0]!.key, ttlSeconds: HOUR_SECONDS, contentType: 'application/octet-stream', contentDisposition: 'attachment' });
  return { name, bytes: matches[0]!.size, url: signed.url };
}
