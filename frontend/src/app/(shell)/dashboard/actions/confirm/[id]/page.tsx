'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  useParams,
  useRouter,
} from 'next/navigation';

import {
  apiFetch,
} from '@/lib/api';
import { plainValues } from '@/lib/plainData';
import { rememberConfirmedReadResult } from '@/lib/connectedAppResult';

type ConfirmationStatus =
  | 'pending'
  | 'executing'
  | 'consumed'
  | 'cancelled'
  | 'failed'
  | 'expired';

interface SafeConfirmation {
  id: string;

  status:
    ConfirmationStatus;

  summary: string;

  toolkit: string;

  risk:
    | 'read'
    | 'write'
    | 'destructive'
    | 'unknown';

  createdAt: string;

  expiresAt: string;
  request?: string;
  approval?: {
    preparedActionId: string; actionDigest: string; accountReference: string; operation: string;
    actionClass: string; destination: unknown; criticalParameters: unknown;
    spendMaximumMicroUsd: string | null; currency: string | null;
  };
  receipt?: { id: string; outcome: string; recordedAt: string; resultDigest?: string };
  toolSlug?: string;
  argumentsPreview?: string;
  researchReview?: Array<{ label: string; value: string }>;
}

function displayToolkitName(
  toolkit: string,
): string {
  return toolkit
    .split(
      /[_-]/g,
    )
    .filter(
      Boolean,
    )
    .map(
      (part) =>
        part
          .charAt(0)
          .toUpperCase() +
        part.slice(
          1,
        ),
    )
    .join(
      ' ',
    );
}

export default function BusinessActionConfirmationPage() {
  const params =
    useParams();

  const router =
    useRouter();

  const rawId =
    params?.id;

  const confirmationId =
    typeof rawId ===
      'string'
      ? rawId
      : Array.isArray(
            rawId,
          )
        ? rawId[0] ??
          ''
        : '';

  const [
    confirmation,
    setConfirmation,
  ] =
    useState<
      SafeConfirmation | null
    >(
      null,
    );

  const [
    loading,
    setLoading,
  ] =
    useState(
      true,
    );

  const [
    submitting,
    setSubmitting,
  ] =
    useState<
      | 'confirm'
      | 'cancel'
      | null
    >(
      null,
    );

  const [
    message,
    setMessage,
  ] =
    useState(
      '',
    );

  const [nextConfirmationId, setNextConfirmationId] = useState<string | null>(null);

  const [
    error,
    setError,
  ] =
    useState(
      '',
    );

  const load =
    useCallback(
      async () => {
        if (
          !confirmationId
        ) {
          setError(
            'This confirmation link is invalid.',
          );

          setLoading(
            false,
          );

          return;
        }

        setLoading(
          true,
        );

        setError(
          '',
        );

        try {
          const result =
            await apiFetch<{
              confirmation:
                SafeConfirmation;
            }>(
              `/api/phase1/business-actions/confirmations/${encodeURIComponent(
                confirmationId,
              )}`,
            );

          setConfirmation(
            result.confirmation,
          );
        } catch (
          loadError
        ) {
          setError(
            loadError instanceof
              Error
              ? loadError.message
              : 'Xroga could not load this confirmation.',
          );
        } finally {
          setLoading(
            false,
          );
        }
      },

      [
        confirmationId,
      ],
    );

  useEffect(
    () => {
      void load();
    },

    [
      load,
    ],
  );

  const appName =
    useMemo(
      () =>
        confirmation
          ? displayToolkitName(
              confirmation.toolkit,
            )
          : '',

      [
        confirmation,
      ],
    );

  const expiresLabel =
    useMemo(
      () => {
        if (
          !confirmation
        ) {
          return '';
        }

        const date =
          new Date(
            confirmation.expiresAt,
          );

        return Number.isNaN(
          date.getTime(),
        )
          ? ''
          : date.toLocaleString();
      },

      [
        confirmation,
      ],
    );

  const confirm =
    async () => {
      if (
        !confirmationId ||
        submitting
      ) {
        return;
      }

      setSubmitting(
        'confirm',
      );

      setError(
        '',
      );

      try {
        const result =
          await apiFetch<{
            ok: boolean;

            response: string;

            confirmation:
              SafeConfirmation;

            nextConfirmationId?: string | null;
          }>(
            `/api/phase1/business-actions/confirmations/${encodeURIComponent(
              confirmationId,
            )}/confirm`,

            {
              method:
                'POST',

              body:
                JSON.stringify(
                  {},
                ),
            },
          );

        setConfirmation(
          result.confirmation,
        );

        setMessage(
          result.confirmation.toolkit === 'xroga-native-research'
            ? 'Open the saved research result.'
            : result.response || 'Action completed.',
        );
        setNextConfirmationId(result.nextConfirmationId ?? null);
        if (result.confirmation.risk === 'read' && result.confirmation.toolkit !== 'xroga-native-research') {
          rememberConfirmedReadResult(confirmationId, result.response);
        }
      } catch (
        confirmError
      ) {
        setError(
          confirmError instanceof
            Error
            ? confirmError.message
            : 'Xroga could not complete this action.',
        );

        await load();
      } finally {
        setSubmitting(
          null,
        );
      }
    };

  const cancel =
    async () => {
      if (
        !confirmationId ||
        submitting
      ) {
        return;
      }

      setSubmitting(
        'cancel',
      );

      setError(
        '',
      );

      try {
        const result =
          await apiFetch<{
            ok: boolean;

            confirmation:
              SafeConfirmation;
          }>(
            `/api/phase1/business-actions/confirmations/${encodeURIComponent(
              confirmationId,
            )}/cancel`,

            {
              method:
                'POST',

              body:
                JSON.stringify(
                  {},
                ),
            },
          );

        setConfirmation(
          result.confirmation,
        );

        setMessage(
          result.confirmation
            .status ===
          'cancelled'
            ? 'Action cancelled. Nothing was changed.'
            : 'This action is no longer pending.',
        );
      } catch (
        cancelError
      ) {
        setError(
          cancelError instanceof
            Error
            ? cancelError.message
            : 'Xroga could not cancel this action.',
        );

        await load();
      } finally {
        setSubmitting(
          null,
        );
      }
    };

  const pending =
    confirmation
      ?.status ===
    'pending';
  const research = confirmation?.toolkit === 'xroga-native-research';
  const canConfirm = research ? Boolean(confirmation?.researchReview?.length) : Boolean(confirmation?.approval);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-10 sm:px-6">
      <div className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-[var(--text-secondary)]">
          {research ? 'Workspace research' : 'Xroga Connect'}
        </p>

        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          {research ? 'Review research information' : confirmation?.risk === 'read' ? 'Review read' : 'Review action'}
        </h1>

        <p className="text-sm leading-6 text-[var(--text-secondary)]">
          {research
            ? 'Approve sending the information below for this research request.'
            : confirmation?.risk === 'read'
              ? 'Xroga reads from your app only after you approve this exact request.'
              : 'High-risk connected-app actions run only after you approve the exact prepared action.'}
        </p>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-6">
          <p className="text-sm text-[var(--text-secondary)]">
            Loading confirmation…
          </p>
        </div>
      ) : error && !confirmation ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-6">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            Confirmation unavailable
          </p>

          <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">
            {error}
          </p>
        </div>
      ) : confirmation ? (
        <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-raised)]">
          <div className="space-y-5 p-6">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.14em] text-[var(--text-secondary)]">
                {research ? 'Information sharing' : 'Exact action'}
              </p>

              <p className="mt-2 text-base font-medium leading-7 text-[var(--text-primary)]">
                {research ? 'Review the information to send with this research request.' : confirmation.summary}
              </p>
            </div>

            {!research && confirmation.request ? <div className="rounded-xl border border-blue-500/25 bg-blue-500/[0.06] px-4 py-3"><p className="text-xs font-semibold uppercase tracking-[0.12em] text-blue-500">Your original request</p><p className="mt-1 text-sm leading-6 text-[var(--text-primary)]">{confirmation.request}</p></div> : null}

            {!research && confirmation.toolSlug ? <div className="rounded-xl border border-[var(--border-subtle)] px-4 py-3"><p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-secondary)]">Prepared app operation</p><p className="mt-1 break-all font-mono text-sm text-[var(--text-primary)]">{confirmation.toolSlug}</p><p className="mt-3 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-secondary)]">Arguments to review (secrets redacted)</p><pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-all text-xs leading-5 text-[var(--text-primary)]">{confirmation.argumentsPreview ?? '{}'}</pre></div> : null}

            <div className="grid gap-4 sm:grid-cols-2">
              {!research && <div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Application
                </p>

                <p className="mt-1 text-sm font-medium text-[var(--text-primary)]">
                  {appName}
                </p>
              </div>}

              <div>
                <p className="text-xs text-[var(--text-secondary)]">
                  {research ? 'Purpose' : 'Risk'}
                </p>

                <p className="mt-1 text-sm font-medium capitalize text-[var(--text-primary)]">
                  {research ? 'Information sharing' : confirmation.risk}
                </p>
              </div>

              <div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Status
                </p>

                <p className="mt-1 text-sm font-medium capitalize text-[var(--text-primary)]">
                  {confirmation.status}
                </p>
              </div>

              <div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Expires
                </p>

                <p className="mt-1 text-sm font-medium text-[var(--text-primary)]">
                  {expiresLabel || 'Soon'}
                </p>
              </div>
            </div>

            {!research && <div className="rounded-xl border border-[var(--border-subtle)] px-4 py-3">
              <p className="text-xs leading-5 text-[var(--text-secondary)]">
                Confirming authorizes only this account and exact prepared action. Provider credentials and sessions stay on the server. Sensitive parameter values are redacted below.
              </p>
            </div>}

            {research && confirmation.researchReview?.length ? (
              <dl className="space-y-3 rounded-xl border border-[var(--border-subtle)] p-4" aria-label="Information to send">
                {confirmation.researchReview.map(({ label, value }, index) => (
                  <div key={index}>
                    <dt className="text-xs font-medium text-[var(--text-secondary)]">{label}</dt>
                    <dd className="mt-1 whitespace-pre-wrap break-words text-sm">{value}</dd>
                  </div>
                ))}
              </dl>
            ) : !research && confirmation.approval ? (
              <section className="space-y-3 rounded-xl border border-[var(--border-subtle)] p-4" aria-label="Exact action approval">
                <dl className="space-y-2 break-all text-sm">
                  <div><dt className="text-[var(--text-secondary)]">Account</dt><dd>{confirmation.approval.accountReference}</dd></div>
                  <div><dt className="text-[var(--text-secondary)]">Operation</dt><dd>{confirmation.approval.operation}</dd></div>
                  <div><dt className="text-[var(--text-secondary)]">Destination</dt><dd>{confirmation.approval.destination === undefined || confirmation.approval.destination === null ? 'See the details below' : plainValues(confirmation.approval.destination).map(({ name, value }) => (name ? `${name}: ${value}` : value)).join(' · ')}</dd></div>
                  <div><dt className="text-[var(--text-secondary)]">Approved spend ceiling</dt><dd>{confirmation.approval.spendMaximumMicroUsd === null ? 'This cannot spend money' : `Up to ${Number(confirmation.approval.spendMaximumMicroUsd) / 1_000_000} ${confirmation.approval.currency}`}</dd></div>
                </dl>
                <p className="text-xs text-[var(--text-secondary)]">What will be sent</p>
                <dl className="max-h-72 space-y-2 overflow-auto text-sm">
                  {plainValues(confirmation.approval.criticalParameters).map(({ name, value }, index) => (
                    <div key={index}><dt className="text-xs text-[var(--text-secondary)]">{name || 'Value'}</dt><dd className="whitespace-pre-wrap break-words" dir="auto">{value}</dd></div>
                  ))}
                </dl>
                <details className="text-xs text-[var(--text-secondary)]"><summary className="cursor-pointer">Reference for support</summary><p className="mt-1 break-all font-mono">{confirmation.approval.actionDigest}</p></details>
              </section>
            ) : pending ? (
              <p role="alert" className="text-sm text-[var(--text-secondary)]">This older action needs to be prepared again before it can be confirmed.</p>
            ) : null}

            {!research && confirmation.receipt ? (
              <p className="break-all text-xs text-[var(--text-secondary)]">
                {confirmation.receipt.outcome === 'provider_reported_success'
                  ? 'Done.'
                  : confirmation.receipt.outcome === 'dispatch_uncertain'
                    ? 'Xroga could not tell whether this finished. Check the app before trying again.'
                    : 'Nothing was done.'}
              </p>
            ) : null}

            {message ? (
              // Keep the result's own line breaks so app data reads as lines, not one paragraph.
              <div className="max-h-[28rem] overflow-auto whitespace-pre-wrap break-words text-sm font-medium text-[var(--text-primary)]">
                {message}
              </div>
            ) : null}

            {nextConfirmationId ? <a className="inline-flex rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-white" href={`/dashboard/actions/confirm/${encodeURIComponent(nextConfirmationId)}`}>Review next workflow step</a> : null}

            {error ? (
              <p className="text-sm text-red-500">
                {error}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] p-4 sm:flex-row sm:justify-end">
            {pending ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    void cancel();
                  }}
                  disabled={Boolean(
                    submitting,
                  )}
                  className="rounded-xl border border-[var(--border-subtle)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] transition-opacity disabled:opacity-50"
                >
                  {submitting ===
                  'cancel'
                    ? 'Cancelling…'
                    : 'Cancel'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    void confirm();
                  }}
                  disabled={Boolean(submitting) || !canConfirm}
                  className="rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-white transition-opacity disabled:opacity-50"
                >
                  {submitting ===
                  'confirm'
                    ? 'Confirming…'
                    : research ? 'Approve information sharing' : 'Confirm action'}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  router.back();
                }}
                className="rounded-xl border border-[var(--border-subtle)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)]"
              >
                Back to Xroga
              </button>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
