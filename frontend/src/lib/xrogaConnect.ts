export interface XrogaConnectPending {needsConfirmation:true;reviewUrl:string;message:string}
export function connectReviewUrl(value:XrogaConnectPending):string{if(!/^\/dashboard\/actions\/confirm\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.reviewUrl))throw new Error('Invalid connection review link.');return value.reviewUrl;}
import { apiFetch } from '@/lib/api';

export interface XrogaConnectTool {
  slug: string;
  toolkit: string;
  name?: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  scopes?: string[];
  tags?: string[];
  version?: string;
  deprecated?: boolean;
  important?: boolean;
  risk?: 'read' | 'write' | 'destructive' | 'unknown';
  requiresConfirmation?: boolean;
}

export interface XrogaConnectToolDetails extends XrogaConnectTool {
  humanDescription?: string;
  outputSchema?: Record<string, unknown>;
  scopeRequirements?: unknown;
  noAuth: boolean;
  deprecated: boolean;
  scopes: string[];
  tags: string[];
}

export interface XrogaConnectToolkit {
  toolkit: string;
  name?: string;
  description?: string;
  logo?: string;
  connected: boolean;
  connectedAccountId?: string;
  statusMessage?: string;
  noAuth?: boolean;
}

export interface XrogaConnectSkill {
  useCase?: string;
  primaryToolSlugs: string[];
  relatedToolSlugs: string[];
  difficulty?: string;
  recommendedPlanSteps: string[];
  knownPitfalls: string[];
}

export interface XrogaConnectSearchResult {
  ok: boolean;
  sessionId: string;
  mode?: 'read' | 'action';
  tools: XrogaConnectTool[];
  toolkits: XrogaConnectToolkit[];
  guidance?: string;
  skill?: XrogaConnectSkill;
}

export interface XrogaConnectCatalogCategory {
  id: string;
  name: string;
}

export interface XrogaConnectCatalogToolkit {
  slug: string;
  name: string;
  type?: string;
  authSchemes: string[];
  managedAuthSchemes: string[];
  noAuth: boolean;
  authGuideUrl?: string;
  description?: string;
  logo?: string;
  appUrl?: string;
  categories: XrogaConnectCatalogCategory[];
  xrogaGroup?:
    | 'productivity'
    | 'project-management'
    | 'communication'
    | 'sales-crm'
    | 'support'
    | 'business-operations'
    | 'commerce-payments'
    | 'marketing-growth'
    | 'social-media'
    | 'booking-scheduling'
    | 'travel-hospitality'
    | 'maps-location'
    | 'web-search-scraping'
    | 'weather-utilities'
    | 'logistics-shipping'
    | 'forms-surveys'
    | 'legal-contracts'
    | 'real-estate'
    | 'food-restaurants'
    | 'hotels-stays'
    | 'finance-accounting'
    | 'blockchain-crypto'
    | 'data-analytics'
    | 'databases'
    | 'developer-tools'
    | 'deployment-hosting'
    | 'cloud-infrastructure'
    | 'ai-automation'
    | 'content-files'
    | 'design-media'
    | 'hr-recruiting'
    | 'education-research'
    | 'scientific-research'
    | 'security'
    | 'healthcare-fitness'
    | 'entertainment'
    | 'other';
  triggersCount: number;
  toolsCount: number;
  version?: string;
  deprecated: boolean;
}

export interface XrogaConnectCatalogPage {
  ok: boolean;
  items: XrogaConnectCatalogToolkit[];
  nextCursor?: string;
  totalPages?: number;
  currentPage?: number;
  totalItems: number;
}

export type XrogaCustomMcpAuthMode =
  | 'none'
  | 'api_key'
  | 'dcr_oauth';

/** A server found in the official registry. `official` means the publisher proved it owns the domain with the searched name; a lookalike domain can still match, so the domain is always shown. */
export interface XrogaMcpListing {
  name: string;
  title: string;
  about: string;
  url: string;
  publisher: string;
  official: boolean;
  headers: Array<{ name: string; prefix: string; required: boolean }>;
  website?: string;
}

export interface XrogaMcpAccess {
  authMode: XrogaCustomMcpAuthMode;
  headerName?: string;
  headerPrefix?: string;
  discoveryUrl?: string;
}

export interface XrogaCustomMcpCreateInput {
  name: string;
  serverUrl: string;
  authMode: XrogaCustomMcpAuthMode;
  headerName?: string;
  headerPrefix?: string;
  discoveryUrl?: string;
}

export interface XrogaCustomMcpSyncResult {
  ok: boolean;
  slug: string;
  version?: string;
  syncedCount?: number;
}

export interface XrogaConnectCatalogToolPage {
  ok: boolean;
  items: XrogaConnectTool[];
  nextCursor?: string;
  totalPages?: number;
  currentPage?: number;
  totalItems: number;
}

export interface XrogaConnectTriggerType {
  slug: string;
  name: string;
  description?: string;
  instructions?: string;
  type?: string;
  version?: string;
}

export interface XrogaConnectTriggerPage {
  ok: boolean;
  items: XrogaConnectTriggerType[];
  nextCursor?: string;
  totalPages?: number;
  currentPage?: number;
  totalItems: number;
}

export type XrogaConnectAvailabilityMode =
  | 'read_only'
  | 'connected_apps'
  | 'read_write';

export type XrogaPluginPermissionMode =
  | 'always_ask'
  | 'read_only'
  | 'low_risk'
  | 'full_access'
  | 'no_ask';

/** allow: runs without asking (payments still ask). ask: always asks first. block: never runs. */
export type XrogaToolPermission = 'allow' | 'ask' | 'block';

function queryString(
  input: Record<string, string | number | undefined>,
): string {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || value === '') continue;
    params.set(key, String(value));
  }

  const query = params.toString();
  return query ? `?${query}` : '';
}

export const xrogaConnect = {
  status: () =>
    apiFetch<{
      configured: boolean;
      mode: XrogaConnectAvailabilityMode;
    }>('/api/integrations/xroga-connect/status'),

  permissionPolicy: {
    get: (toolkit?: string) =>
      apiFetch<{
        ok: boolean;
        mode: XrogaPluginPermissionMode;
        toolkit?: string;
      }>(
        `/api/integrations/xroga-connect/permission-policy${queryString({
          toolkit,
        })}`,
      ),

    update: (
      mode: XrogaPluginPermissionMode,
      toolkit?: string,
    ) =>
      apiFetch<{
        ok: boolean;
        mode: XrogaPluginPermissionMode;
        toolkit?: string;
      }>('/api/integrations/xroga-connect/permission-policy', {
        method: 'PATCH',
        body: JSON.stringify({
          mode,
          ...(toolkit ? { toolkit } : {}),
        }),
      }),
  },

  /** One app's own tool settings (the app's Permissions tab). A tool with no setting follows the app's setting. */
  toolPermissions: {
    get: (toolkit: string) =>
      apiFetch<{ ok: boolean; toolkit: string; tools: Record<string, XrogaToolPermission> }>(
        `/api/integrations/xroga-connect/tool-permissions${queryString({ toolkit })}`,
      ),
    update: (toolkit: string, tools: string[], permission: XrogaToolPermission | null) =>
      apiFetch<{ ok: boolean; toolkit: string; tools: Record<string, XrogaToolPermission> }>(
        '/api/integrations/xroga-connect/tool-permissions',
        { method: 'PATCH', body: JSON.stringify({ toolkit, tools, permission }) },
      ),
  },

  session: () =>
    apiFetch<{
      ok: boolean;
      sessionId: string;
      mode: XrogaConnectAvailabilityMode;
    }>('/api/integrations/xroga-connect/session', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  catalog: (opts?: {
    search?: string;
    category?: string;
    group?:
      | 'productivity'
      | 'project-management'
      | 'communication'
      | 'sales-crm'
      | 'support'
      | 'business-operations'
      | 'commerce-payments'
      | 'marketing-growth'
      | 'social-media'
      | 'booking-scheduling'
      | 'travel-hospitality'
      | 'maps-location'
      | 'web-search-scraping'
      | 'weather-utilities'
      | 'logistics-shipping'
      | 'forms-surveys'
      | 'legal-contracts'
      | 'real-estate'
      | 'food-restaurants'
      | 'hotels-stays'
      | 'finance-accounting'
      | 'blockchain-crypto'
      | 'data-analytics'
      | 'databases'
      | 'developer-tools'
      | 'deployment-hosting'
      | 'cloud-infrastructure'
      | 'ai-automation'
      | 'content-files'
      | 'design-media'
      | 'hr-recruiting'
      | 'education-research'
      | 'scientific-research'
      | 'security'
      | 'healthcare-fitness'
      | 'entertainment'
      | 'other'
      | 'engineering'
      | 'commerce'
      | 'marketing'
      | 'finance'
      | 'infrastructure'
      | 'healthcare'
      | 'travel';
    sortBy?: 'usage' | 'alphabetically';
    limit?: number;
    cursor?: string;
  }) =>
    apiFetch<XrogaConnectCatalogPage>(
      `/api/integrations/xroga-connect/catalog${queryString({
        search: opts?.search,
        category: opts?.category,
        group: opts?.group,
        sortBy: opts?.sortBy,
        limit: opts?.limit,
        cursor: opts?.cursor,
      })}`,
    ),

  catalogCategories: () =>
    apiFetch<{
      ok: boolean;
      categories: XrogaConnectCatalogCategory[];
    }>('/api/integrations/xroga-connect/catalog-categories'),

  catalogToolkit: (toolkit: string) =>
    apiFetch<{
      ok: boolean;
      toolkit: XrogaConnectCatalogToolkit;
    }>(
      `/api/integrations/xroga-connect/catalog/${encodeURIComponent(toolkit)}`,
    ),

  catalogTools: (
    toolkit: string,
    opts?: {
      limit?: number;
      cursor?: string;
    },
  ) =>
    apiFetch<XrogaConnectCatalogToolPage>(
      `/api/integrations/xroga-connect/catalog/${encodeURIComponent(
        toolkit,
      )}/tools${queryString({
        limit: opts?.limit,
        cursor: opts?.cursor,
      })}`,
    ),

  toolDetails: (toolSlug: string) =>
    apiFetch<{
      ok: boolean;
      tool: XrogaConnectToolDetails;
    }>(
      `/api/integrations/xroga-connect/tool-details/${encodeURIComponent(
        toolSlug,
      )}`,
    ),

  catalogTriggers: (
    toolkit: string,
    opts?: {
      limit?: number;
      cursor?: string;
    },
  ) =>
    apiFetch<XrogaConnectTriggerPage>(
      `/api/integrations/xroga-connect/catalog/${encodeURIComponent(
        toolkit,
      )}/triggers${queryString({
        limit: opts?.limit,
        cursor: opts?.cursor,
      })}`,
    ),

  search: (
    query: string,
    sessionId?: string,
  ) =>
    apiFetch<XrogaConnectSearchResult>(
      '/api/integrations/xroga-connect/search',
      {
        method: 'POST',
        body: JSON.stringify({
          query,
          ...(sessionId ? { sessionId } : {}),
        }),
      },
    ),

  actionSearch: (
    query: string,
    sessionId?: string,
  ) =>
    apiFetch<XrogaConnectSearchResult>(
      '/api/integrations/xroga-connect/action-search',
      {
        method: 'POST',
        body: JSON.stringify({
          query,
          ...(sessionId ? { sessionId } : {}),
        }),
      },
    ),

  toolkits: (
    sessionId: string,
    opts?: {
      connectedOnly?: boolean;
      /** Also the apps whose connection stopped working. */
      includeLapsed?: boolean;
      toolkits?: string[];
    },
  ) =>
    apiFetch<{
      ok: boolean;
      toolkits: XrogaConnectToolkit[];
    }>('/api/integrations/xroga-connect/toolkits', {
      method: 'POST',
      body: JSON.stringify({
        sessionId,
        connectedOnly: opts?.connectedOnly ?? false,
        ...(opts?.includeLapsed ? { includeLapsed: true } : {}),
        ...(opts?.toolkits?.length
          ? {
              toolkits: opts.toolkits,
            }
          : {}),
      }),
    }),

  link: (
    sessionId: string,
    toolkit: string,
  ) =>
    apiFetch<{
      ok: boolean;
      toolkit: string;
      redirectUrl: string;
      connectedAccountId?: string;
    }>('/api/integrations/xroga-connect/link', {
      method: 'POST',
      body: JSON.stringify({
        sessionId,
        toolkit,
      }),
    }),

  /** Sign in again to an already connected app; returns the new connection id to finish with. */
  reconnect: (toolkit: string) =>
    apiFetch<{ ok: boolean; toolkit: string; redirectUrl: string; connectedAccountId: string }>(
      '/api/integrations/xroga-connect/reconnect',
      { method: 'POST', body: JSON.stringify({ toolkit }) },
    ),

  /** Switches off the replaced account(s) once the new sign-in is active. */
  finishReconnect: (toolkit: string, connectedAccountId: string) =>
    apiFetch<{ ok: boolean; toolkit: string; connectedAccountId: string; retired: number }>(
      '/api/integrations/xroga-connect/reconnect/finish',
      { method: 'POST', body: JSON.stringify({ toolkit, connectedAccountId }) },
    ),

  customMcp: {
    find: (query: string) =>
      apiFetch<{ ok: boolean; servers: XrogaMcpListing[] }>(
        `/api/integrations/xroga-connect/custom-mcp-directory?${new URLSearchParams({ q: query })}`,
      ),

    access: (server: Pick<XrogaMcpListing, 'url' | 'headers'>) =>
      apiFetch<{ ok: boolean; access: XrogaMcpAccess }>(
        '/api/integrations/xroga-connect/custom-mcp-directory/access',
        { method: 'POST', body: JSON.stringify({ url: server.url, headers: server.headers.slice(0, 10) }) },
      ),

    list: () =>
      apiFetch<{
        ok: boolean;
        items: XrogaConnectCatalogToolkit[];
      }>('/api/integrations/xroga-connect/custom-mcp'),

    create: (input: XrogaCustomMcpCreateInput) =>
      apiFetch<XrogaConnectPending|{
        ok: boolean;
        slug: string;
        toolkit?: XrogaConnectCatalogToolkit;
        initialSync?: {
          slug: string;
          version?: string;
          syncedCount?: number;
        };
      }>('/api/integrations/xroga-connect/custom-mcp', {
        method: 'POST',
        body: JSON.stringify(input),
      }),

    sync: (
      toolkit: string,
      connectedAccountId?: string,
    ) =>
      apiFetch<XrogaConnectPending|XrogaCustomMcpSyncResult>(
        `/api/integrations/xroga-connect/custom-mcp/${encodeURIComponent(
          toolkit,
        )}/sync`,
        {
          method: 'POST',
          body: JSON.stringify({
            ...(connectedAccountId
              ? {
                  connectedAccountId,
                }
              : {}),
          }),
        },
      ),

    pins: () =>
      apiFetch<{ ok: boolean; enabled: boolean; pins: Array<{ toolkit: string; toolSlug: string; riskClass: 'read' | 'write'; serverUrl: string }> }>(
        '/api/integrations/xroga-connect/custom-mcp/pins',
      ),

    pin: (toolkit: string, toolSlug: string | string[]) =>
      apiFetch<XrogaConnectPending | { ok: boolean; pinned: Array<{ toolSlug: string; riskClass: 'read' | 'write' }> }>(
        `/api/integrations/xroga-connect/custom-mcp/${encodeURIComponent(toolkit)}/pin`,
        { method: 'POST', body: JSON.stringify(Array.isArray(toolSlug) ? { toolSlugs: toolSlug } : { toolSlug }) },
      ),

    unpin: (toolkit: string, toolSlug: string) =>
      apiFetch<{ ok: boolean }>(
        `/api/integrations/xroga-connect/custom-mcp/${encodeURIComponent(toolkit)}/pin/${encodeURIComponent(toolSlug)}`,
        { method: 'DELETE' },
      ),

    remove: (toolkit: string) =>
      apiFetch<XrogaConnectPending|{
        ok: boolean;
        slug: string;
        deleted: boolean;
      }>(
        `/api/integrations/xroga-connect/custom-mcp/${encodeURIComponent(
          toolkit,
        )}`,
        {
          method: 'DELETE',
        },
      ),
  },
};