'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

import { createClient } from '@/lib/supabase/client';
import { safeAuthError } from '@/lib/supabase/authErrors';
import { GOOGLE_CLIENT_ID, GOOGLE_SCRIPT, googleIdentityAllowed, newNonce } from '@/lib/supabase/googleIdentity';

type GoogleIdentity = {
  initialize(options: Record<string, unknown>): void;
  renderButton(parent: HTMLElement, options: Record<string, unknown>): void;
};

const identity = () => (window as unknown as { google?: { accounts?: { id?: GoogleIdentity } } }).google?.accounts?.id;

function loadScript(): Promise<GoogleIdentity> {
  return new Promise((resolve, reject) => {
    const ready = identity();
    if (ready) return resolve(ready);
    let script = document.querySelector<HTMLScriptElement>(`script[src="${GOOGLE_SCRIPT}"]`);
    if (!script) {
      script = document.createElement('script');
      script.src = GOOGLE_SCRIPT;
      script.async = true;
      document.head.appendChild(script);
    }
    script.addEventListener('load', () => {
      const loaded = identity();
      if (loaded) resolve(loaded); else reject(new Error('Google sign-in did not load'));
    });
    script.addEventListener('error', () => reject(new Error('Google sign-in did not load')));
  });
}

/**
 * Google's own button, so its consent screen names xroga.com rather than the
 * database host. Until it has drawn (or where Google has not authorised this
 * address, or the script is blocked) the redirect button is shown instead.
 */
export function GoogleSignIn({ nextPath, onError, className, fallback }: {
  nextPath: string;
  onError: (message: string) => void;
  className?: string;
  fallback: ReactNode;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const report = useRef(onError);
  report.current = onError;

  useEffect(() => {
    if (!googleIdentityAllowed(window.location.origin)) return;
    let gone = false;
    void (async () => {
      const [google, nonce] = await Promise.all([loadScript(), newNonce()]);
      const parent = holder.current;
      if (gone || !parent) return;
      google.initialize({
        client_id: GOOGLE_CLIENT_ID,
        nonce: nonce.hashed,
        use_fedcm_for_button: true,
        callback: async ({ credential }: { credential?: string }) => {
          if (!credential) return;
          setSigningIn(true);
          try {
            const { error } = await createClient().auth.signInWithIdToken({ provider: 'google', token: credential, nonce: nonce.raw });
            if (error) throw error;
            window.location.assign(nextPath);
          } catch (error) {
            setSigningIn(false);
            report.current(safeAuthError(error, 'Google sign-in failed. Please try again.'));
          }
        },
      });
      google.renderButton(parent, {
        type: 'standard', theme: 'outline', size: 'large', shape: 'rectangular',
        text: 'continue_with', logo_alignment: 'center',
        width: Math.min(400, Math.max(200, Math.round(parent.parentElement?.clientWidth ?? 320))),
      });
      setDrawn(true);
    })().catch(() => { /* the redirect button stays */ });
    return () => { gone = true; };
  }, [nextPath]);

  return (
    <div className={className}>
      {!drawn && fallback}
      {/* Kept in the page while hidden so its width can be measured. */}
      <div
        ref={holder}
        aria-busy={signingIn}
        className={drawn ? `flex min-h-[44px] justify-center [color-scheme:light] ${signingIn ? 'pointer-events-none opacity-60' : ''}` : 'h-0 overflow-hidden'}
      />
    </div>
  );
}
