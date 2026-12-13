/**
 * The live Workspace is for signed-in people only. A visitor is sent to sign in and arrives in the Workspace after
 * doing so. Local and automated browser checks, which have no accounts, still open the old guest view.
 */
export function visitorMustSignIn(signedIn: boolean, deployment: string | undefined): boolean {
  return !signedIn && deployment === 'production';
}

export const SIGN_IN_FOR_WORKSPACE = '/auth/login?next=%2Fworkspace';

/**
 * The extension opens the Workspace with its pairing in the address. A visitor who has to sign in first must come back
 * to that same address, or signing in never connects the extension. The layout cannot read the address, so this runs
 * before it. Returns the sign-in address, or nothing when the request should carry on.
 */
export function signInForPairing(path: string, search: string, cookies: string[], deployment: string | undefined): string | undefined {
  if (path !== '/workspace' || !new URLSearchParams(search).get('browserPair')) return;
  if (!visitorMustSignIn(cookies.some(name => /^sb-.+-auth-token(\.\d+)?$/.test(name)), deployment)) return;
  return `/auth/login?next=${encodeURIComponent(path + search)}`;
}
