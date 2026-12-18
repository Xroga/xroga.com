import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { OAUTH_NEXT_COOKIE } from '@/lib/supabase/oauthReturn';
import { RECOVERY_COOKIE, RECOVERY_MAX_AGE_SECONDS, RECOVERY_PATH, redeemAuthCallback } from '@/lib/supabase/recoverySession';

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const supabase = await createClient();
  const outcome = await redeemAuthCallback({
    code: searchParams.get('code'),
    tokenHash: searchParams.get('token_hash'),
    type: searchParams.get('type'),
    next: searchParams.get('next'),
    cookieNext: request.cookies.get(OAUTH_NEXT_COOKIE)?.value,
  }, supabase.auth);

  if (outcome.kind === 'failed') {
    // A spent or expired reset link says so on the reset page, signed in or not.
    const reset = searchParams.get('next') === RECOVERY_PATH;
    return NextResponse.redirect(`${origin}${reset ? `${RECOVERY_PATH}?expired=1` : outcome.path}`);
  }

  // Straight to where they were going: no extra step after signing in.
  const response = NextResponse.redirect(`${origin}${outcome.path}`);
  response.cookies.delete({ name: OAUTH_NEXT_COOKIE, path: '/auth/callback' });
  if (outcome.recoveryUserId) {
    // Server-set proof that this exact user just redeemed a recovery link. Never readable by page scripts.
    response.cookies.set({
      name: RECOVERY_COOKIE, value: outcome.recoveryUserId, httpOnly: true, sameSite: 'lax',
      secure: origin.startsWith('https:'), path: RECOVERY_PATH.replace('/reset-password', ''), maxAge: RECOVERY_MAX_AGE_SECONDS,
    });
  }
  return response;
}
