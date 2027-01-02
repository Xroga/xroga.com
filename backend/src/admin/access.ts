/**
 * Who may open the founder analytics console.
 *
 * Every condition is read from the server: the allowlist from the API's own configuration, the email and its
 * confirmation from Supabase Auth, the role from the database, and the assurance level from the access token that
 * authMiddleware has already verified. Nothing is taken from a request body, header or query string.
 */
export type ConsoleDenial = 'identity' | 'role' | 'assurance';

export const DEFAULT_ADMIN_EMAIL = 'hello@xroga.com';

/** Additional administrators are added by the operator in XROGA_ADMIN_EMAILS; they also need the owner or admin role. */
export function adminAllowlist(env: NodeJS.ProcessEnv = process.env): string[] {
  const extra = (env.XROGA_ADMIN_EMAILS ?? '').split(',').map((value) => value.trim().toLowerCase()).filter(Boolean);
  return [...new Set([DEFAULT_ADMIN_EMAIL, ...extra])];
}

export function decideConsoleAccess(input: {
  email?: string | null; emailConfirmedAt?: string | null; bannedUntil?: string | null; role?: unknown; aal?: unknown;
}, allowlist: string[]): { allowed: true } | { allowed: false; reason: ConsoleDenial } {
  const email = input.email?.trim().toLowerCase();
  if (!email || !allowlist.includes(email) || !input.emailConfirmedAt) return { allowed: false, reason: 'identity' };
  if (input.bannedUntil && Date.parse(input.bannedUntil) > Date.now()) return { allowed: false, reason: 'identity' };
  if (input.role !== 'owner' && input.role !== 'admin') return { allowed: false, reason: 'role' };
  if (input.aal !== 'aal2') return { allowed: false, reason: 'assurance' };
  return { allowed: true };
}

/** Reads a claim from a token whose signature has ALREADY been verified. Never call this on an unverified token. */
export function verifiedTokenAssurance(token: string | undefined, userId: string): string | null {
  try {
    const payload = JSON.parse(Buffer.from(token!.split('.')[1]!, 'base64url').toString('utf8')) as { sub?: unknown; aal?: unknown };
    return payload.sub === userId && typeof payload.aal === 'string' ? payload.aal : null;
  } catch {
    return null;
  }
}
