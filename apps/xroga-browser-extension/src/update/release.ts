// A release descriptor and how it is trusted. The descriptor says which build is current and carries a signature over its own fields and the zip's
// SHA-256, made with a key that stays with the owner. The extension only trusts a build whose signature checks against the public key compiled
// into it, so the place the files are hosted does not have to be trusted.

export interface ReleaseDescriptor {
  /** Increases with every release (seconds since 1970 when it was built). */
  build: number;
  /** The short git commit the build came from. */
  commit: string;
  /** SHA-256 of the zip, lower-case hex. */
  sha256: string;
  size: number;
  /** File name of the zip next to latest.json. */
  zip: string;
  /** ECDSA P-256 signature (raw r||s, base64url) over signedText(). */
  signature: string;
}

const HEX = /^[0-9a-f]{64}$/;
const B64URL = /^[A-Za-z0-9_-]+$/;
const ZIP_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.zip$/;

/** The exact bytes that are signed: every field that decides what gets installed. */
export function signedText(d: Omit<ReleaseDescriptor, 'signature'>): string {
  return ['xroga-extension-update/1', d.build, d.commit, d.sha256, d.size, d.zip].join('\n');
}

export function parseDescriptor(value: unknown): ReleaseDescriptor | undefined {
  const d = value as Partial<ReleaseDescriptor> | null;
  if (!d || typeof d !== 'object') return undefined;
  if (!Number.isSafeInteger(d.build) || (d.build as number) <= 0) return undefined;
  if (typeof d.commit !== 'string' || !/^[0-9a-f]{7,40}$/.test(d.commit)) return undefined;
  if (typeof d.sha256 !== 'string' || !HEX.test(d.sha256)) return undefined;
  if (!Number.isSafeInteger(d.size) || (d.size as number) <= 0 || (d.size as number) > 300 * 1024 * 1024) return undefined;
  if (typeof d.zip !== 'string' || !ZIP_NAME.test(d.zip)) return undefined;
  if (typeof d.signature !== 'string' || !B64URL.test(d.signature)) return undefined;
  return d as ReleaseDescriptor;
}

const bytesOfB64Url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
  return [...digest].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** True only when the signature over the descriptor's fields was made by the owner's key. */
export async function signatureValid(d: ReleaseDescriptor, publicKey: JsonWebKey): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey('jwk', publicKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const { signature, ...rest } = d;
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, bytesOfB64Url(signature) as BufferSource,
      new TextEncoder().encode(signedText(rest)) as BufferSource);
  } catch {
    return false;
  }
}

/** The zip is the one that was signed: its size and hash match the descriptor. */
export async function zipMatches(d: ReleaseDescriptor, zip: Uint8Array): Promise<boolean> {
  return zip.length === d.size && (await sha256Hex(zip)) === d.sha256;
}
