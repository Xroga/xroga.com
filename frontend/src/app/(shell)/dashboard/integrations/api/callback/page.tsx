'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import toast from 'react-hot-toast';
import { getAccessToken } from '@/lib/api';
import { customApi } from '@/lib/customApi';

/** The person comes back here from the sign-in page of their own API (RFC-005). */
function CallbackHandler() {
  const router = useRouter();
  const said = useSearchParams();
  const started = useRef(false);
  const [message, setMessage] = useState('Finishing the sign-in…');

  useEffect(() => {
    // The code is good once, so it is used once.
    if (started.current) return;
    started.current = true;
    const code = said.get('code');
    const state = said.get('state');
    const refused = said.get('error_description') || said.get('error');
    const issuer = said.get('iss');
    const leave = (text: string, good: boolean) => {
      setMessage(text);
      if (good) toast.success(text); else toast.error(text);
      router.replace('/dashboard/integrations');
    };
    void (async () => {
      if (refused || !code || !state) { leave(refused ? `The service did not sign you in: ${refused.slice(0, 180)}` : 'The sign-in was not completed.', false); return; }
      try {
        // Xroga's own session may still be loading on this fresh page.
        for (let tries = 0; tries < 32 && !(await getAccessToken()); tries += 1) await new Promise((next) => setTimeout(next, 250));
        const { api } = await customApi.finishSignIn({ code, state, ...(issuer ? { issuer } : {}) });
        leave(`${api.name} is connected. Ask for it in the chat.`, true);
      } catch (error) {
        leave(error instanceof Error ? error.message : 'Could not finish the sign-in.', false);
      }
    })();
  }, [router, said]);

  return (
    <div className="flex min-h-[40vh] items-center justify-center px-4 text-center">
      <p role="status" className="text-sm font-medium text-[var(--text-primary)]">{message}</p>
    </div>
  );
}

export default function OwnApiSignInCallbackPage() {
  return (
    <Suspense fallback={<div className="min-h-[40vh] animate-pulse" />}>
      <CallbackHandler />
    </Suspense>
  );
}
