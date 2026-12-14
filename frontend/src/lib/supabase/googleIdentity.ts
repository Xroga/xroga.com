/** The public id of the Google web client that Supabase also verifies tokens for. */
export const GOOGLE_CLIENT_ID = '574998934848-28kn45hktfb2vda7jm6lgee3ao9lahbu.apps.googleusercontent.com';

export const GOOGLE_SCRIPT = 'https://accounts.google.com/gsi/client';

/** Google refuses addresses that are not listed on the client. */
export function googleIdentityAllowed(origin: string): boolean {
  return origin === 'https://xroga.com';
}

/** Google signs the hashed value into the token; Supabase hashes the raw one and compares. */
export async function newNonce(): Promise<{ raw: string; hashed: string }> {
  const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  const raw = hex(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  return { raw, hashed: hex(new Uint8Array(digest)) };
}
