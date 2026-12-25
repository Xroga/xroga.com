'use client';

import { calloutTone, keepTitleLines, nodeText } from '@/lib/answerCallout';
import React, {
  useCallback,
  useEffect,
  useState,
} from 'react';
import { Search } from 'lucide-react';
import { CodePanel } from '@/components/native-openui/upstream/components/code-panel';
import { SortableAnswerTable } from '@/components/terminal/SortableAnswerTable';
import { withBrandMarks } from '@/lib/brandMarks';
import { splitBadges, takeAccent, takeMark } from '@/lib/answerMarks';
import { repairAnswerMarkup } from '@/lib/repairAnswer';
import { asReadingLines } from '@/lib/readingLines';
import { usesWorkspaceMarks, withoutOrphanCitations } from '@/lib/savedNativeAnswer';
import { MarkdownBlocks } from '@/components/native-openui/upstream/components/markdown';
import { evidenceCitation } from '@/components/native-openui/evidence';
import { AnswerIcon, hasIcon } from '@/components/native-openui/upstream/components/answer-icon';
import { SourceCitation } from '@/components/terminal/SourceCitation';
import { PluginBrandLogo } from '@/components/integrations/PluginBrandLogo';
import { PluginPermissionControl } from '@/components/integrations/PluginPermissionControl';

import ReactMarkdown, {
  type Components,
  type UrlTransform,
} from 'react-markdown';

import remarkGfm from 'remark-gfm';
import { citationLabelNumber, numberedCitation, remarkSourceCitations, safeSourceUrl, type CitationSource } from './xrogaCitations';

import {
  ApiError,
  api,
  apiFetch,
} from './api';

import {
  clearOAuthResult,
  subscribeOAuthResults,
} from './oauthPopupResult';

import { filesFor } from './connectFiles';
import { xrogaConnect } from './xrogaConnect';
import { compactConnectedAppConfirmationMarkdown, previewConnectedAppResult, readableActionResult, readableResultRows, readableActionSpend, takeConfirmedReadResult, workspaceReviewId } from './connectedAppResult';
import { RESEARCH_RECEIPT_AVAILABLE } from './researchHandoff';
import { isCustomApiToolkit } from './customApiText';

function joinClasses(
  ...values:
    Array<
      string |
      undefined
    >
): string {
  return values
    .filter(
      Boolean,
    )
    .join(
      ' ',
    );
}

/** Blocks script/data protocols while retaining normal web, mail, fragment and app-relative links. */
export const safeMarkdownUrl:
  UrlTransform = (
    url,
    key,
  ) => {
    const value =
      url.trim();

    if (
      !value
    ) {
      return '';
    }

    if (
      value.startsWith(
        '#',
      ) ||
      value.startsWith(
        '/',
      ) ||
      value.startsWith(
        './',
      ) ||
      value.startsWith(
        '../',
      )
    ) {
      return value;
    }

    try {
      const parsed =
        new URL(
          value,
        );

      if (
        key ===
        'src'
      ) {
        return parsed.protocol ===
          'https:'
          ? value
          : '';
      }

      return [
        'https:',
        'http:',
        'mailto:',
      ].includes(
        parsed.protocol,
      )
        ? value
        : '';
    } catch {
      return '';
    }
  };

type ConfirmationStatus =
  | 'pending'
  | 'executing'
  | 'consumed'
  | 'cancelled'
  | 'failed'
  | 'expired';

interface SafeConfirmation {
  id: string;
  request?: string;
  status:
    ConfirmationStatus;
  summary:
    string;
  toolkit:
    string;
  risk:
    'read' |
    'write' |
    'destructive' |
    'unknown';
  createdAt:
    string;
  expiresAt:
    string;
  approval?: { spendMaximumMicroUsd: string | null; currency: string | null };
  researchReview?: Array<{ label: string; value: string }>;
}

function toolkitLabel(
  toolkit: string,
): string {
  // The person's own API (RFC-004): the card's sentence already names it.
  if (isCustomApiToolkit(toolkit)) return 'Your API';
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
        part.slice(1),
    )
    .join(
      ' ',
    );
}

export function BusinessActionConfirmationInline({
  confirmationId,
}: {
  confirmationId:
    string;
}) {
  const [
    confirmation,
    setConfirmation,
  ] =
    useState<
      SafeConfirmation |
      null
    >(
      null,
    );

  const [
    busy,
    setBusy,
  ] =
    useState<
      'confirm' |
      'cancel' |
      null
    >(
      null,
    );

  const [
    notice,
    setNotice,
  ] =
    useState<
      string |
      null
    >(
      null,
    );

  const [
    failed,
    setFailed,
  ] =
    useState(
      false,
    );

  const [researchReviewOpen, setResearchReviewOpen] = useState(false);
  const [readDetails, setReadDetails] = useState<string | null>(null);
  const [requestOpen, setRequestOpen] = useState(false);

  useEffect(
    () => {
      let active =
        true;

      void apiFetch<{
        confirmation:
          SafeConfirmation;
      }>(
        `/api/phase1/business-actions/confirmations/${encodeURIComponent(
          confirmationId,
        )}`,
      )
        .then(
          (result) => {
            if (
              active
            ) {
              setConfirmation(
                result.confirmation,
              );
              // A read confirmed on its review page comes back here once, in this tab only.
              const read = result.confirmation.status === 'consumed' && result.confirmation.risk === 'read'
                ? takeConfirmedReadResult(confirmationId) : null;
              if (read) {
                setNotice(readableActionResult(read));
                setReadDetails(previewConnectedAppResult(read).details);
              }
            }
          },
        )
        .catch(
          (error) => {
            if (
              active
            ) {
              setFailed(
                true,
              );

              setNotice(
                error instanceof
                  Error
                  ? error.message
                  : 'This action confirmation is unavailable.',
              );
            }
          },
        );

      return () => {
        active =
          false;
      };
    },
    [
      confirmationId,
    ],
  );

  const confirm =
    useCallback(
      async () => {
        if (
          busy ||
          confirmation
            ?.status !==
            'pending' ||
          (confirmation.toolkit === 'xroga-native-research' &&
            (!researchReviewOpen || !confirmation.researchReview?.length))
        ) {
          return;
        }

        setBusy(
          'confirm',
        );

        setFailed(
          false,
        );

        setNotice(
          null,
        );

        try {
          const result =
            await apiFetch<{
              ok: boolean;
              response:
                string;
              toolkit:
                string;
              confirmation:
                SafeConfirmation;
            }>(
              `/api/phase1/business-actions/confirmations/${encodeURIComponent(
                confirmationId,
              )}/confirm`,
              {
                method:
                  'POST',
              },
            );

          setConfirmation(
            result.confirmation,
          );

          setNotice(
            result.toolkit === 'xroga-native-research' ? null : readableActionResult(result.response),
          );
          if (result.toolkit !== 'xroga-native-research') setReadDetails(previewConnectedAppResult(result.response).details);
          if (result.ok && result.toolkit === 'xroga-native-research' &&
              result.confirmation.status === 'consumed' && result.confirmation.id === confirmationId) {
            window.dispatchEvent(new CustomEvent(RESEARCH_RECEIPT_AVAILABLE, { detail: confirmationId }));
          }
        } catch (
          error
        ) {
          const message =
            error instanceof
            ApiError
              ? error.message
              : error instanceof
                  Error
                ? error.message
                : 'Xroga could not confirm this action.';

          setFailed(
            true,
          );

          setNotice(
            message,
          );
        } finally {
          setBusy(
            null,
          );
        }
      },
      [
        busy,
        confirmation,
        confirmationId,
        researchReviewOpen,
      ],
    );

  const cancel =
    useCallback(
      async () => {
        if (
          busy ||
          confirmation
            ?.status !==
            'pending'
        ) {
          return;
        }

        setBusy(
          'cancel',
        );

        setFailed(
          false,
        );

        setNotice(
          null,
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
              },
            );

          setConfirmation(
            result.confirmation,
          );

          setNotice(
            result.confirmation
              .status ===
              'cancelled'
              ? 'Cancelled. Nothing was changed.'
              : `This action is already ${result.confirmation.status}.`,
          );
        } catch (
          error
        ) {
          setFailed(
            true,
          );

          setNotice(
            error instanceof
              Error
              ? error.message
              : 'Xroga could not cancel this action.',
          );
        } finally {
          setBusy(
            null,
          );
        }
      },
      [
        busy,
        confirmation
          ?.status,
        confirmationId,
      ],
    );

  const status =
    confirmation
      ?.status;
  const approval = confirmation?.approval;
  const savedSearch = confirmation?.toolkit === 'xroga-native-research';
  const privateRead = confirmation?.risk === 'read' || savedSearch;
  const maximumSpend = !savedSearch && approval && readableActionSpend(approval.spendMaximumMicroUsd, approval.currency);
  // What a confirmed read found, as plain rows; the app's raw data is never shown in the chat.
  const readRows = readDetails ? readableResultRows(readDetails) : null;
  const statusMessage = {
    executing: savedSearch ? 'Searching the web…' : 'Action in progress…',
    consumed: savedSearch ? 'Loading the saved research answer…' : 'Done.',
    cancelled: 'Cancelled.',
    failed: 'This did not work. Nothing else was changed.',
    expired: 'This request expired.',
  };

  return (
    <span aria-busy={Boolean(busy)} className="my-2 flex w-full max-w-xl flex-col gap-2 rounded-xl border border-[var(--card-border)]/70 bg-[var(--foreground)]/[0.025] p-3 align-top">
      <span className="flex min-w-0 flex-wrap items-start gap-2">
        {confirmation && !savedSearch ? (
          <PluginBrandLogo id={confirmation.toolkit} name={toolkitLabel(confirmation.toolkit)} toolkit={confirmation.toolkit} size="micro" />
        ) : null}
        <span className="min-w-0 flex-1 text-[13px] leading-relaxed text-[var(--foreground)]">
          {confirmation ? (savedSearch ? 'Share a web research request' : confirmation.summary) : !failed ? 'Loading action…' : null}
        </span>
        {status === 'pending' && confirmation && !confirmation.toolkit.startsWith('xroga-') ? (
          <PluginPermissionControl toolkit={confirmation.toolkit} pluginName={toolkitLabel(confirmation.toolkit)} buttonOnly compact />
        ) : null}
      </span>

      {status === 'pending' && savedSearch && confirmation?.researchReview?.length ? (
        <>
          <button type="button" aria-expanded={researchReviewOpen}
            className="self-start text-[12px] font-medium underline underline-offset-2"
            onClick={() => setResearchReviewOpen(open => !open)}>
            Review information to share
          </button>
          {researchReviewOpen && (
            <span role="region" aria-label="Information to send" className="flex min-w-0 flex-col gap-3">
              {confirmation.researchReview.map(({ label, value }, index) => (
                <span key={index} className="flex min-w-0 flex-col gap-1 text-[12px]">
                  <strong className="font-medium">{label}</strong>
                  <span className="whitespace-pre-wrap break-words">{value}</span>
                </span>
              ))}
              <button type="button" disabled={Boolean(busy)} onClick={confirm}
                className="self-start rounded-lg bg-[var(--accent)] px-3 py-1.5 text-[12px] font-semibold text-white disabled:opacity-50">
                {busy === 'confirm' ? 'Confirming…' : 'Approve information sharing'}
              </button>
            </span>
          )}
        </>
      ) : status === 'pending' && !savedSearch && approval ? (
        <span className="flex flex-col gap-1 text-[12px] text-[var(--foreground)]/70">
          <span className="flex flex-wrap items-center gap-2">
            {confirmation?.request ? (
              <button type="button" aria-expanded={requestOpen} onClick={() => setRequestOpen(open => !open)}
                className="font-medium underline underline-offset-2">
                {requestOpen ? 'Hide details' : 'Details'}
              </button>
            ) : null}
            {maximumSpend ? <span>Up to {maximumSpend}</span> : null}
          </span>
          {requestOpen && confirmation?.request ? (
            <span className="whitespace-pre-wrap break-words rounded-lg bg-[var(--foreground)]/[0.04] p-2">{confirmation.request}</span>
          ) : null}
        </span>
      ) : status === 'pending' ? (
        <span className="text-[12px] text-[var(--foreground)]/70">This older action needs to be prepared again.</span>
      ) : null}

      {status ===
      'pending' ? (
        <span className="flex flex-wrap items-center gap-2 pt-1">
          {!savedSearch && <button
            type="button"
            onClick={
              confirm
            }
            disabled={
              Boolean(busy) || !confirmation?.approval
            }
            className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-[12px] font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === 'confirm' ? (privateRead ? 'Reading…' : 'Working…') : privateRead ? 'Allow and read' : 'Allow'}
          </button>}

          <button
            type="button"
            onClick={
              cancel
            }
            disabled={
              Boolean(
                busy,
              )
            }
            className="rounded-lg border border-[var(--card-border)]/70 px-3 py-1.5 text-[12px] font-semibold text-[var(--foreground)]/75 transition-colors hover:bg-[var(--foreground)]/[0.04] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ===
            'cancel'
              ? 'Cancelling…'
              : 'Cancel'}
          </button>

        </span>
      ) : null}

      {status &&
      status !==
        'pending' &&
      !notice ? (
        <span role="status" className="text-[12px] font-medium text-[var(--foreground)]/70">
          {statusMessage[status]}
        </span>
      ) : null}

      {notice ? (
        <span role={failed ? 'alert' : 'status'} className={joinClasses('text-[12px] font-medium', failed ? 'text-red-500' : 'text-[var(--foreground)]/75')}>
          {notice}
        </span>
      ) : null}

      {readRows && !failed ? (
        <span role="list" aria-label="What Xroga found" className="flex max-h-80 flex-col gap-1 overflow-auto text-[12px] text-[var(--foreground)]/85">
          {readRows.rows.map((row, index) => (
            <span role="listitem" key={index} className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 rounded-lg bg-[var(--foreground)]/[0.035] px-2 py-1.5">
              <span className="min-w-0 break-words font-medium">{row.title}</span>
              {row.detail ? <span className="shrink-0 text-[11px] text-[var(--foreground)]/60">{row.detail}</span> : null}
            </span>
          ))}
          {readRows.total > readRows.rows.length ? <span className="text-[11px] text-[var(--foreground)]/60">and {readRows.total - readRows.rows.length} more</span> : null}
        </span>
      ) : null}
    </span>
  );
}


interface ToolUiConnectionCandidate {
  toolkit: string;
  name: string;
  description?: string;
  logo?: string;
  recommended: boolean;
}

type ToolUiDescriptor =
  | {
      version: 1;
      type:
        | 'connection_required'
        | 'provider_choice';
      mode:
        | 'read'
        | 'action';
      task: string;
      title: string;
      message: string;
      candidates:
        ToolUiConnectionCandidate[];
    }
  | {
      version: 1;
      type:
        'confirmation_required';
      task: string;
      title: string;
      message: string;
      confirmationId: string;
      summary: string;
      toolkit: string;
      risk: string;
      expiresAt: string;
    };

function decodeBase64UrlUtf8(
  value: string,
): string {
  const normalized =
    value
      .replace(/-/g, '+')
      .replace(/_/g, '/');

  const padded =
    normalized.padEnd(
      normalized.length +
        ((4 -
          (normalized.length % 4)) %
          4),
      '=',
    );

  const binary =
    window.atob(
      padded,
    );

  const bytes =
    Uint8Array.from(
      binary,
      (character) =>
        character.charCodeAt(
          0,
        ),
    );

  return new TextDecoder()
    .decode(
      bytes,
    );
}

function toolUiFromHref(
  href:
    string |
    undefined,
): ToolUiDescriptor | null {
  if (
    !href ||
    typeof window ===
      'undefined'
  ) {
    return null;
  }

  try {
    const parsed =
      new URL(
        href,
        window.location.origin,
      );

    if (parsed.origin !== window.location.origin || parsed.pathname !== '/xroga/tool-ui') {
      return null;
    }

    const encoded =
      parsed.searchParams.get(
        'payload',
      );

    if (
      !encoded ||
      encoded.length >
        32_000
    ) {
      return null;
    }

    const value =
      JSON.parse(
        decodeBase64UrlUtf8(
          encoded,
        ),
      ) as unknown;

    if (
      !value ||
      typeof value !==
        'object' ||
      Array.isArray(
        value,
      )
    ) {
      return null;
    }

    const descriptor =
      value as Partial<
        ToolUiDescriptor
      >;

    if (
      descriptor.version !==
      1 ||
      typeof descriptor.type !==
        'string'
    ) {
      return null;
    }

    if (
      descriptor.type ===
        'confirmation_required'
    ) {
      return typeof (
        descriptor as {
          confirmationId?:
            unknown;
        }
      ).confirmationId ===
        'string'
        ? descriptor as ToolUiDescriptor
        : null;
    }

    if (
      descriptor.type !==
        'connection_required' &&
      descriptor.type !==
        'provider_choice'
    ) {
      return null;
    }

    const candidates =
      (
        descriptor as {
          candidates?:
            unknown;
        }
      ).candidates;

    if (
      !Array.isArray(
        candidates,
      ) ||
      candidates.length <
        1 ||
      candidates.length >
        5
    ) {
      return null;
    }

    return descriptor as
      ToolUiDescriptor;
  } catch {
    return null;
  }
}

function toolUiFromMarkdownContent(
  content: string,
): {
  descriptor:
    ToolUiDescriptor;
  visibleText:
    string;
} | null {
  const match =
    content.match(
      /\[[^\]]*\]\((\/xroga\/tool-ui\?payload=[^)\s]+)\)/,
    );

  if (
    !match?.[1]
  ) {
    return null;
  }

  const descriptor =
    toolUiFromHref(
      match[1],
    );

  if (
    !descriptor
  ) {
    return null;
  }

  return {
    descriptor,
    visibleText:
      content
        .replace(
          match[0],
          '',
        )
        .trim(),
  };
}

function AppMark({
  candidate,
}: {
  candidate:
    ToolUiConnectionCandidate;
}) {
  const [
    imageFailed,
    setImageFailed,
  ] =
    useState(
      false,
    );

  const initials =
    candidate.name
      .split(/\s+/g)
      .filter(Boolean)
      .slice(0, 2)
      .map(
        (part) =>
          part[0]
            ?.toUpperCase() ??
          '',
      )
      .join('');

  if (
    candidate.logo &&
    !imageFailed
  ) {
    return (
      <img
        src={candidate.logo}
        alt=""
        className="h-10 w-10 rounded-xl border border-[var(--card-border)]/60 bg-white object-contain p-1.5"
        onError={() =>
          setImageFailed(
            true,
          )
        }
      />
    );
  }

  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--card-border)]/60 bg-[var(--accent)]/10 text-xs font-bold tracking-wide text-[var(--accent)]">
      {initials ||
        'APP'}
    </span>
  );
}

function XrogaConnectionCard({
  descriptor,
}: {
  descriptor: Extract<
    ToolUiDescriptor,
    {
      type:
        | 'connection_required'
        | 'provider_choice';
    }
  >;
}) {
  const [
    connectingToolkit,
    setConnectingToolkit,
  ] =
    useState<
      string |
      null
    >(
      null,
    );

  const [
    connectedToolkit,
    setConnectedToolkit,
  ] =
    useState<
      string |
      null
    >(
      null,
    );

  const [
    continuing,
    setContinuing,
  ] =
    useState(
      false,
    );

  const [
    continuation,
    setContinuation,
  ] =
    useState<
      string |
      null
    >(
      null,
    );

  const [
    notice,
    setNotice,
  ] =
    useState<
      string |
      null
    >(
      null,
    );

  const [showAllCandidates, setShowAllCandidates] = useState(false);
  const [pluginSearch, setPluginSearch] = useState('');
  const [pluginMatches, setPluginMatches] = useState<Array<{ slug: string; name: string }>>([]);
  const [pluginSearchBusy, setPluginSearchBusy] = useState(false);
  const [pluginSearchError, setPluginSearchError] = useState(false);

  useEffect(() => {
    const query = pluginSearch.trim();
    if (query.length < 2) {
      setPluginMatches([]);
      setPluginSearchBusy(false);
      setPluginSearchError(false);
      return;
    }

    let cancelled = false;
    setPluginSearchBusy(true);
    setPluginSearchError(false);
    const timer = window.setTimeout(() => {
      void xrogaConnect.catalog({ search: query, limit: 6 })
        .then((page) => {
          if (!cancelled) {
            setPluginMatches(page.items.map((item) => ({
              slug: item.slug,
              name: item.name || item.slug,
            })));
          }
        })
        .catch(() => {
          if (!cancelled) {
            setPluginMatches([]);
            setPluginSearchError(true);
          }
        })
        .finally(() => {
          if (!cancelled) setPluginSearchBusy(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pluginSearch]);

  const orderedCandidates = [...descriptor.candidates].sort(
    (left, right) => Number(right.recommended) - Number(left.recommended),
  );

  const selectedCandidate =
    descriptor.candidates.find(
      (candidate) =>
        candidate.toolkit ===
        connectingToolkit,
    ) ??
    descriptor.candidates.find(
      (candidate) =>
        candidate.toolkit ===
        connectedToolkit,
    );

  const continueOriginalTask =
    useCallback(
      async (
        candidate:
          ToolUiConnectionCandidate,
      ) => {
        setContinuing(
          true,
        );

        setNotice(
          null,
        );

        try {
          const providerBoundTask =
            `${descriptor.task}\n\nUse ${candidate.name} for this request.`;

          // The files that came with the request go on with it.
          const files =
            filesFor(
              descriptor.task,
            );

          const plan =
            await api.phase1.plan(
              providerBoundTask,
              undefined,
              files,
            );

          if (
            plan.directResponse
          ) {
            setContinuation(
              plan.directResponse,
            );
            return;
          }

          if (
            plan.dispatch ===
            'blocked'
          ) {
            setContinuation(
              plan.blockers.length
                ? `Xroga still needs attention before continuing: ${plan.blockers.join(' · ')}`
                : 'Xroga could not continue this request after connection.',
            );
            return;
          }

          if (
            plan.dispatch !==
            'chat'
          ) {
            setContinuation(
              'Connected successfully. Continue this request from the workspace composer.',
            );
            return;
          }

          const result =
            await api.phase1.chat(
              providerBoundTask,
              undefined,
              files,
              plan.goalContract,
            );

          setContinuation(
            result.response,
          );
        } catch (
          error
        ) {
          setNotice(
            error instanceof
              Error
              ? error.message
              : 'Connected, but Xroga could not continue the task automatically.',
          );
        } finally {
          setContinuing(
            false,
          );
        }
      },
      [
        descriptor.task,
      ],
    );

  useEffect(
    () =>
      subscribeOAuthResults(
        (payload) => {
          if (
            payload.type ===
              'xroga-composio-connected' &&
            connectingToolkit &&
            selectedCandidate
          ) {
            setConnectedToolkit(
              connectingToolkit,
            );

            setConnectingToolkit(
              null,
            );

            setNotice(
              `${selectedCandidate.name} connected. Continuing your request…`,
            );

            void continueOriginalTask(
              selectedCandidate,
            );
          }

          if (
            payload.type ===
              'xroga-composio-error' &&
            connectingToolkit
          ) {
            setConnectingToolkit(
              null,
            );

            setNotice(
              payload.message ||
                'The app connection could not be completed.',
            );
          }
        },
      ),
    [
      connectingToolkit,
      continueOriginalTask,
      selectedCandidate,
    ],
  );

  const connect =
    useCallback(
      async (
        candidate:
          ToolUiConnectionCandidate,
      ) => {
        if (
          connectingToolkit ||
          continuing
        ) {
          return;
        }

        clearOAuthResult();

        const popup =
          window.open(
            '',
            'xroga-connect-oauth',
            'width=600,height=760,resizable=yes,scrollbars=yes',
          );

        if (
          !popup
        ) {
          setNotice(
            'Allow pop-ups for Xroga so the secure authorization window can open.',
          );
          return;
        }

        setConnectingToolkit(
          candidate.toolkit,
        );

        setNotice(
          null,
        );

        try {
          const link =
            await apiFetch<{
              ok: boolean;
              toolkit: string;
              redirectUrl: string;
            }>(
              `/api/phase1/business-apps/${encodeURIComponent(
                candidate.toolkit,
              )}/connect-link`,
              {
                method:
                  'POST',

                body:
                  JSON.stringify(
                    {
                      mode:
                        descriptor.mode,
                    },
                  ),
              },
            );

          popup.location.href =
            link.redirectUrl;

          popup.focus();
        } catch (
          error
        ) {
          try {
            popup.close();
          } catch {
            // Ignore.
          }

          setConnectingToolkit(
            null,
          );

          setNotice(
            error instanceof
              Error
              ? error.message
              : 'Xroga could not start authorization for this app.',
          );
        }
      },
      [
        connectingToolkit,
        continuing,
        descriptor.mode,
      ],
    );

  const continuationUi =
    continuation
      ? toolUiFromMarkdownContent(
          continuation,
        )
      : null;

  return (
    <span className="my-2 flex w-full max-w-xl flex-col gap-3 rounded-2xl border border-[var(--card-border)]/70 bg-[var(--foreground)]/[0.025] p-3.5 align-top shadow-sm">
      <span className="flex items-start justify-between gap-3">
        <span>
          <span className="block text-[13px] font-semibold text-[var(--foreground)]">
            {descriptor.title}
          </span>

          <span className="mt-0.5 block text-[12px] leading-relaxed text-[var(--foreground)]/65">
            {descriptor.message}
          </span>
        </span>

        <span className="shrink-0 rounded-full border border-[var(--card-border)]/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--foreground)]/50">
          Xroga Connect
        </span>
      </span>

      <span className="flex flex-col gap-2">
        {orderedCandidates.slice(0, showAllCandidates ? undefined : 4).map(
          (candidate) => {
            const connecting =
              connectingToolkit ===
              candidate.toolkit;

            const connected =
              connectedToolkit ===
              candidate.toolkit;

            return (
              <span
                key={candidate.toolkit}
                className="flex items-center gap-3 rounded-xl border border-[var(--card-border)]/55 bg-[var(--foreground)]/[0.02] p-2.5"
              >
                <AppMark
                  candidate={
                    candidate
                  }
                />

                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[13px] font-semibold text-[var(--foreground)]">
                      {candidate.name}
                    </span>

                    {candidate.recommended &&
                    descriptor.candidates.length >
                      1 ? (
                      <span className="rounded-full bg-[var(--accent)]/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[var(--accent)]">
                        Recommended
                      </span>
                    ) : null}
                  </span>

                  <span className="mt-0.5 line-clamp-2 block text-[11px] leading-relaxed text-[var(--foreground)]/55">
                    {candidate.description ||
                      (
                        descriptor.mode ===
                        'read'
                          ? 'Connect this app so Xroga can read the information needed for your request.'
                          : 'Connect this app so Xroga can perform the exact action you requested.'
                      )}
                  </span>
                </span>

                <button
                  type="button"
                  onClick={() =>
                    connect(
                      candidate,
                    )
                  }
                  disabled={
                    Boolean(
                      connectingToolkit,
                    ) ||
                    continuing ||
                    connected
                  }
                  className="shrink-0 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-[11px] font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {connected
                    ? 'Connected'
                    : connecting
                      ? 'Connecting…'
                      : 'Connect'}
                </button>
              </span>
            );
          },
        )}
        {descriptor.candidates.length > 4 ? (
          <button
            type="button"
            onClick={() => setShowAllCandidates((value) => !value)}
            aria-expanded={showAllCandidates}
            className="self-start text-[11px] font-medium text-[var(--accent)] hover:underline"
          >
            {showAllCandidates ? 'Show fewer apps' : `Show ${descriptor.candidates.length - 4} more app${descriptor.candidates.length - 4 === 1 ? '' : 's'}`}
          </button>
        ) : null}
      </span>

      <span className="flex flex-col gap-1.5 border-t border-[var(--card-border)]/50 pt-2.5">
        <label className="flex items-center gap-2 rounded-lg border border-[var(--card-border)]/60 px-2.5 py-1.5">
          <Search size={13} aria-hidden="true" className="text-[var(--foreground)]/45" />
          <span className="sr-only">Search supported plugins</span>
          <input
            type="search"
            value={pluginSearch}
            onChange={(event) => setPluginSearch(event.target.value)}
            placeholder="Search more plugins"
            className="min-w-0 flex-1 bg-transparent text-[11px] text-[var(--foreground)] outline-none placeholder:text-[var(--foreground)]/40"
          />
        </label>
        {pluginSearchBusy ? <span className="text-[10px] text-[var(--foreground)]/50">Searching…</span> : null}
        {pluginSearchError ? <span className="text-[10px] text-[var(--foreground)]/50">Search isn’t working right now. Try again.</span> : null}
        {pluginSearch.trim().length >= 2 && !pluginSearchBusy && !pluginSearchError && pluginMatches.length === 0 ? (
          <span className="text-[10px] text-[var(--foreground)]/50">No app found with that name.</span>
        ) : null}
        {pluginMatches.map((item) => (
          <button
            key={item.slug}
            type="button"
            disabled={Boolean(connectingToolkit) || continuing}
            onClick={() => void connect({ toolkit: item.slug, name: item.name, recommended: false })}
            className="rounded-md px-2 py-1 text-left text-[11px] text-[var(--foreground)]/75 hover:bg-[var(--foreground)]/[0.05] disabled:opacity-50"
          >
            {connectingToolkit === item.slug ? `Connecting ${item.name}…` : `Connect ${item.name}`}
          </button>
        ))}
      </span>

      <span className="rounded-lg bg-[var(--foreground)]/[0.025] px-2.5 py-2 text-[10px] leading-relaxed text-[var(--foreground)]/50">
        {descriptor.mode ===
        'read'
          ? 'Xroga only reads what this request needs.'
          : 'Xroga does only what you asked. Deleting, paying, sending to others and sharing still ask you first.'}
      </span>

      {notice ? (
        <span className="text-[11px] font-medium text-[var(--foreground)]/65">
          {notice}
        </span>
      ) : null}

      {continuing ? (
        <span className="text-[11px] font-medium text-[var(--accent)]">
          Continuing your original request…
        </span>
      ) : null}

      {continuation ? (
        <span className="flex flex-col gap-2 rounded-xl border border-[var(--card-border)]/50 bg-[var(--foreground)]/[0.02] p-3">
          {(
            continuationUi
              ?.visibleText ||
            continuation
          ) ? (
            <span className="whitespace-pre-wrap text-[12px] leading-relaxed text-[var(--foreground)]/80">
              {continuationUi
                ?.visibleText ||
                continuation}
            </span>
          ) : null}

          {continuationUi
            ?.descriptor
            .type ===
          'confirmation_required' ? (
            <BusinessActionConfirmationInline
              confirmationId={
                continuationUi
                  .descriptor
                  .confirmationId
              }
            />
          ) : null}
        </span>
      ) : null}
    </span>
  );
}

/** Written badge marks become badges wherever they stand in the words. */
function withBadges(children: React.ReactNode): React.ReactNode {
  if (typeof children === 'string') {
    if (!children.includes('{=')) return children;
    return splitBadges(children).map((part, at) => typeof part === 'string' ? part : <span key={at} className="xv-badge" data-tone={part.tone}>{part.badge}</span>);
  }
  return Array.isArray(children) ? children.map((child, at) => <React.Fragment key={at}>{withBadges(child)}</React.Fragment>) : children;
}

/** A heading may open with its icon mark; the icon replaces the mark. */
function headingContent(written: React.ReactNode): React.ReactNode {
  return withBadges(markedContent(written));
}

function markedContent(children: React.ReactNode): React.ReactNode {
  const parts = Array.isArray(children) ? children : [children];
  if (typeof parts[0] !== 'string') return children;
  const early = takeAccent(parts[0]);
  if (early.accent) return [early.text, ...parts.slice(1)];
  const { text, icon, tone } = takeMark(parts[0] + (parts.length > 1 ? '\u2060' : ''));
  if (hasIcon(icon)) return <><AnswerIcon icon={icon} tone={tone} />{text.replace('\u2060', '')}{parts.slice(1)}</>;
  return icon && (tone || String(icon).includes('-')) ? [text.replace('\u2060', ''), ...parts.slice(1)] : children;
}

const components:
  Components = {
    h1: ({
      children,
    }) => (
      <h2 className="xv-answer-title text-[var(--foreground)]">
        {headingContent(children)}
      </h2>
    ),

    h2: ({
      children,
    }) => (
      <h3 className="xv-answer-section text-[var(--foreground)]">
        {headingContent(children)}
      </h3>
    ),

    h3: ({
      children,
    }) => (
      <h4 className="xv-answer-subsection text-[var(--foreground)]">
        {headingContent(children)}
      </h4>
    ),

    h4: ({
      children,
    }) => (
      <h5 className="xv-answer-subsection text-[var(--foreground)]">
        {children}
      </h5>
    ),

    p: ({
      node,
      children,
    }) => (
      <p data-callout={calloutTone(nodeText(node).trim())} className={`xv-answer-paragraph text-[var(--foreground)]/90${(node?.children?.length ?? 0) > 1 && (node!.children[0] as { tagName?: string }).tagName === 'strong' ? ' xv-lead' : ''}`}>
        {headingContent(children)}
      </p>
    ),

    strong: ({
      children,
    }) => {
      const parts = Array.isArray(children) ? children : [children];
      const bold = typeof parts[0] === 'string' ? takeAccent(parts[0]) : { text: '', accent: undefined };
      const words = !bold.accent ? children : parts.length > 1 ? [bold.text, ...parts.slice(1)] : bold.text;
      return (
        <strong data-accent={bold.accent} className="font-semibold text-[var(--foreground)]">
          {typeof words === 'string' ? withBrandMarks(words) ?? headingContent(words) : headingContent(words)}
        </strong>
      );
    },

    em: ({
      children,
    }) => (
      <em className="italic text-[var(--foreground)]/90">
        {children}
      </em>
    ),

    a: ({
      href,
      children,
    }) => {
      const toolUi =
        toolUiFromHref(
          href,
        );

      if (
        toolUi?.type ===
          'connection_required' ||
        toolUi?.type ===
          'provider_choice'
      ) {
        return (
          <XrogaConnectionCard
            descriptor={
              toolUi
            }
          />
        );
      }

      if (
        toolUi?.type ===
        'confirmation_required'
      ) {
        return (
          <BusinessActionConfirmationInline
            confirmationId={
              toolUi.confirmationId
            }
          />
        );
      }

      const confirmationId =
        workspaceReviewId(
          href,
        );

      if (
        confirmationId
      ) {
        return (
          <BusinessActionConfirmationInline
            confirmationId={
              confirmationId
            }
          />
        );
      }

      return (
        <a
          href={
            href
          }
          target={
            href?.startsWith(
              'http',
            )
              ? '_blank'
              : undefined
          }
          rel={
            href?.startsWith(
              'http',
            )
              ? 'noreferrer noopener'
              : undefined
          }
          className="font-medium text-[var(--accent)] underline decoration-[var(--accent)]/35 underline-offset-2 hover:decoration-[var(--accent)]"
        >
          {children}
        </a>
      );
    },

    ul: ({
      children,
    }) => (
      <ul className="xv-answer-list list-disc pl-5">
        {children}
      </ul>
    ),

    ol: ({
      children,
    }) => (
      <ol className="xv-answer-list list-decimal pl-5">
        {children}
      </ol>
    ),

    li: ({
      children,
    }) => (
      <li className="pl-0.5 text-[var(--foreground)]/90">
        {headingContent(children)}
      </li>
    ),

    blockquote: ({
      node,
      children,
    }) => (
      <blockquote data-callout={calloutTone(nodeText(node).trim())} className="xv-answer-quote px-4 py-2 text-[var(--foreground)]/85">
        {children}
      </blockquote>
    ),

    hr: () => (
      <hr className="xv-answer-divider" />
    ),

    code: ({
      className,
      children,
    }) => {
      const fenced =
        Boolean(
          className?.startsWith(
            'language-',
          ),
        ) ||
        String(
          children,
        ).includes(
          '\n',
        );

      return fenced ? (
        <code
          className={joinClasses(
            'block overflow-x-auto whitespace-pre p-3 font-mono text-[12px] leading-relaxed text-[var(--foreground)]',
            className,
          )}
        >
          {children}
        </code>
      ) : (
        <code className="rounded bg-[var(--muted)]/15 px-1 py-0.5 font-mono text-[11px] text-[var(--accent)]">
          {children}
        </code>
      );
    },

    pre: ({ node, children }) => {
      const code = node?.children.length === 1 ? node.children[0] : undefined;
      if (code?.type === 'element' && code.tagName === 'code' && code.children.length === 1 && code.children[0].type === 'text') {
        const classes = code.properties.className;
        const language = Array.isArray(classes) ? classes.find(value => typeof value === 'string' && value.startsWith('language-')) : undefined;
        return <CodePanel code={code.children[0].value.replace(/\n$/, '')} language={typeof language === 'string' ? language.slice(9) : undefined} />;
      }
      return <pre tabIndex={0} role="group" aria-label="Code block" className="overflow-x-auto rounded-xl border border-[var(--card-border)]/60 bg-[var(--foreground)]/[0.035] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]">{children}</pre>;
    },

    table: ({
      children,
    }) => (
      <div
        tabIndex={0}
        role="group"
        aria-label="Answer table"
        className="overflow-x-auto rounded-xl border border-[var(--card-border)]/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
      >
        <SortableAnswerTable header={headingContent}>{children}</SortableAnswerTable>
      </div>
    ),

    thead: ({
      children,
    }) => (
      <thead className="border-b border-[var(--card-border)]/50 bg-[var(--accent)]/5">
        {children}
      </thead>
    ),

    th: ({
      children, style,
    }) => (
      <th style={style} className={(style?.textAlign === 'right' ? 'text-right ' : 'text-left ') + 'px-3 py-2 font-semibold text-[var(--foreground)]'}>
        {headingContent(children)}
      </th>
    ),

    td: ({
      children, style,
    }) => (
      <td style={style} className="border-t border-[var(--card-border)]/30 px-3 py-2 text-[var(--foreground)]/90">
        {typeof children === 'string' ? withBrandMarks(children) ?? headingContent(children) : headingContent(children)}
      </td>
    ),
  };

export function FormattedAiMarkdown(props: Parameters<typeof PlainAiMarkdown>[0]) {
  if (!props.streaming && !props.afterIntro && usesWorkspaceMarks(props.content)) {
    const text = props.sources?.length ? props.content : withoutOrphanCitations(props.content);
    // Numbered source marks become the same source chips the live answer drew.
    const evidence = new Map((props.sources ?? []).map((source, index) => ['source-' + (index + 1), { ...source, id: 'source-' + (index + 1) }]));
    return <section className={'xroga-native-openui' + (props.className ? ' ' + props.className : '')} dir="auto"><div className="iui-markdown"><MarkdownBlocks text={text} renderCitation={(number, href, cluster) => evidenceCitation(evidence, number, href, cluster)} /></div></section>;
  }
  return <PlainAiMarkdown {...props} />;
}

function PlainAiMarkdown({
  content,
  className,
  sources,
  streaming,
  afterIntro,
}: {
  content:
    string;
  streaming?:
    boolean;
  className?:
    string;
  sources?: CitationSource[];
  afterIntro?: React.ReactNode;
}) {
  const prepared = asReadingLines(repairAnswerMarkup(keepTitleLines(content.replace(/\r\n/g, '\n'))));
  // Preserve the model's paragraph boundaries, including a requested single
  // paragraph. Only split blocks when placing an existing action after the intro.
  const normalized = streaming ? prepared : compactConnectedAppConfirmationMarkdown(prepared);
  const introParts = afterIntro && !streaming ? normalized.split(/\n\s*\n/) : [];
  const introCount = introParts.length > 1 && /^#{1,2}\s/.test(introParts[0]) && !/^(?:[#>*`\-|\d+\.]|!\[)/.test(introParts[1]) ? 2 : introParts.length > 1 && !/^(?:[#>*`\-|\d+\.]|!\[)/.test(introParts[0]) ? 1 : 0;
  const introMarkdown = introCount ? introParts.slice(0, introCount).join('\n\n') : null;
  const remaining = introMarkdown ? introParts.slice(introCount).join('\n\n') : normalized;
  const availableSources = sources ?? [];
  const sourceComponents: Components = {
    ...components,
    a: ({ href, children, ...props }) => {
      const label = Array.isArray(children) ? children.join('') : children;
      const citation = typeof label === 'string' && href ? numberedCitation(label, href, availableSources) : undefined;
      if (citation) return <SourceCitation number={citation.number} source={citation.source} referral />;
      const number = typeof label === 'string' && availableSources.length ? citationLabelNumber(label) : undefined;
      if (number !== undefined) return <>[{number}]</>;
      const external = href ? safeSourceUrl(href) : null;
      if (external) {
        const knownIndex = availableSources.findIndex((item) => safeSourceUrl(item.url) === external);
        const title = typeof label === 'string' && label.trim() ? label.trim() : new URL(external).hostname;
        return <SourceCitation referral evidence={knownIndex >= 0} number={knownIndex >= 0 ? knownIndex + 1 : undefined} source={knownIndex >= 0 ? availableSources[knownIndex] : { title, url: external, snippet: '' }} label={children} />;
      }
      return React.createElement(components.a as React.ElementType, { href, ...props }, children);
    },
  };
  return (
    <div
      className={joinClasses(
        'xv-formatted-response [&>*:first-child]:mt-0 [&>*:last-child]:mb-0',
        className,
      )}
    >
      {introMarkdown ? <ReactMarkdown remarkPlugins={[remarkGfm, ...(sources?.length ? [remarkSourceCitations(sources)] : [])]} skipHtml urlTransform={safeMarkdownUrl} components={sourceComponents}>{introMarkdown}</ReactMarkdown> : null}
      {afterIntro ? <div className="xv-answer-intro-card">{afterIntro}</div> : null}
      <ReactMarkdown
        remarkPlugins={[
          remarkGfm,
          ...(sources?.length ? [remarkSourceCitations(sources)] : []),
        ]}
        skipHtml
        urlTransform={
          safeMarkdownUrl
        }
        components={
          sourceComponents
        }
      >
        {remaining}
      </ReactMarkdown>
    </div>
  );
}
