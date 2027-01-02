/**
 * Who may open the founder analytics console.
 *
 * Every condition is read from the server: the allowlist from the API's own configuration, the email and its
 * confirmation from Supabase Auth, and the role from the database. Nothing is taken from a request body, header or
 * query string. No two-factor step is asked for (owner decision 2027-01-02): the account sign-in is the only proof.
 */
export type ConsoleDenial = 'identity' | 'role';

export const DEFAULT_ADMIN_EMAIL = 'hello@xroga.com';

/** Additional administrators are added by the operator in XROGA_ADMIN_EMAILS; they also need the owner or admin role. */
export function adminAllowlist(env: NodeJS.ProcessEnv = process.env): string[] {
  const extra = (env.XROGA_ADMIN_EMAILS ?? '').split(',').map((value) => value.trim().toLowerCase()).filter(Boolean);
  return [...new Set([DEFAULT_ADMIN_EMAIL, ...extra])];
}

export function decideConsoleAccess(input: {
  email?: string | null; emailConfirmedAt?: string | null; bannedUntil?: string | null; role?: unknown;
}, allowlist: string[]): { allowed: true } | { allowed: false; reason: ConsoleDenial } {
  const email = input.email?.trim().toLowerCase();
  if (!email || !allowlist.includes(email) || !input.emailConfirmedAt) return { allowed: false, reason: 'identity' };
  if (input.bannedUntil && Date.parse(input.bannedUntil) > Date.now()) return { allowed: false, reason: 'identity' };
  if (input.role !== 'owner' && input.role !== 'admin') return { allowed: false, reason: 'role' };
  return { allowed: true };
}
