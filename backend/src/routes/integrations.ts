import { supabaseCustomMcpPinStore, customMcpExecutionEnabled } from '../services/integrations/customMcpPins.js';
import { customApiEnabled, listCustomApis, registerCustomApi, removeCustomApi, CUSTOM_API_AUTH_STYLES, finishCustomApiSignIn, startCustomApiSignIn } from '../services/integrations/customApi.js';
import {AuthorityError} from '../security/authority/enforce.js';
import {EgressDenied} from '../security/egress/egressPolicy.js';
import {requireTenantContext,requireResourceOwner} from '../security/tenantContext.js';
import {
  Router,
  type Response,
} from 'express';

import { z } from 'zod';

import type {
  AuthRequest,
} from '../middleware/auth.js';

import {
  retiredJson,
} from './retiredSurface.js';

import {
  ALLOWED_PROVIDERS,
  PUBLISH_ONLY_PROVIDERS,
  connectUserSupabase,
  deleteUserProviderKey,
  getUserSupabaseStatus,
  listUserProviderKeys,
  providerCatalog,
  saveUserProviderKey,
} from '../services/integrations/userProviderKeys.js';

import {
  getVercelToken,
} from '../services/integrations/vercelAuth.js';

import {
  chosenPluginPermissionMode,
  PolicyUnknown,
  getUserToolPermissions,
  setUserPluginPermissionMode,
  setUserToolPermission,
} from '../services/integrations/pluginPermissionPolicy.js';

import {
  syncUserVaultToVercel,
} from '../services/integrations/githubDeploy.js';

import {
  ComposioClientError,
  canUserAccessComposioToolSlug,
  canUserAccessComposioToolkit,
  createComposioConnectionLink,
  startComposioReconnect,
  finishComposioReconnect,
  createReadOnlyComposioSession,
  createUserCustomMcpToolkit,
  deleteUserCustomMcpToolkit,
  filterComposioCatalogForUser,
  executeComposioReadTool,
  getComposioCatalogToolkit,
  getComposioToolDetails,
  isComposioConfigured,
  listComposioCatalog,
  listComposioCatalogCategories,
  listComposioCatalogGroup,
  listComposioCatalogTools,
  listComposioToolkits,
  listUserCustomMcpToolkits,
  listComposioTriggerTypes,
  listConnectedComposioToolkits,
  listLapsedComposioToolkits,
  searchComposioActionTools,
  searchComposioTools,
  syncUserCustomMcpToolkit,
  pinUserCustomMcpTool,
} from '../services/integrations/composioClient.js';
import { xrogaBrandedCode } from '../services/integrations/composioNamespace.js';

const router = Router();

/**
 * Catalog of providers users can paste keys for
 * (their product, not Xroga platform AI).
 */
router.get(
  '/ai-catalog',
  (_req, res) => {
    const catalog =
      providerCatalog().map(
        (p) => ({
          id: p.id,
          name: p.name,
          category:
            p.category,
          freeTier:
            p.freeTier,

          requiresApiKey:
            true,

          endpoint:
            p.envVar,

          envVar:
            p.envVar,

          signupUrl:
            undefined,

          userGuidance:
            p.id === 'custom'
              ? 'Paste any secret and set the env var name. Synced to your Vercel project on deploy — never committed to GitHub.'
              : p.id ===
                    'supabase_url'
                ? 'Your Supabase project URL (https://xxxx.supabase.co). Built apps use THIS project for auth/DB/storage — not Xroga’s.'
                : p.id.startsWith(
                      'supabase',
                    )
                  ? `Saved encrypted as ${p.envVar}. Pair with project URL so your deploy talks to YOUR Supabase.`
                  : p.category ===
                        'publish'
                    ? `Saved encrypted in your Xroga vault as ${p.envVar}. Used for your Expo/EAS store builds — you pay Apple/Google fees, not Xroga. Never committed to GitHub.`
                    : `Saved encrypted in your Xroga vault as ${p.envVar}. Auto-synced to Vercel when you deploy.`,

          xrogaProvided:
            false,
        }),
      );

    res.json({
      catalog,

      fieldEndpoints: [],

      legacyAiRetired:
        false,

      vault:
        'aes-256-gcm',

      vercelEnvSync:
        true,

      message:
        'Paste API keys for your live product. Xroga encrypts them and syncs to your Vercel env on deploy. Platform AI (Apex/Horizon/Forge/Live) uses Xroga keys — not these.',

      allowedProviders:
        ALLOWED_PROVIDERS,
    });
  },
);

router.get(
  '/supabase/status',
  async (
    req: AuthRequest,
    res,
  ) => {
    try {
      const status =
        await getUserSupabaseStatus(
          req.userId!,
        );

      res.json(status);
    } catch (err) {
      const raw =
        (err as Error)
          .message || '';

      const schemaMiss =
        /schema cache|user_integrations|could not find the table/i.test(
          raw,
        );

      res.status(
        schemaMiss
          ? 200
          : 500,
      ).json({
        connected: false,
        ready: false,
        provisioned:
          false,
        hasUrl: false,
        hasAnonKey:
          false,
        hasServiceRole:
          false,
        hasAccessToken:
          false,
        hasDbPassword:
          false,

        message:
          schemaMiss
            ? 'Authorize Supabase to continue — vault uses secure storage until the DB table is ready.'
            : raw,
      });
    }
  },
);

/**
 * List projects for a Supabase
 * personal access token.
 */
router.post(
  '/supabase/list-projects',
  async (
    req: AuthRequest,
    res,
  ) => {
    const schema =
      z.object({
        accessToken: z
          .string()
          .min(20)
          .max(4096),
      });

    const parsed =
      schema.safeParse(
        req.body,
      );

    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.flatten(),
      });

      return;
    }

    try {
      const context = requireTenantContext(req.tenantContext);
      requireResourceOwner(context, req.userId);
      const {
        listSupabaseProjects,
      } = await import(
        '../services/integrations/supabaseProvision.js'
      );

      const projects =
        await listSupabaseProjects(
          parsed.data
            .accessToken
            .trim(),
          context,
        );

      res.json({
        projects,
      });
    } catch (err) {
      res.status(400).json({
        error:
          (err as Error)
            .message,

        projects: [],
      });
    }
  },
);

/**
 * One-click connect:
 *
 * Access Token + project ref
 * →
 * fetch keys
 * →
 * save vault
 * →
 * provision THEIR Supabase.
 */
router.post(
  '/supabase/one-click',
  async (
    req: AuthRequest,
    res,
  ) => {
    const schema =
      z.object({
        accessToken: z
          .string()
          .min(20)
          .max(4096),

        projectRef: z
          .string()
          .min(10)
          .max(64),

        projectName: z
          .string()
          .min(1)
          .max(120)
          .optional(),

        vercelProject: z
          .string()
          .min(2)
          .max(64)
          .optional(),
      });

    const parsed =
      schema.safeParse(
        req.body,
      );

    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.flatten(),
      });

      return;
    }

    try {
      const context = requireTenantContext(req.tenantContext);
      requireResourceOwner(context, req.userId);
      const {
        oneClickConnectSupabase,
      } = await import(
        '../services/integrations/supabaseProvision.js'
      );

      const result =
        await oneClickConnectSupabase(
          {
            tenantContext: context,
            userId:
              req.userId!,

            accessToken:
              parsed.data
                .accessToken,

            projectRef:
              parsed.data
                .projectRef,

            projectName:
              parsed.data
                .projectName,

            vercelProject:
              parsed.data
                .vercelProject,
          },
        );

      let envSync:
        Awaited<
          ReturnType<
            typeof syncUserVaultToVercel
          >
        > | null = null;

      const project =
        parsed.data
          .vercelProject
          ?.trim();

      if (
        !result.provision.needsConfirmation &&
        project &&
        (await getVercelToken(
          req.userId!,
        ))
      ) {
        try {
          envSync =
            await syncUserVaultToVercel(
              req.userId!,
              project,
            );
        } catch (err) {
          envSync = {
            ok: false,

            projectName:
              project,

            upserted: [],

            skipped: [],

            error:
              (err as Error)
                .message
                .slice(
                  0,
                  240,
                ),
          };
        }
      }

      res.json({
        ok:
          result.status
            .ready &&
          result.provision
            .ok,

        status:
          result.status,

        provision:
          result.provision,

        envSync,

        message:
          result.provision
            .message ||
          result.status
            .message,
      });
    } catch (err) {
      res.status(400).json({
        error:
          (err as Error)
            .message,
      });
    }
  },
);

/**
 * Connect with pasted keys
 * + optional PAT/DB password.
 */
router.post(
  '/supabase/connect',
  async (
    req: AuthRequest,
    res,
  ) => {
    const schema =
      z.object({
        projectUrl: z
          .string()
          .url()
          .max(512),

        anonKey: z
          .string()
          .min(20)
          .max(4096),

        serviceRoleKey: z
          .string()
          .min(20)
          .max(4096)
          .optional(),

        accessToken: z
          .string()
          .min(20)
          .max(4096)
          .optional(),

        dbPassword: z
          .string()
          .min(4)
          .max(512)
          .optional(),

        projectName: z
          .string()
          .min(1)
          .max(120)
          .optional(),

        vercelProject: z
          .string()
          .min(2)
          .max(64)
          .optional(),
      });

    const parsed =
      schema.safeParse(
        req.body,
      );

    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.flatten(),
      });

      return;
    }

    try {
      const {
        status,
        saved,
        provision,
      } =
        await connectUserSupabase(
          req.tenantContext!,
          {
            projectUrl:
              parsed.data
                .projectUrl,

            anonKey:
              parsed.data
                .anonKey,

            serviceRoleKey:
              parsed.data
                .serviceRoleKey,

            accessToken:
              parsed.data
                .accessToken,

            dbPassword:
              parsed.data
                .dbPassword,

            projectName:
              parsed.data
                .projectName,
          },
        );

      let envSync:
        Awaited<
          ReturnType<
            typeof syncUserVaultToVercel
          >
        > | null = null;

      const project =
        parsed.data
          .vercelProject
          ?.trim();

      if (
        !provision?.needsConfirmation &&
        project &&
        (await getVercelToken(
          req.userId!,
        ))
      ) {
        try {
          envSync =
            await syncUserVaultToVercel(
              req.userId!,
              project,
            );
        } catch (err) {
          envSync = {
            ok: false,

            projectName:
              project,

            upserted: [],

            skipped: [],

            error:
              (err as Error)
                .message
                .slice(
                  0,
                  240,
                ),
          };
        }
      }

      res.json({
        ok:
          status.ready,

        status,

        provision,

        saved:
          saved.map(
            (s) => ({
              provider:
                s.provider,

              envVar:
                s.envVar,

              masked:
                s.masked,
            }),
          ),

        envSync,

        message:
          provision?.message ||
          status.message,
      });
    } catch (err) {
      res.status(400).json({
        error:
          (err as Error)
            .message,
      });
    }
  },
);

/**
 * Re-run provision on an
 * already-connected project.
 */
router.post(
  '/supabase/provision',
  async (
    req: AuthRequest,
    res,
  ) => {
    const schema =
      z.object({
        projectName: z
          .string()
          .min(1)
          .max(120)
          .optional(),
      });

    const parsed =
      schema.safeParse(
        req.body ?? {},
      );

    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.flatten(),
      });

      return;
    }

    try {
      const context = requireTenantContext(req.tenantContext);
      requireResourceOwner(context, req.userId);
      const {
        readUserSupabaseBundle,
      } = await import(
        '../services/integrations/userProviderKeys.js'
      );

      const {
        provisionUserSupabase,
      } = await import(
        '../services/integrations/supabaseProvision.js'
      );

      const bundle = await readUserSupabaseBundle(req.userId!);
      const url = bundle?.projectUrl, service = bundle?.serviceRoleKey, dbPass = bundle?.dbPassword;

      const {
        getUserSupabaseManagementToken,
      } = await import(
        '../services/integrations/supabaseProvision.js'
      );

      const pat =
        await getUserSupabaseManagementToken(
          req.userId!, context,
        );

      if (
        !url ||
        !service
      ) {
        res.status(400).json({
          error:
            'Connect Supabase first',
        });

        return;
      }

      const provision =
        await provisionUserSupabase(
          {
            userId: context.userId, tenantContext: context,
            projectUrl: url,

            serviceRoleKey:
              service,

            accessToken:
              pat ||
              undefined,

            dbPassword:
              dbPass ||
              undefined,

            projectName:
              parsed.data
                .projectName,
          },
        );

      res.json({
        ok:
          provision.ok,

        provision,

        message:
          provision.message,
      });
    } catch (err) {
      res.status(400).json({
        error:
          (err as Error)
            .message,
      });
    }
  },
);

router.get(
  '/provider-keys',
  async (
    req: AuthRequest,
    res,
  ) => {
    try {
      const keys =
        await listUserProviderKeys(
          req.userId!,
        );

      res.json({
        keys,

        vault:
          'aes-256-gcm',
      });
    } catch (err) {
      res.status(503).json({ error: 'Connected keys could not be loaded. Retry shortly.', keys: [] });
    }
  },
);

router.post(
  '/provider-keys',
  async (
    req: AuthRequest,
    res,
  ) => {
    const schema =
      z.object({
        provider: z
          .string()
          .min(2)
          .max(64),

        apiKey: z
          .string()
          .min(8)
          .max(48_000),

        envVarName: z
          .string()
          .min(2)
          .max(64)
          .optional(),

        vercelProject: z
          .string()
          .min(2)
          .max(64)
          .optional(),
      });

    const parsed =
      schema.safeParse(
        req.body,
      );

    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.flatten(),
      });

      return;
    }

    try {
      const saved =
        await saveUserProviderKey(
          req.userId!,

          parsed.data
            .provider,

          parsed.data
            .apiKey,

          {
            envVarName:
              parsed.data
                .envVarName,
          },
        );

      let envSync:
        Awaited<
          ReturnType<
            typeof syncUserVaultToVercel
          >
        > | null = null;

      const project =
        parsed.data
          .vercelProject
          ?.trim();

      const isPublish =
        PUBLISH_ONLY_PROVIDERS
          .has(
            saved.provider,
          );

      if (
        !isPublish &&
        project &&
        (await getVercelToken(
          req.userId!,
        ))
      ) {
        try {
          envSync =
            await syncUserVaultToVercel(
              req.userId!,
              project,
            );
        } catch (err) {
          envSync = {
            ok: false,

            projectName:
              project,

            upserted: [],

            skipped: [],

            error:
              (err as Error)
                .message
                .slice(
                  0,
                  240,
                ),
          };
        }
      }

      const envSyncFailed =
        Boolean(
          envSync &&
          envSync.ok ===
            false,
        );

      res.json({
        ok: true,

        provider:
          saved.provider,

        masked:
          saved.masked,

        envVar:
          saved.envVar,

        envSync,

        message:
          isPublish
            ? 'Publish credential encrypted in your account. Used for your Expo/EAS store flow — Apple/Google fees stay on you.'
            : envSyncFailed
              ? `Key encrypted, but vault → Vercel env sync failed${
                  envSync?.error
                    ? `: ${envSync.error}`
                    : ''
                }. Use Sync to Vercel or re-deploy.`
              : 'Key encrypted in your account. Connect Vercel and deploy (or pass vercelProject) to sync env vars.',
      });
    } catch (err) {
      res.status(400).json({
        error:
          (err as Error)
            .message,
      });
    }
  },
);

router.delete(
  '/provider-keys/:provider',
  async (
    req: AuthRequest,
    res,
  ) => {
    try {
      await deleteUserProviderKey(
        req.tenantContext!,
        String(
          req.params
            .provider,
        ),
      );

      res.json({
        ok: true,
      });
    } catch (err) {
      res.status(400).json({
        error:
          (err as Error)
            .message,
      });
    }
  },
);

/**
 * Explicit sync of vault
 * → a Vercel project
 * authorized by the user.
 */
router.post(
  '/sync-vercel-env',
  async (
    req: AuthRequest,
    res,
  ) => {
    const schema =
      z.object({
        projectSlug: z
          .string()
          .min(2)
          .max(64),
      });

    const parsed =
      schema.safeParse(
        req.body,
      );

    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.flatten(),
      });

      return;
    }

    if (
      !(
        await getVercelToken(
          req.userId!,
        )
      )
    ) {
      res.status(403).json({
        error:
          'Connect Vercel first and approve project environment access',

        connected:
          false,
      });

      return;
    }

    try {
      const result =
        await syncUserVaultToVercel(
          req.userId!,
          parsed.data
            .projectSlug,
        );

      res.json({
        ok:
          Boolean(
            result?.ok,
          ),

        result,
      });
    } catch (err) {
      res.status(502).json({
        error:
          (err as Error)
            .message,
      });
    }
  },
);

/*
 * -------------------------------------------------
 * XROGA CONNECT
 * -------------------------------------------------
 *
 * All routes below inherit authMiddleware from:
 *
 * app.use(
 *   '/api/integrations',
 *   authMiddleware,
 *   integrationsRouter,
 * )
 *
 * Browser input never selects the Composio user.
 * The authenticated Xroga req.userId is authoritative.
 */

function sendComposioError(
  res: Response,
  error: unknown,
): void {
  if(error instanceof AuthorityError||error instanceof EgressDenied){res.status(403).json({ok:false,error:'Connection access or approved scope was denied.',code:'XROGA_CONNECT_SECURITY_DENIED'});return;}
  if (
    error instanceof
    ComposioClientError
  ) {
    res.status(
      error.status,
    ).json({
      ok: false,

      error:
        error.message,

      code:
        xrogaBrandedCode(error.code),
    });

    return;
  }

  res.status(502).json({
    ok: false,

    error:
      'Xroga Connect is temporarily unavailable.',

    code:
      'XROGA_CONNECT_ERROR',
  });
}

/**
 * Lightweight availability
 * check for the frontend.
 */
router.get(
  '/xroga-connect/permission-policy',
  async (
    req: AuthRequest,
    res,
  ) => {
    const schema = z.object({
      toolkit: z
        .string()
        .trim()
        .min(2)
        .max(100)
        .optional(),
    });

    const parsed = schema.safeParse(req.query);

    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.flatten(),
      });
      return;
    }

    try {
      const mode = await chosenPluginPermissionMode(
        req.userId!,
        parsed.data.toolkit,
      );

      res.json({
        ok: true,
        mode,
        ...(parsed.data.toolkit
          ? {
              toolkit: parsed.data.toolkit,
            }
          : {}),
      });
    } catch (error) {
      res.status(error instanceof PolicyUnknown ? 503 : 500).json({
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : 'Could not load Plugin permissions.',
      });
    }
  },
);

router.patch(
  '/xroga-connect/permission-policy',
  async (
    req: AuthRequest,
    res,
  ) => {
    const schema = z.object({
      mode: z.enum([
        'always_ask',
        'read_only',
        'low_risk',
        'full_access',
        'no_ask',
      ]),
      toolkit: z
        .string()
        .trim()
        .min(2)
        .max(100)
        .optional(),
    });

    const parsed = schema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.flatten(),
      });
      return;
    }

    try {
      const mode = await setUserPluginPermissionMode(
        req.tenantContext!,
        parsed.data.mode,
        parsed.data.toolkit,
      );

      res.json({
        ok: true,
        mode,
        ...(parsed.data.toolkit
          ? {
              toolkit: parsed.data.toolkit,
            }
          : {}),
      });
    } catch (error) {
      res.status(500).json({
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : 'Could not save Plugin permissions.',
      });
    }
  },
);

// One app's own tool settings (the app's Permissions tab). Scoped to the signed-in person by the server; never by the request.
const toolPermissionToolkit = z.string().trim().min(2).max(100);
router.get('/xroga-connect/tool-permissions', async (req: AuthRequest, res) => {
  const parsed = z.object({ toolkit: toolPermissionToolkit }).safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ ok: false, error: 'Choose an app.' }); return; }
  try {
    res.json({ ok: true, toolkit: parsed.data.toolkit, tools: await getUserToolPermissions(req.userId!, parsed.data.toolkit) });
  } catch {
    res.status(500).json({ ok: false, error: 'Could not load tool permissions.' });
  }
});

router.patch('/xroga-connect/tool-permissions', async (req: AuthRequest, res) => {
  const parsed = z.object({
    toolkit: toolPermissionToolkit,
    tools: z.array(z.string().trim().min(2).max(160)).min(1).max(500),
    permission: z.enum(['allow', 'ask', 'block']).nullable(),
  }).strict().safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ ok: false, error: 'Choose a tool and a setting.' }); return; }
  try {
    const tools = await setUserToolPermission(req.tenantContext!, parsed.data.toolkit, parsed.data.tools, parsed.data.permission);
    res.json({ ok: true, toolkit: parsed.data.toolkit, tools });
  } catch (error) {
    res.status(500).json({ ok: false, error: error instanceof Error && /^(?:Unsupported|Too many|Tool permissions)/.test(error.message) ? error.message : 'Could not save tool permissions.' });
  }
});

router.get(
  '/xroga-connect/status',
  (_req, res) => {
    res.json({
      configured:
        isComposioConfigured(),

      mode:
        'read_only',
    });
  },
);

/**
 * Canonical Composio catalog for the Plugins marketplace.
 *
 * This is catalog metadata only. It never connects accounts or executes tools.
 */
router.get(
  '/xroga-connect/catalog',
  async (
    req: AuthRequest,
    res,
  ) => {
    const schema = z.object({
      search: z.string().trim().max(120).optional(),
      category: z
        .string()
        .trim()
        .max(120)
        .optional(),
      group: z
        .enum([
          'productivity',
          'project-management',
          'communication',
          'sales-crm',
          'support',
          'business-operations',
          'commerce-payments',
          'marketing-growth',
          'social-media',
          'booking-scheduling',
          'travel-hospitality',
          'maps-location',
          'web-search-scraping',
          'weather-utilities',
          'logistics-shipping',
          'forms-surveys',
          'legal-contracts',
          'real-estate',
          'food-restaurants',
          'hotels-stays',
          'finance-accounting',
          'blockchain-crypto',
          'data-analytics',
          'databases',
          'developer-tools',
          'deployment-hosting',
          'cloud-infrastructure',
          'ai-automation',
          'content-files',
          'design-media',
          'hr-recruiting',
          'education-research',
          'scientific-research',
          'security',
          'healthcare-fitness',
          'entertainment',
          'other',
          // Legacy aliases retained for already-loaded clients during deploys.
          'engineering',
          'commerce',
          'marketing',
          'finance',
          'infrastructure',
          'healthcare',
          'travel',
        ])
        .optional(),
      sortBy: z.enum(['usage', 'alphabetically']).optional().default('usage'),
      limit: z.coerce.number().int().min(1).max(250).optional().default(120),
      cursor: z.string().trim().max(1000).optional(),
    });

    const parsed = schema.safeParse(req.query);

    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.flatten(),
      });
      return;
    }

    try {
      const page = parsed.data.group
        ? await listComposioCatalogGroup({
            group: parsed.data.group,
            limit: parsed.data.limit,
            ...(parsed.data.cursor ? { cursor: parsed.data.cursor } : {}),
          },requireTenantContext(req.tenantContext))
        : await listComposioCatalog({
            sortBy: parsed.data.sortBy,
            limit: parsed.data.limit,
            ...(parsed.data.search ? { search: parsed.data.search } : {}),
            ...(parsed.data.category ? { category: parsed.data.category } : {}),
            ...(parsed.data.cursor ? { cursor: parsed.data.cursor } : {}),
          },requireTenantContext(req.tenantContext));

      res.json({
        ok: true,
        ...page,
        items: filterComposioCatalogForUser(
          req.userId!,
          page.items,
        ),
      });
    } catch (error) {
      sendComposioError(res, error);
    }
  },
);

router.get(
  '/xroga-connect/catalog-categories',
  async (
    _req: AuthRequest,
    res,
  ) => {
    try {
      const categories = await listComposioCatalogCategories();

      res.json({
        ok: true,
        categories,
      });
    } catch (error) {
      sendComposioError(res, error);
    }
  },
);

router.get(
  '/xroga-connect/catalog/:toolkit/tools',
  async (
    req: AuthRequest,
    res,
  ) => {
    const schema = z.object({
      toolkit: z
        .string()
        .trim()
        .min(2)
        .max(80)
        .regex(/^[A-Za-z0-9_-]+$/),
      limit: z.coerce.number().int().min(1).max(250).optional().default(250),
      cursor: z.string().trim().max(1000).optional(),
    });

    const parsed = schema.safeParse({
      toolkit: req.params.toolkit,
      ...req.query,
    });

    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.flatten(),
      });
      return;
    }

    try {
      if (!canUserAccessComposioToolkit(req.userId!, parsed.data.toolkit)) {
        res.status(404).json({
          ok: false,
          error: 'Plugin not found.',
        });
        return;
      }

      const page = await listComposioCatalogTools(
        parsed.data.toolkit,
        {
          limit: parsed.data.limit,
          ...(parsed.data.cursor
            ? {
                cursor: parsed.data.cursor,
              }
            : {}),
        },requireTenantContext(req.tenantContext)
      );

      res.json({
        ok: true,
        ...page,
      });
    } catch (error) {
      sendComposioError(res, error);
    }
  },
);

router.get(
  '/xroga-connect/catalog/:toolkit/triggers',
  async (
    req: AuthRequest,
    res,
  ) => {
    const schema = z.object({
      toolkit: z
        .string()
        .trim()
        .min(2)
        .max(80)
        .regex(/^[A-Za-z0-9_-]+$/),
      limit: z.coerce.number().int().min(1).max(50).optional().default(50),
      cursor: z.string().trim().max(1000).optional(),
    });

    const parsed = schema.safeParse({
      toolkit: req.params.toolkit,
      ...req.query,
    });

    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.flatten(),
      });
      return;
    }

    try {
      if (!canUserAccessComposioToolkit(req.userId!, parsed.data.toolkit)) {
        res.status(404).json({
          ok: false,
          error: 'Plugin not found.',
        });
        return;
      }

      const page = await listComposioTriggerTypes(
        parsed.data.toolkit,
        {
          limit: parsed.data.limit,
          ...(parsed.data.cursor
            ? {
                cursor: parsed.data.cursor,
              }
            : {}),
        },requireTenantContext(req.tenantContext)
      );

      res.json({
        ok: true,
        ...page,
      });
    } catch (error) {
      sendComposioError(res, error);
    }
  },
);

router.get(
  '/xroga-connect/catalog/:toolkit',
  async (
    req: AuthRequest,
    res,
  ) => {
    const schema = z.object({
      toolkit: z
        .string()
        .trim()
        .min(2)
        .max(80)
        .regex(/^[A-Za-z0-9_-]+$/),
    });

    const parsed = schema.safeParse({
      toolkit: req.params.toolkit,
    });

    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.flatten(),
      });
      return;
    }

    try {
      if (!canUserAccessComposioToolkit(req.userId!, parsed.data.toolkit)) {
        res.status(404).json({
          ok: false,
          error: 'Plugin not found.',
        });
        return;
      }

      const toolkit = await getComposioCatalogToolkit(parsed.data.toolkit,requireTenantContext(req.tenantContext));

      if (!canUserAccessComposioToolkit(req.userId!, toolkit.slug)) {
        res.status(404).json({
          ok: false,
          error: 'Plugin not found.',
        });
        return;
      }

      res.json({
        ok: true,
        toolkit,
      });
    } catch (error) {
      sendComposioError(res, error);
    }
  },
);

/**
 * Full metadata for one Composio action.
 *
 * Used by the Advanced action inspector. This is metadata-only and never
 * executes the tool or exposes provider credentials.
 */
router.get(
  '/xroga-connect/tool-details/:toolSlug',
  async (
    req: AuthRequest,
    res,
  ) => {
    const schema = z.object({
      toolSlug: z
        .string()
        .trim()
        .min(3)
        .max(200)
        .regex(/^[A-Za-z0-9_-]+$/),
    });

    const parsed = schema.safeParse({
      toolSlug: req.params.toolSlug,
    });

    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.flatten(),
      });
      return;
    }

    try {
      const tool = await getComposioToolDetails(parsed.data.toolSlug);

      if (
        !canUserAccessComposioToolkit(req.userId!, tool.toolkit) ||
        !canUserAccessComposioToolSlug(req.userId!, tool.slug)
      ) {
        res.status(404).json({
          ok: false,
          error: 'Action not found.',
        });
        return;
      }

      res.json({
        ok: true,
        tool,
      });
    } catch (error) {
      sendComposioError(res, error);
    }
  },
);

/**
 * Explicit session creation.
 *
 * Useful for UI initialization
 * and future agent flows.
 */
router.post(
  '/xroga-connect/session',
  async (
    req: AuthRequest,
    res,
  ) => {
    try {
      const session =
        await createReadOnlyComposioSession(
          req.userId!,requireTenantContext(req.tenantContext)
        );

      res.json({
        ok: true,

        sessionId:
          session.session_id,

        mode:
          'read_only',
      });
    } catch (error) {
      sendComposioError(
        res,
        error,
      );
    }
  },
);

/**
 * Search read-only external
 * app capabilities.
 *
 * If sessionId is missing,
 * the server creates one.
 */
router.post(
  '/xroga-connect/search',
  async (
    req: AuthRequest,
    res,
  ) => {
    const schema =
      z.object({
        query: z
          .string()
          .trim()
          .min(1),

        sessionId: z
          .string()
          .trim()
          .regex(
            /^trs_[A-Za-z0-9_-]+$/,
          )
          .optional(),
      });

    const parsed =
      schema.safeParse(
        req.body,
      );

    if (!parsed.success) {
      res.status(400).json({
        ok: false,

        error:
          parsed.error.flatten(),
      });

      return;
    }

    try {
      const result =
        await searchComposioTools(
          req.userId!,
          parsed.data,requireTenantContext(req.tenantContext)
        );

      res.json({
        ok: true,
        ...result,
        tools: result.tools.filter(
          (tool) =>
            canUserAccessComposioToolkit(req.userId!, tool.toolkit) &&
            canUserAccessComposioToolSlug(req.userId!, tool.slug),
        ),
        toolkits: result.toolkits.filter((toolkit) =>
          canUserAccessComposioToolkit(req.userId!, toolkit.toolkit),
        ),
        ...(result.skill
          ? {
              skill: {
                ...result.skill,
                primaryToolSlugs: result.skill.primaryToolSlugs.filter((slug) =>
                  canUserAccessComposioToolSlug(req.userId!, slug),
                ),
                relatedToolSlugs: result.skill.relatedToolSlugs.filter((slug) =>
                  canUserAccessComposioToolSlug(req.userId!, slug),
                ),
              },
            }
          : {}),
      });
    } catch (error) {
      sendComposioError(
        res,
        error,
      );
    }
  },
);

/**
 * Search the full action-capability surface for Plugin detail views.
 *
 * This endpoint only returns metadata. It never executes a tool. Mutating and
 * destructive tools still go through the existing execution confirmation path.
 */
router.post(
  '/xroga-connect/action-search',
  async (
    req: AuthRequest,
    res,
  ) => {
    const schema = z.object({
      query: z.string().trim().min(1),
      sessionId: z
        .string()
        .trim()
        .regex(/^trs_[A-Za-z0-9_-]+$/)
        .optional(),
    });

    const parsed = schema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.flatten(),
      });
      return;
    }

    try {
      const result = await searchComposioActionTools(
        req.userId!,
        parsed.data,requireTenantContext(req.tenantContext)
      );

      res.json({
        ok: true,
        ...result,
        tools: result.tools.filter(
          (tool) =>
            canUserAccessComposioToolkit(req.userId!, tool.toolkit) &&
            canUserAccessComposioToolSlug(req.userId!, tool.slug),
        ),
        toolkits: result.toolkits.filter((toolkit) =>
          canUserAccessComposioToolkit(req.userId!, toolkit.toolkit),
        ),
        ...(result.skill
          ? {
              skill: {
                ...result.skill,
                primaryToolSlugs: result.skill.primaryToolSlugs.filter((slug) =>
                  canUserAccessComposioToolSlug(req.userId!, slug),
                ),
                relatedToolSlugs: result.skill.relatedToolSlugs.filter((slug) =>
                  canUserAccessComposioToolSlug(req.userId!, slug),
                ),
              },
            }
          : {}),
      });
    } catch (error) {
      sendComposioError(res, error);
    }
  },
);

/**
 * List real toolkit metadata from the current Xroga Connect session.
 *
 * Connected-only mode powers the Connected management view without guessing
 * connection state from whichever providers happened to match a search query.
 */
router.post(
  '/xroga-connect/toolkits',
  async (
    req: AuthRequest,
    res,
  ) => {
    const schema = z.object({
      sessionId: z
        .string()
        .trim()
        .regex(/^trs_[A-Za-z0-9_-]+$/),
      connectedOnly: z.boolean().optional().default(false),
      includeLapsed: z.boolean().optional(),
      toolkits: z
        .array(
          z
            .string()
            .trim()
            .min(2)
            .max(80)
            .regex(/^[A-Za-z0-9_-]+$/),
        )
        .max(100)
        .optional(),
    });

    const parsed = schema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.flatten(),
      });
      return;
    }

    try {
      const input = {
        sessionId: parsed.data.sessionId,
        ...(parsed.data.toolkits
          ? { toolkits: parsed.data.toolkits }
          : {}),
      };

      const toolkits = parsed.data.connectedOnly
        ? await listConnectedComposioToolkits(req.userId!, input,requireTenantContext(req.tenantContext))
        : await listComposioToolkits(req.userId!, input,requireTenantContext(req.tenantContext));
      // An app whose connection stopped working is shown with a way to connect it again; not knowing never hides the others.
      if (parsed.data.includeLapsed) toolkits.push(...await listLapsedComposioToolkits(toolkits, requireTenantContext(req.tenantContext)).catch(() => []));

      res.json({
        ok: true,
        toolkits: toolkits.filter((toolkit) =>
          canUserAccessComposioToolkit(req.userId!, toolkit.toolkit),
        ),
      });
    } catch (error) {
      sendComposioError(res, error);
    }
  },
);

/**
 * User-scoped Custom MCP servers.
 *
 * The upstream project catalogue is shared, so every Xroga-created custom
 * toolkit is namespaced by the authenticated user before it is registered.
 */
router.get(
  '/xroga-connect/custom-mcp',
  async (
    req: AuthRequest,
    res,
  ) => {
    try {
      const items = await listUserCustomMcpToolkits(req.userId!,requireTenantContext(req.tenantContext));

      res.json({
        ok: true,
        items,
      });
    } catch (error) {
      sendComposioError(res, error);
    }
  },
);

router.post(
  '/xroga-connect/custom-mcp',
  async (
    req: AuthRequest,
    res,
  ) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(80),
      serverUrl: z.string().trim().url().max(1000),
      authMode: z.enum(['none', 'api_key', 'dcr_oauth']),
      headerName: z.string().trim().min(1).max(80).optional(),
      headerPrefix: z.string().max(80).optional(),
      discoveryUrl: z.string().trim().url().max(1000).optional(),
    });

    const parsed = schema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.flatten(),
      });
      return;
    }

    try {
      const result = await createUserCustomMcpToolkit(
        req.userId!,
        parsed.data,requireTenantContext(req.tenantContext)
      );

      res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      sendComposioError(res, error);
    }
  },
);

router.post(
  '/xroga-connect/custom-mcp/:toolkit/sync',
  async (
    req: AuthRequest,
    res,
  ) => {
    const schema = z.object({
      toolkit: z
        .string()
        .trim()
        .min(2)
        .max(120)
        .regex(/^[A-Za-z0-9_-]+$/),
      connectedAccountId: z
        .string()
        .trim()
        .min(3)
        .max(200)
        .optional(),
    });

    const parsed = schema.safeParse({
      toolkit: req.params.toolkit,
      connectedAccountId: req.body?.connectedAccountId,
    });

    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.flatten(),
      });
      return;
    }

    try {
      const result = await syncUserCustomMcpToolkit(
        req.userId!,
        {
          toolkit: parsed.data.toolkit,
          ...(parsed.data.connectedAccountId
            ? { connectedAccountId: parsed.data.connectedAccountId }
            : {}),
        },requireTenantContext(req.tenantContext)
      );

      res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      sendComposioError(res, error);
    }
  },
);

/** Finds a server by the name of the service, so nobody has to know its address. Only the typed words are sent, to the official registry. */
router.get('/xroga-connect/custom-mcp-directory', async (req: AuthRequest, res) => {
  const query = z.string().trim().min(2).max(100).safeParse(req.query.q);
  if (!query.success) { res.status(400).json({ ok: false, error: 'Type the name of a service.' }); return; }
  const { findMcpServers } = await import('../ai/directories.js');
  res.json({ ok: true, servers: await findMcpServers(query.data, fetch, 8) });
});

/** How the chosen server lets people in, asked of its public addresses with no account and nothing about the person. */
router.post('/xroga-connect/custom-mcp-directory/access', async (req: AuthRequest, res) => {
  const chosen = z.object({
    url: z.string().url().max(1000),
    headers: z.array(z.object({ name: z.string().regex(/^[A-Za-z0-9-]{1,80}$/), prefix: z.string().max(80), required: z.boolean() })).max(10).optional(),
  }).strict().safeParse(req.body);
  if (!chosen.success) { res.status(400).json({ ok: false, error: 'This server address is not valid.' }); return; }
  try {
    const [{ mcpAccess }, { boundedPublicGet }] = await Promise.all([import('../ai/directories.js'), import('../security/egress/urlPolicy.js')]);
    res.json({ ok: true, access: await mcpAccess(chosen.data, async (address) => JSON.parse((await boundedPublicGet(address, { maxBytes: 200_000, timeoutMs: 6_000, maxRedirects: 2 })).bytes.toString('utf8')) as unknown) });
  } catch { res.status(400).json({ ok: false, error: 'This server address is not valid.' }); }
});

/**
 * Custom APIs the person connects with their own key (RFC-005, flag XROGA_CUSTOM_API). Only safe fields come back: never the key,
 * its ciphertext or the full address with any secret. Every row is read and written for the verified owner only.
 */
router.get('/custom-api', async (req: AuthRequest, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json({ ok: true, enabled: customApiEnabled(), items: await listCustomApis(requireTenantContext(req.tenantContext)) });
  } catch (error) {
    sendComposioError(res, error);
  }
});

// Reading a description costs server time, so one person connects at most 10 APIs in 10 minutes.
const CUSTOM_API_CONNECTS = new Map<string, { count: number; resetsAt: number }>();
const CUSTOM_API_CONNECT_LIMIT = 10, CUSTOM_API_CONNECT_WINDOW_MS = 10 * 60_000;
export function customApiConnectAllowed(userId: string, now = Date.now()): boolean {
  for (const [key, bucket] of CUSTOM_API_CONNECTS) if (bucket.resetsAt <= now) CUSTOM_API_CONNECTS.delete(key);
  const bucket = CUSTOM_API_CONNECTS.get(userId) ?? { count: 0, resetsAt: now + CUSTOM_API_CONNECT_WINDOW_MS };
  bucket.count += 1;
  CUSTOM_API_CONNECTS.set(userId, bucket);
  return bucket.count <= CUSTOM_API_CONNECT_LIMIT;
}

router.post('/custom-api', async (req: AuthRequest, res) => {
  let connector: string;
  try { connector = requireTenantContext(req.tenantContext).userId; } catch (error) { sendComposioError(res, error); return; }
  if (!customApiConnectAllowed(connector)) {
    res.status(429).json({ ok: false, error: 'Too many connect attempts. Please wait a few minutes and try again.', code: 'CUSTOM_API_RATE_LIMITED' });
    return;
  }
  const parsed = z.object({
    name: z.string().trim().min(1).max(60),
    baseUrl: z.string().trim().max(500).default(''),
    specText: z.string().max(10 * 1024 * 1024).optional(),
    specUrl: z.string().trim().max(1000).optional(),
    authStyle: z.enum(CUSTOM_API_AUTH_STYLES),
    authName: z.string().trim().max(60).optional(),
    apiKey: z.string().max(8000).optional(),
    moreKeys: z.string().max(8000).optional(),
    tokenUrl: z.string().trim().max(1000).optional(),
    clientId: z.string().trim().max(500).optional(),
    scope: z.string().trim().max(1000).optional(),
    signIn: z.object({
      ...Object.fromEntries((['username', 'fields', 'tokenHeader', 'keyId', 'claims', 'region', 'service', 'sessionToken', 'token', 'tokenSecret', 'realm', 'method', 'text', 'kind', 'form', 'lines', 'authorizeUrl', 'imapServer', 'smtpServer'] as const)
        .map(name => [name, z.string().max(4000).optional()])),
      secretInBase64: z.boolean().optional(),
    }).strict().optional(),
    dailyCallLimit: z.number().int().positive().optional(),
  }).strict().safeParse(req.body ?? {});
  // The parse error never echoes the submitted values (the key is one of them).
  if (!parsed.success) { res.status(400).json({ ok: false, error: 'Some details are missing or too long.', code: 'CUSTOM_API_INPUT_INVALID' }); return; }
  try {
    res.set('Cache-Control', 'no-store');
    res.json({ ok: true, api: await registerCustomApi(requireTenantContext(req.tenantContext), parsed.data) });
  } catch (error) {
    sendComposioError(res, error);
  }
});

/** The person comes back from the sign-in page of their API. The state is checked against the owner's own connection. */
router.post('/custom-api/sign-in', async (req: AuthRequest, res) => {
  const parsed = z.object({ state: z.string().min(20).max(200), code: z.string().min(1).max(4000), issuer: z.string().max(1000).optional() }).strict().safeParse(req.body ?? {});
  if (!parsed.success) { res.status(400).json({ ok: false, error: 'This sign-in is not complete. Start it again from the Plugins page.', code: 'CUSTOM_API_INPUT_INVALID' }); return; }
  try {
    res.set('Cache-Control', 'no-store');
    res.json({ ok: true, api: await finishCustomApiSignIn(requireTenantContext(req.tenantContext), parsed.data) });
  } catch (error) {
    sendComposioError(res, error);
  }
});

router.post('/custom-api/:id/sign-in', async (req: AuthRequest, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json({ ok: true, ...await startCustomApiSignIn(requireTenantContext(req.tenantContext), String(req.params.id ?? '')) });
  } catch (error) {
    sendComposioError(res, error);
  }
});

router.delete('/custom-api/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id ?? '');
  if (!/^\d{10}$/.test(id)) { res.status(404).json({ ok: false, error: 'That API was not found.', code: 'CUSTOM_API_NOT_FOUND' }); return; }
  try {
    const removed = await removeCustomApi(requireTenantContext(req.tenantContext), id);
    if (!removed) { res.status(404).json({ ok: false, error: 'That API was not found.', code: 'CUSTOM_API_NOT_FOUND' }); return; }
    res.json({ ok: true });
  } catch (error) {
    sendComposioError(res, error);
  }
});

/** Custom MCP tool pins (RFC-CUSTOM-MCP-EXECUTION, stage 1). Pinning only prepares the exact review; the pin is written after the owner confirms it. */
router.post('/xroga-connect/custom-mcp/:toolkit/pin', async (req: AuthRequest, res) => {
  const parsed = z.object({
    toolkit: z.string().trim().min(2).max(120).regex(/^[A-Za-z0-9_-]+$/),
    toolSlug: z.string().trim().min(3).max(200).regex(/^[A-Za-z0-9_-]+$/).optional(),
    toolSlugs: z.array(z.string().trim().min(3).max(200).regex(/^[A-Za-z0-9_-]+$/)).min(1).max(60).optional(),
  }).strict().safeParse({ toolkit: req.params.toolkit, toolSlug: req.body?.toolSlug, toolSlugs: req.body?.toolSlugs });
  if (!parsed.success) { res.status(400).json({ ok: false, error: parsed.error.flatten() }); return; }
  try {
    const result = await pinUserCustomMcpTool(req.userId!, parsed.data, requireTenantContext(req.tenantContext));
    res.json({ ok: true, ...result });
  } catch (error) {
    sendComposioError(res, error);
  }
});

router.get('/xroga-connect/custom-mcp/pins', async (req: AuthRequest, res) => {
  try {
    const context = requireTenantContext(req.tenantContext);
    const pins = await supabaseCustomMcpPinStore(context).listActive(req.userId!);
    res.set('Cache-Control', 'no-store');
    res.json({ ok: true, enabled: customMcpExecutionEnabled(), pins: pins.map(pin => ({ toolkit: pin.toolkit, toolSlug: pin.toolSlug, riskClass: pin.riskClass, serverUrl: pin.serverUrl })) });
  } catch (error) {
    sendComposioError(res, error);
  }
});

router.delete('/xroga-connect/custom-mcp/:toolkit/pin/:toolSlug', async (req: AuthRequest, res) => {
  const parsed = z.object({
    toolkit: z.string().trim().min(2).max(120).regex(/^[A-Za-z0-9_-]+$/),
    toolSlug: z.string().trim().min(3).max(200).regex(/^[A-Za-z0-9_-]+$/),
  }).safeParse(req.params);
  if (!parsed.success) { res.status(400).json({ ok: false, error: parsed.error.flatten() }); return; }
  try {
    const context = requireTenantContext(req.tenantContext);
    await supabaseCustomMcpPinStore(context).revoke(req.userId!, parsed.data.toolkit, parsed.data.toolSlug, 'revoked by owner');
    res.json({ ok: true });
  } catch (error) {
    sendComposioError(res, error);
  }
});

router.delete(
  '/xroga-connect/custom-mcp/:toolkit',
  async (
    req: AuthRequest,
    res,
  ) => {
    const schema = z.object({
      toolkit: z
        .string()
        .trim()
        .min(2)
        .max(120)
        .regex(/^[A-Za-z0-9_-]+$/),
    });

    const parsed = schema.safeParse({
      toolkit: req.params.toolkit,
    });

    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.flatten(),
      });
      return;
    }

    try {
      const result = await deleteUserCustomMcpToolkit(
        req.userId!,
        parsed.data.toolkit,requireTenantContext(req.tenantContext)
      );

      res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      sendComposioError(res, error);
    }
  },
);

/**
 * Create a Composio-managed
 * OAuth/authentication link.
 */
router.post(
  '/xroga-connect/link',
  async (
    req: AuthRequest,
    res,
  ) => {
    const schema =
      z.object({
        sessionId: z
          .string()
          .trim()
          .regex(
            /^trs_[A-Za-z0-9_-]+$/,
          ),

        toolkit: z
          .string()
          .trim()
          .min(2)
          .max(80)
          .regex(
            /^[A-Za-z0-9_-]+$/,
          ),
      });

    const parsed =
      schema.safeParse(
        req.body,
      );

    if (!parsed.success) {
      res.status(400).json({
        ok: false,

        error:
          parsed.error.flatten(),
      });

      return;
    }

    if (!canUserAccessComposioToolkit(req.userId!, parsed.data.toolkit)) {
      res.status(404).json({
        ok: false,
        error: 'Plugin not found.',
      });
      return;
    }

    const frontendUrl =
      process.env
        .FRONTEND_URL
        ?.trim() ||
      'https://xroga.com';

    const callbackUrl =
      `${frontendUrl.replace(
        /\/$/,
        '',
      )}/dashboard/integrations/connect/callback`;

    try {
      const result =
        await createComposioConnectionLink(
          req.userId!,
          {
            sessionId:
              parsed.data
                .sessionId,

            toolkit:
              parsed.data
                .toolkit,

            callbackUrl,
          },requireTenantContext(req.tenantContext)
        );

      res.json({
        ok: true,

        ...result,
      });
    } catch (error) {
      sendComposioError(
        res,
        error,
      );
    }
  },
);

const reconnectToolkit=z.string().trim().min(2).max(80).regex(/^[A-Za-z0-9_-]+$/);

/** Sign in again to an app that is already connected, for example with another account. */
router.post('/xroga-connect/reconnect', async (req: AuthRequest, res) => {
  const parsed=z.object({toolkit:reconnectToolkit}).safeParse(req.body);
  if(!parsed.success){res.status(400).json({ok:false,error:parsed.error.flatten()});return;}
  if(!canUserAccessComposioToolkit(req.userId!,parsed.data.toolkit)){res.status(404).json({ok:false,error:'Plugin not found.'});return;}
  const frontendUrl=process.env.FRONTEND_URL?.trim()||'https://xroga.com';
  try{
    const result=await startComposioReconnect(req.userId!,{toolkit:parsed.data.toolkit,callbackUrl:`${frontendUrl.replace(/\/$/,'')}/dashboard/integrations/connect/callback`},requireTenantContext(req.tenantContext));
    res.json({ok:true,...result});
  }catch(error){sendComposioError(res,error);}
});

/** After the new sign-in, switch off the replaced account(s) of that app. */
router.post('/xroga-connect/reconnect/finish', async (req: AuthRequest, res) => {
  const parsed=z.object({toolkit:reconnectToolkit,connectedAccountId:z.string().trim().regex(/^ca_[A-Za-z0-9_-]{4,80}$/)}).safeParse(req.body);
  if(!parsed.success){res.status(400).json({ok:false,error:parsed.error.flatten()});return;}
  try{
    const result=await finishComposioReconnect(req.userId!,parsed.data,requireTenantContext(req.tenantContext));
    res.json({ok:true,...result});
  }catch(error){sendComposioError(res,error);}
});

/**
 * Execute ONLY a tool that
 * survives the read-only session
 * policy and re-discovery check.
 */
router.post(
  '/xroga-connect/execute',
  async (
    req: AuthRequest,
    res,
  ) => {
    const schema =
      z.object({
        sessionId: z
          .string()
          .trim()
          .regex(
            /^trs_[A-Za-z0-9_-]+$/,
          ),

        useCase: z
          .string()
          .trim()
          .min(1),

        toolSlug: z
          .string()
          .trim()
          .min(3)
          .max(200)
          .regex(
            /^[A-Za-z0-9_-]+$/,
          ),

        arguments: z
          .record(
            z.string(),
            z.unknown(),
          )
          .default({}),
      });

    const parsed =
      schema.safeParse(
        req.body,
      );

    if (!parsed.success) {
      res.status(400).json({
        ok: false,

        error:
          parsed.error.flatten(),
      });

      return;
    }

    try {
      const result =
        await executeComposioReadTool(
          req.userId!,
          {...parsed.data,tenantContext:requireTenantContext(req.tenantContext)},
        );

      res.json({
        ok: true,

        result,
      });
    } catch (error) {
      sendComposioError(
        res,
        error,
      );
    }
  },
);

/**
 * Live-AI proxy stays retired —
 * keys belong to the user's product
 * on Vercel, not Xroga chat.
 */
router.use(
  '/live-ai',
  (_req, res) =>
    retiredJson(res),
);

router.use(
  '/search',
  (_req, res) =>
    retiredJson(res),
);

export default router;
