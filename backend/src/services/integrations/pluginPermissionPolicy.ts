import {
  loadProviderToken,
  StoredPolicyRejected,
  storeProviderToken,
} from './oauthPkceStore.js';
import { requireTenantContext, type TenantContext } from '../../security/tenantContext.js';

export type PluginPermissionMode =
  | 'always_ask'
  | 'read_only'
  | 'low_risk'
  | 'full_access'
  /** The reader chose "Full access" in the chat bar: only payments still ask (see standingConsent). Never a default. */
  | 'no_ask';

const PROVIDER = 'xroga_plugin_permission_policy';
// Owner decision 2026-12-07: connected apps start with full access; risky actions still ask (see standingConsent).
const DEFAULT_MODE: PluginPermissionMode = 'full_access';

function isPluginPermissionMode(
  value: unknown,
): value is PluginPermissionMode {
  return (
    value === 'always_ask' ||
    value === 'read_only' ||
    value === 'low_risk' ||
    value === 'full_access' ||
    value === 'no_ask'
  );
}

function cleanToolkitPermissionKey(
  toolkit?: string,
): string | null {
  const clean = toolkit
    ?.trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 90);

  return clean || null;
}

function providerForToolkit(
  toolkit?: string,
): string {
  const clean = cleanToolkitPermissionKey(toolkit);
  return clean ? `${PROVIDER}__${clean}` : PROVIDER;
}

/**
 * The last choice this server read or wrote for a person. A database that does not answer for a moment (common in a long or busy run)
 * must not turn "Full access" into "ask for everything" in the middle of a task: the read is tried again, and if it still fails the
 * last authoritative answer stands. With no earlier answer the policy stays closed (ask).
 */
const lastKnown = new Map<string, PluginPermissionMode>();
const sleep = (ms: number) => new Promise<void>(done => setTimeout(done, ms));

async function loadMode(
  userId: string,
  provider: string,
  /** For showing the choice: without an answer it is unknown. Only a decision whether to act treats that as "ask". */
  toShow = false,
): Promise<PluginPermissionMode | null> {
  const key = `${userId}|${provider}`;
  try {
    let stored: Awaited<ReturnType<typeof loadProviderToken>> | undefined;
    let failure: unknown;
    for (const wait of [0, 150, 500]) {
      if (wait) await sleep(wait);
      try { stored = await loadProviderToken(userId, provider, { authoritativeOnly: true }); failure = undefined; break; }
      catch (error) { failure = error; if (error instanceof StoredPolicyRejected) break; }
    }
    if (failure) throw failure;

    const metadataMode =
      stored?.metadata?.mode;

    if (
      isPluginPermissionMode(
        metadataMode,
      )
    ) {
      lastKnown.set(key, metadataMode);
      return metadataMode;
    }

    if (
      isPluginPermissionMode(
        stored?.access_token,
      )
    ) {
      lastKnown.set(key, stored.access_token);
      return stored.access_token;
    }
    if (stored) { lastKnown.delete(key); return 'always_ask'; }
  } catch (error) {
    if (error instanceof StoredPolicyRejected) { lastKnown.delete(key); return 'always_ask'; }
    const remembered = lastKnown.get(key);
    console.warn('[pluginPermissionPolicy] authoritative policy unavailable', remembered ? 'using the last answer' : 'closed');
    if (!remembered && toShow) throw new PolicyUnknown();
    return remembered ?? 'always_ask';
  }

  return null;
}

/** The database did not answer and nothing was read before. */
export class PolicyUnknown extends Error { constructor() { super('Your permission setting could not be read just now.'); } }

/**
 * The person's own choice, to show it. On 2026-12-24 a first read that failed was shown as "Ask for approval": the page took it for
 * the choice and put a computer with full access back into asking, so tasks stood waiting for clicks nobody expected.
 */
export async function chosenPluginPermissionMode(userId: string, toolkit?: string): Promise<PluginPermissionMode> {
  if (cleanToolkitPermissionKey(toolkit)) return getUserPluginPermissionMode(userId, toolkit);
  return (await loadMode(userId, PROVIDER, true)) ?? DEFAULT_MODE;
}

/**
 * A toolkit-specific preference overrides the user's global Plugin default.
 * When there is no override, the existing global setting remains authoritative.
 */
export async function getUserPluginPermissionMode(
  userId: string,
  toolkit?: string,
): Promise<PluginPermissionMode> {
  const cleanToolkit = cleanToolkitPermissionKey(toolkit);

  // Full access chosen for the whole account covers every app, so an unattended run is not stopped by a card for each one. Sending,
  // publishing, deleting and payments keep their card in every mode (autoApprovesCall).
  if (cleanToolkit) {
    const accountWide = await loadMode(userId, PROVIDER);
    if (accountWide === 'full_access') return accountWide;
  }

  if (cleanToolkit) {
    const specific = await loadMode(
      userId,
      providerForToolkit(cleanToolkit),
    );

    if (specific) return specific;
  }

  return (
    (await loadMode(
      userId,
      PROVIDER,
    )) ?? DEFAULT_MODE
  );
}

export async function setUserPluginPermissionMode(
  context: TenantContext,
  mode: PluginPermissionMode,
  toolkit?: string,
): Promise<PluginPermissionMode> {
  const { userId } = requireTenantContext(context);
  if (!isPluginPermissionMode(mode)) throw new Error('Unsupported plugin permission mode.');
  const cleanToolkit = cleanToolkitPermissionKey(toolkit);
  const provider = providerForToolkit(cleanToolkit ?? undefined);

  await storeProviderToken(
    userId,
    provider,
    {
      /*
       * This row stores a preference, not a credential. oauthPkceStore is reused
       * because it provides user-scoped persistence. Policy reads require DB authority.
       */
      access_token: mode,
      metadata: {
        type: 'plugin_permission_policy',
        mode,
        scope: cleanToolkit ? 'toolkit' : 'global',
        ...(cleanToolkit
          ? {
              toolkit: cleanToolkit,
            }
          : {}),
        updated_at: new Date().toISOString(),
      },
    },
  );

  lastKnown.set(`${userId}|${provider}`, mode);
  return mode;
}
