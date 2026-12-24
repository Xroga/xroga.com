// Looks for a newer signed build, downloads it, checks it and writes it into the extension folder. Hosting is only a place to read files from:
// a build is trusted because of its signature, never because of where it came from.
import { applyRelease, type FolderLike } from './apply';
import { UPDATE_PUBLIC_KEY } from './key';
import { parseDescriptor, signatureValid, zipMatches, type ReleaseDescriptor } from './release';

/** Where latest.json and the zip are published. Set a different base with the XROGA_UPDATE_BASE build variable. */
export const UPDATE_BASE = 'https://raw.githubusercontent.com/Xroga/xroga-extension-builds/main/';
export const CHECK_EVERY_MINUTES = 180;
export const PENDING_KEY = 'xroga.update.pending.v1';
const MAX_ZIP_BYTES = 300 * 1024 * 1024;

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

/** The build this folder holds, from build.json (written by update:local and the release script). Missing means older than any release. */
export async function installedBuild(read: () => Promise<{ build?: unknown } | undefined>): Promise<number> {
  const value = await read().catch(() => undefined);
  return Number.isSafeInteger(value?.build) ? (value!.build as number) : 0;
}

export async function findUpdate(base: string, installed: number, fetcher: Fetcher = fetch, key: JsonWebKey = UPDATE_PUBLIC_KEY): Promise<ReleaseDescriptor | undefined> {
  const res = await fetcher(`${base}latest.json`, { cache: 'no-store' });
  if (!res.ok) return undefined;
  const descriptor = parseDescriptor(await res.json().catch(() => undefined));
  if (!descriptor || descriptor.build <= installed) return undefined;
  return (await signatureValid(descriptor, key)) ? descriptor : undefined;
}

export async function downloadVerified(base: string, descriptor: ReleaseDescriptor, fetcher: Fetcher = fetch, key: JsonWebKey = UPDATE_PUBLIC_KEY): Promise<Uint8Array> {
  if (!(await signatureValid(descriptor, key))) throw new Error('the update is not signed by Xroga');
  if (descriptor.size > MAX_ZIP_BYTES) throw new Error('the update is larger than allowed');
  const res = await fetcher(`${base}${descriptor.zip}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`the update could not be downloaded (${res.status})`);
  const zip = new Uint8Array(await res.arrayBuffer());
  if (!(await zipMatches(descriptor, zip))) throw new Error('the downloaded update does not match its signature');
  return zip;
}

/** Download, verify and write. The caller reloads the extension afterwards. */
export async function installUpdate(base: string, descriptor: ReleaseDescriptor, folder: FolderLike, progress?: (done: number, total: number) => void,
  fetcher: Fetcher = fetch, key: JsonWebKey = UPDATE_PUBLIC_KEY): Promise<number> {
  const zip = await downloadVerified(base, descriptor, fetcher, key);
  return applyRelease(zip, folder, progress);
}
