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
  options: { skipInherited?: boolean } = {},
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

    // An app record written only to hold tool settings follows the account's setting.
    if (options.skipInherited && stored?.metadata?.inherits_mode === true) return null;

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
      false, { skipInherited: true },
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

/**
 * One tool's own setting inside one app, chosen by the person on the app's Permissions tab:
 * - allow: runs without asking, as if the person chose "Never ask" for this tool alone. Payments still ask (standingConsent).
 * - ask: always asks first, even when the app's setting would let it run.
 * - block: never runs.
 * A tool with no setting follows the app's setting.
 */
export type ToolPermission = 'allow' | 'ask' | 'block';
const TOOL_SLUG = /^[A-Za-z0-9][A-Za-z0-9_.-]{1,159}$/;
const MAX_TOOL_SETTINGS = 1000;

function cleanToolSlug(slug: string): string | null {
  const clean = slug.trim().toUpperCase();
  return TOOL_SLUG.test(clean) ? clean : null;
}

function cleanToolSettings(value: unknown): Record<string, ToolPermission> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const settings: Record<string, ToolPermission> = {};
  for (const [slug, permission] of Object.entries(value).slice(0, MAX_TOOL_SETTINGS)) {
    const clean = cleanToolSlug(slug);
    if (clean && (permission === 'allow' || permission === 'ask' || permission === 'block')) settings[clean] = permission;
  }
  return settings;
}

/** Read from the server's own record only; if it cannot be read, every tool asks (the safe answer). */
async function loadToolSettings(userId: string, toolkit: string): Promise<Record<string, ToolPermission> | 'unavailable'> {
  try {
    const stored = await loadProviderToken(userId, providerForToolkit(toolkit), { authoritativeOnly: true });
    return cleanToolSettings(stored?.metadata?.tools);
  } catch {
    console.warn('[pluginPermissionPolicy] tool settings unavailable');
    return 'unavailable';
  }
}

export async function getUserToolPermissions(userId: string, toolkit: string): Promise<Record<string, ToolPermission>> {
  const cleanToolkit = cleanToolkitPermissionKey(toolkit);
  if (!cleanToolkit) return {};
  const settings = await loadToolSettings(userId, cleanToolkit);
  return settings === 'unavailable' ? {} : settings;
}

/** The setting for one tool. When the record cannot be read the answer is "ask", never "allow". */
export async function getUserToolPermission(userId: string, toolkit: string, toolSlug: string): Promise<ToolPermission | undefined> {
  const cleanToolkit = cleanToolkitPermissionKey(toolkit);
  const slug = cleanToolSlug(toolSlug);
  if (!cleanToolkit || !slug) return undefined;
  const settings = await loadToolSettings(userId, cleanToolkit);
  if (settings === 'unavailable') return 'ask';
  return settings[slug];
}

/** Sets (or clears, with null) the setting of one or more tools in one save. The app's own setting is kept as it is. */
export async function setUserToolPermission(
  context: TenantContext,
  toolkit: string,
  toolSlugs: readonly string[],
  permission: ToolPermission | null,
): Promise<Record<string, ToolPermission>> {
  const { userId } = requireTenantContext(context);
  const cleanToolkit = cleanToolkitPermissionKey(toolkit);
  const slugs = toolSlugs.map(cleanToolSlug);
  if (!cleanToolkit || !slugs.length || slugs.some(slug => !slug)) throw new Error('Unsupported tool.');
  if (permission !== null && permission !== 'allow' && permission !== 'ask' && permission !== 'block') throw new Error('Unsupported tool permission.');
  const provider = providerForToolkit(cleanToolkit);
  const settings = await loadToolSettings(userId, cleanToolkit);
  if (settings === 'unavailable') throw new Error('Tool permissions are unavailable. Retry shortly.');
  const next = { ...settings };
  for (const slug of slugs as string[]) {
    if (permission === null) delete next[slug];
    else next[slug] = permission;
  }
  if (Object.keys(next).length > MAX_TOOL_SETTINGS) throw new Error('Too many tool settings for this app.');
  // The app keeps the setting it has now. With no app setting of its own, the record is marked as following the account's setting,
  // so adding a tool setting never changes what the app's other tools do, now or after the account's setting changes.
  const own = await loadMode(userId, provider, false, { skipInherited: true });
  const mode = own ?? (await loadMode(userId, PROVIDER)) ?? DEFAULT_MODE;
  await writePolicy(userId, provider, mode, cleanToolkit, next, own === null);
  return next;
}

async function writePolicy(
  userId: string,
  provider: string,
  mode: PluginPermissionMode,
  cleanToolkit: string | null,
  tools: Record<string, ToolPermission>,
  inheritsMode = false,
): Promise<void> {
  await storeProviderToken(userId, provider, {
    // A preference, not a credential (see setUserPluginPermissionMode).
    access_token: mode,
    metadata: {
      type: 'plugin_permission_policy',
      mode,
      scope: cleanToolkit ? 'toolkit' : 'global',
      ...(cleanToolkit ? { toolkit: cleanToolkit } : {}),
      ...(cleanToolkit && Object.keys(tools).length ? { tools } : {}),
      ...(cleanToolkit && inheritsMode ? { inherits_mode: true } : {}),
      updated_at: new Date().toISOString(),
    },
  });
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

  // Changing the app's setting keeps the person's own tool settings.
  if (cleanToolkit) {
    const tools = await loadToolSettings(userId, cleanToolkit);
    if (tools === 'unavailable') throw new Error('Tool permissions are unavailable. Retry shortly.');
    if (Object.keys(tools).length) {
      await writePolicy(userId, provider, mode, cleanToolkit, tools);
      return mode;
    }
  }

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
