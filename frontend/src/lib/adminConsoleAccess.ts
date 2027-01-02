/**
 * Server-side gate for the /admin page. The API applies the same policy to every request on its own, so this only
 * decides what HTML is sent. Keep in step with backend/src/admin/access.ts.
 */
export type ConsoleState = 'allowed' | 'needs_mfa' | 'denied';

export function consoleAllowlist(configured: string | undefined = process.env.XROGA_ADMIN_EMAILS): string[] {
  const extra = (configured ?? '').split(',').map((value) => value.trim().toLowerCase()).filter(Boolean);
  return [...new Set(['hello@xroga.com', ...extra])];
}

export function consoleState(user: { email?: string | null; email_confirmed_at?: string | null } | null, role: unknown, aal: unknown,
  allowlist: string[] = consoleAllowlist()): ConsoleState {
  const email = user?.email?.trim().toLowerCase();
  if (!email || !allowlist.includes(email) || !user?.email_confirmed_at) return 'denied';
  if (role !== 'owner' && role !== 'admin') return 'denied';
  return aal === 'aal2' ? 'allowed' : 'needs_mfa';
}
