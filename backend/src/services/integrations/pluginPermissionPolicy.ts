import {
  loadProviderToken,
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

async function loadMode(
  userId: string,
  provider: string,
): Promise<PluginPermissionMode | null> {
  try {
    const stored = await loadProviderToken(
      userId,
      provider,
      { authoritativeOnly: true },
    );

    const metadataMode =
      stored?.metadata?.mode;

    if (
      isPluginPermissionMode(
        metadataMode,
      )
    ) {
      return metadataMode;
    }

    if (
      isPluginPermissionMode(
        stored?.access_token,
      )
    ) {
      return stored.access_token;
    }
    if (stored) return 'always_ask';
  } catch {
    console.warn('[pluginPermissionPolicy] authoritative policy unavailable');
    return 'always_ask';
  }

  return null;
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

  return mode;
}
