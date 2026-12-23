'use client';

import {
  Suspense,
  useEffect,
  useState,
} from 'react';

import {
  useRouter,
  useSearchParams,
} from 'next/navigation';

import {
  publishOAuthResult,
} from '@/lib/oauthPopupResult';
import { xrogaConnect } from '@/lib/xrogaConnect';
import { finishReconnectWithRetry, takeReconnect } from '@/lib/pluginReconnect';

function CallbackHandler() {
  const router =
    useRouter();

  const searchParams =
    useSearchParams();

  const [
    message,
    setMessage,
  ] =
    useState(
      'Finishing connection…',
    );

  useEffect(() => {
    const error =
      searchParams.get(
        'error_description',
      ) ||
      searchParams.get(
        'error',
      );

    const status =
      searchParams.get(
        'status',
      );

    const failed =
      Boolean(error) ||
      status === 'failed' ||
      status === 'error';

    if (failed) {
      takeReconnect(); // A failed sign-in leaves the current connection as it is.
      const text =
        error ||
        'App authorization failed.';

      setMessage(text);

      publishOAuthResult({
        type:
          'xroga-composio-error',

        message: text,
      });

      setTimeout(() => {
        try {
          window.close();
        } catch {
          // Ignore.
        }

        if (
          !window.opener ||
          window.opener.closed
        ) {
          const query =
            new URLSearchParams({
              plugin:
                'error',

              message:
                text.slice(
                  0,
                  180,
                ),
            });

          router.replace(
            `/dashboard/integrations?${query.toString()}`,
          );
        }
      }, 800);

      return;
    }

    const pending = takeReconnect();
    if (pending) {
      // A reconnect: switch off the replaced account before reporting success.
      setMessage('Finishing reconnect…');
      void finishReconnectWithRetry(pending, xrogaConnect.finishReconnect)
        .then(() => {
          publishOAuthResult({ type: 'xroga-composio-connected', message: 'App reconnected to Xroga' });
          setMessage('App reconnected to Xroga');
        })
        .catch((reconnectError: unknown) => {
          const text = reconnectError instanceof Error ? reconnectError.message : 'Could not finish reconnecting.';
          publishOAuthResult({ type: 'xroga-composio-error', message: text });
          setMessage(text);
        })
        .finally(() => {
          setTimeout(() => {
            try { window.close(); } catch { /* Ignore. */ }
            if (!window.opener || window.opener.closed) router.replace('/dashboard/integrations?plugin=connected');
          }, 800);
        });
      return;
    }

    const successMessage =
      'App connected to Xroga';

    setMessage(
      successMessage,
    );

    publishOAuthResult({
      type:
        'xroga-composio-connected',

      message:
        successMessage,
    });

    setTimeout(() => {
      try {
        window.close();
      } catch {
        // Ignore.
      }

      if (
        !window.opener ||
        window.opener.closed
      ) {
        router.replace(
          '/dashboard/integrations?plugin=connected',
        );
      }
    }, 600);
  }, [
    router,
    searchParams,
  ]);

  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 px-4 text-center">
      <p className="text-sm font-medium text-[var(--text-primary)]">
        {message}
      </p>

      <p className="max-w-sm text-xs leading-5 text-[var(--text-muted)]">
        You can return to Xroga Plugins after this window closes.
      </p>
    </div>
  );
}

export default function PluginConnectionCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[40vh] animate-pulse" />
      }
    >
      <CallbackHandler />
    </Suspense>
  );
}
