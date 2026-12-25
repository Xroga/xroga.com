'use client';

import { type FormEvent, useEffect, useState } from 'react';
import { LockKeyhole } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthFlowFrame } from '@/components/auth/AuthFlowFrame';
import { AuthGradientButton, AuthModernInput, AuthModernLabel } from '@/components/auth/AuthModern';
import { getPasswordStrength } from '@/lib/passwordStrength';
import { createClient } from '@/lib/supabase/client';
import { clearRecoveryMarker } from './actions';

export function ResetPasswordForm({ callbackVerified }: { callbackVerified: boolean }) {
  const router = useRouter();
  const [ready, setReady] = useState(callbackVerified);
  const [recoveryToken, setRecoveryToken] = useState('');
  const [checking, setChecking] = useState(true);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('token_hash');
    if (token) {
      setRecoveryToken(token);
      window.history.replaceState(null, '', '/auth/reset-password');
    }
    setChecking(false);
    // A callback-mediated link was redeemed once on the server; that is passed in as callbackVerified.
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('');
    if (password !== confirm) { setError('Passwords do not match.'); return; }
    if (getPasswordStrength(password).score < 2) { setError('Choose a stronger password.'); return; }
    setPending(true);
    try {
      // The emailed link is used up only now, on the person's own click.
      if (!ready) {
        const { error: verifyError } = await createClient().auth.verifyOtp({ token_hash: recoveryToken, type: 'recovery' });
        if (verifyError) { setRecoveryToken(''); return; }
        setReady(true);
      }
      const { error: updateError } = await createClient().auth.updateUser({ password });
      if (updateError) {
        setError(updateError.code === 'same_password' ? 'That is your current password. Choose a different one.' : 'Password could not be updated. Request a new link and try again.');
        return;
      }
      setDone(true);
      await clearRecoveryMarker().catch(() => undefined);
      await createClient().auth.signOut();
      window.setTimeout(() => router.replace('/auth/login?reset=success'), 1200);
    } catch { setError('Password could not be updated. Please try again.'); }
    finally { setPending(false); }
  }

  return <AuthFlowFrame title="Choose a new password" subtitle="Set a new password for your Xroga account.">
    {done ? <p role="status" className="text-sm text-emerald-400">Password updated. Taking you to sign in…</p> : checking ?
      <p role="status" className="text-sm text-[var(--auth-text)]">Checking your reset link…</p> : !ready && !recoveryToken ?
      <p role="alert" className="text-sm text-[var(--auth-text)]">This reset link has been used or has expired. <Link href="/auth/forgot-password" className="text-[#69a4ff] underline">Send me a new link</Link></p> :
      <form onSubmit={save} className="space-y-4">
        <div><AuthModernLabel htmlFor="new-password">New password</AuthModernLabel><AuthModernInput id="new-password" type="password" required minLength={8} autoComplete="new-password" icon={<LockKeyhole className="h-4 w-4" />} value={password} onChange={event => setPassword(event.target.value)} /></div>
        <div><AuthModernLabel htmlFor="confirm-password">Confirm password</AuthModernLabel><AuthModernInput id="confirm-password" type="password" required minLength={8} autoComplete="new-password" icon={<LockKeyhole className="h-4 w-4" />} value={confirm} onChange={event => setConfirm(event.target.value)} /></div>
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <AuthGradientButton type="submit" disabled={pending}>{pending ? 'Updating…' : 'Update password'}</AuthGradientButton>
      </form>}
  </AuthFlowFrame>;
}
