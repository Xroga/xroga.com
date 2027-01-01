'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import styles from './admin.module.css';

/** Asks for the authenticator code that raises this session to two-factor assurance. */
export default function MfaStepUp() {
  const [factorId, setFactorId] = useState<string | null | undefined>(undefined);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void createClient().auth.mfa.listFactors().then(({ data, error: failed }) => {
      if (failed) setError('Two-factor settings could not be read. Reload the page.');
      setFactorId(data?.totp.find((factor) => factor.status === 'verified')?.id ?? null);
    });
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!factorId) return;
    setBusy(true); setError('');
    const { error: failed } = await createClient().auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
    if (failed) { setError('That code was not accepted.'); setBusy(false); return; }
    window.location.reload();
  }

  return (
    <main className={styles.gate} data-theme="dark">
      <div className={styles.gateCard}>
        <h1>Two-factor verification</h1>
        {factorId === undefined && <p>Checking…</p>}
        {factorId === null && <p>The console needs an authenticator app. Turn on two-factor authentication under <a href="/settings?section=security">Settings, Security</a>, then come back.</p>}
        {factorId && (
          <form onSubmit={submit}>
            <label htmlFor="mfa-code">6-digit code from your authenticator app</label>
            <input id="mfa-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" required value={code} onChange={(e) => setCode(e.target.value)} />
            <button type="submit" disabled={busy}>{busy ? 'Verifying…' : 'Verify'}</button>
          </form>
        )}
        {error && <p role="alert" className={styles.error}>{error}</p>}
      </div>
    </main>
  );
}
