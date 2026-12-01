/**
 * The live Workspace is for signed-in people only. A visitor is sent to sign in and arrives in the Workspace after
 * doing so. Local and automated browser checks, which have no accounts, still open the old guest view.
 */
export function visitorMustSignIn(signedIn: boolean, deployment: string | undefined): boolean {
  return !signedIn && deployment === 'production';
}

export const SIGN_IN_FOR_WORKSPACE = '/auth/login?next=%2Fworkspace';
