import './runtime/installSafeLogging.js';
import './loadPlatformEnvironment.js';
import 'dotenv/config';
import { hopTrace } from './lib/hopTrace.js';
import { createServer } from 'http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { authMiddleware } from './middleware/auth.js';
import swarmRouter from './routes/swarm.js';
import {googleBackgroundSelected} from './workers/googleSwarmQueue.js';
import {googleDispatchConfiguration} from './workers/googleDispatch.js';
import {canonicalDispatchHandler} from './workers/googleDispatchHandler.js';
import chatRouter from './routes/chat.js';
import projectsRouter from './routes/projects.js';
import terminalSessionsRouter from './routes/terminalSessions.js';
import messageSharesRouter from './routes/messageShares.js';
import profileRouter from './routes/profile.js';
import userMemoryRouter from './routes/userMemory.js';
import workLeasesRouter from './routes/workLeases.js';
import showcaseRouter from './routes/showcase.js';
import debugRouter from './routes/debug.js';
import wellbeingRouter from './routes/wellbeing.js';
import githubRouter from './routes/github.js';
import existingSourceRouter from './routes/existingSource.js';
import vercelRouter from './routes/vercel.js';
import integrationsRouter from './routes/integrations.js';
import supabaseOAuthRouter from './routes/supabaseOAuth.js';
import publishRouter from './routes/publish.js';
import notificationsRouter from './routes/notifications.js';
import teamsRouter from './routes/teams.js';
import billingRouter from './routes/billing.js';
import billingWebhookRouter from './routes/billingWebhook.js';
import simpleChatRouter from './routes/simpleChat.js';
import v1Router from './routes/v1.js';
import phase1Router from './routes/phase1.js';
import nativeOpenUiEvaluationRouter from './routes/nativeOpenUiEvaluation.js';
import browserBuilderRouter from './routes/browserBuilder.js';
import buildRunsRouter from './routes/buildRuns.js';
import computerRouter from './routes/computer.js';
import guestChatRouter from './routes/guestChat.js';
import phase1BusinessPreflightRouter from './routes/phase1BusinessPreflight.js';
import phase1ChatProgressRouter from './routes/phase1ChatProgress.js';
import phase1HiddenKeysRouter from './routes/phase1HiddenKeys.js';
import businessAutomationsRouter from './routes/businessAutomations.js';
import scheduledTasksRouter from './routes/scheduledTasks.js';
import appFilesRouter from './routes/appFiles.js';
import businessAutomationWebhookRouter from './routes/businessAutomationWebhook.js';
import businessAutomationSchedulerRouter from './routes/businessAutomationScheduler.js';
import { createWorkforceRouter } from './routes/workforce.js';
import { workforce, workforceOn } from './services/workforce/production.js';
import storageReconcileRouter from './routes/storageReconcileScheduler.js';
import browserRunInternalRouter from './routes/browserRunInternal.js';
import { startBusinessAutomationScheduler } from './services/integrations/businessAutomations.js';
import { AWAKE_PATH, stayAwake } from './lib/stayAwake.js';
import dashboardRouter from './routes/dashboard.js';
import tasksRouter from './routes/tasks.js';
import referralsRouter from './routes/referrals.js';
import communityRouter from './routes/community.js';
import tokenDistributionRouter from './routes/tokenDistribution.js';
import marketplaceRouter from './routes/marketplace.js';
import influencerRouter from './routes/influencer.js';
import analyticsRouter from './routes/analytics.js';
import adminRouter from './routes/admin.js';
import { metricsMiddleware, getMetricsText } from './middleware/metricsMiddleware.js';
import { startMemoryReport } from './lib/memoryReport.js';
import { getSupabaseCounterText } from './lib/supabaseCallCounters.js';
import { phase1AuthMiddleware } from './middleware/phase1Auth.js';
import mediaRouter from './routes/media.js';
import driveRouter from './routes/drive.js';
import browserRunsRouter from './routes/browserRuns.js';
import localBrowserRouter from './routes/localBrowser.js';
import { browserDeviceExtension, createBrowserDeviceRouter, createLocalBrowserAuth } from './routes/localBrowserDevice.js';
import builderRouter from './routes/builder.js';
import { resolveStorageConfig } from './storage/runtime.js';
import capabilitiesRouter from './routes/capabilities.js';
import { adminMiddleware } from './middleware/admin.js';
import {
  activeRunIds,
  currentRunWorkerId,
} from './ai/runStore.js';
import { failInFlightRuns, reconcileOrphanedRuns } from './ai/runReconciler.js';
import { decideStartup, startupReconciliationAllowed } from './runtime/startupPolicy.js';
import { apiProbes, runReadiness } from './runtime/readiness.js';
import { probeDatabaseTls } from './storage/databaseTls.js';
import { hydrateProviderHealth } from './ai/providerRuntime.js';
import { modelKeyStatus, modelTransportStatus } from './ai/openaiCompat.js';
import { publicHealthPayload } from './lib/safeHealth.js';
import operationsRouter from './routes/operations.js';
import growthRouter from './routes/growth.js';
import { probeDatabaseReadiness } from './security/serviceRoleGuard.js';
import {
  configureRemoteSandboxProvider,
  configureFlyMachineSandboxProvider,
} from './sandbox/sandboxRuntime.js';
import projectRuntimeRouter from './routes/projectRuntime.js';
import deliveryRouter from './routes/delivery.js';
import voiceRouter from './routes/voice.js';
import { initializeCredentialVaultForServer, credentialVaultReadinessMiddleware } from './services/integrations/credentialVaultStartup.js';
import {
  attachRuntimePreviewWebSocketGateway,
  runtimePreviewGateway,
} from './middleware/runtimePreviewGateway.js';

// No HTTP/WebSocket admission or worker startup before managed custody readiness.
// Missing/denied/expired workload identity stops startup without a crypto fallback.
const credentialVaultReadiness = await initializeCredentialVaultForServer();
const app = express();

/*
 * Preview hosts bypass ordinary API middleware.
 *
 * The gateway validates the signed Preview hostname and proxies only
 * to the exact private runtime Machine represented by that grant.
 */
app.post(AWAKE_PATH, stayAwake.answer);
app.use(stayAwake.watch);
app.use(runtimePreviewGateway);

const port = Number(process.env.PORT) || 8080;

app.use(metricsMiddleware);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);
// Never record signed capability/OAuth/query credentials in request URLs.
morgan.token('safe-path',req=>req.url?.split('?')[0]??'/');
app.use(morgan(':method :safe-path :status :response-time ms'));

const allowedOrigins = [
  process.env.FRONTEND_URL,
  'http://localhost:3000',
  'https://xroga.com',
  'https://www.xroga.com',
  'https://xrogaaicom.vercel.app',
  'https://xroga-api.fly.dev',
].filter(Boolean) as string[];

function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  if (allowedOrigins.includes(origin)) return true;
  if (/\.vercel\.app$/i.test(origin)) return true;
  if (/^https:\/\/([a-z0-9-]+\.)*xroga\.com$/i.test(origin)) return true;
  return false;
}

const corsOptions: cors.CorsOptions = {
  origin(origin, callback) {
    if (isAllowedOrigin(origin)) {
      callback(null, origin ?? true);
    } else {
      console.warn('[CORS] Blocked origin:', origin);
      callback(null, false);
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  // X-Xroga-Turn names one chat turn so a dropped stream can rejoin it and Stop can end it (routes/phase1ChatProgress.ts).
  allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'X-Xroga-Language', 'X-Xroga-Trace', 'X-Xroga-Turn'],
  exposedHeaders: ['X-Xroga-Trace'],
};

app.use(cors((req, done) => {
  const extensionId = browserDeviceExtension();
  const origin = req.headers.origin;
  if (extensionId && origin === 'chrome-extension://' + extensionId && /^\/api\/browser\/local(?:\/|$)/.test(req.url)) {
    return done(null, { ...corsOptions, origin, credentials: false });
  }
  done(null, corsOptions);
}));

// Whop Standard Webhooks signatures cover the untouched raw body.
app.use('/api/billing/webhook', billingWebhookRouter);
app.use('/api/integrations/composio/webhook', businessAutomationWebhookRouter);
app.use('/internal/business-automations', businessAutomationSchedulerRouter);
app.use('/internal/storage', storageReconcileRouter);
app.use('/internal/browser', express.json({ limit: '4kb' }), browserRunInternalRouter);

// Guest preview is deliberately much smaller than authenticated upload/build
// requests. Parse it first with a strict body ceiling so an anonymous caller never
// reaches the general 10 MB JSON allowance.
app.use('/api/guest', express.json({ limit: '32kb' }), guestChatRouter);

if(googleBackgroundSelected()){
  app.post('/internal/canonical-dispatch',express.json({limit:'1kb'}),canonicalDispatchHandler(googleDispatchConfiguration()));
}
// A message may carry up to 25 attached pictures.
app.use('/api/phase1', express.json({ limit: '24mb' }));
// A build can be given a whole screen recording: its index and up to 24 contact sheets, as the chat is.
app.use('/api/browser-builder', express.json({ limit: '24mb' }));
// A step on the person's computer carries its history and the pictures looked at; refused as too large, the whole task would end.
app.use('/api/computer', express.json({ limit: '24mb' }));
// Documents attached in the browser extension can be up to 25 MB (base64 in JSON). The larger body limit applies to that one route and only
// to a request that carries a device bearer token in the expected shape; the token itself is verified by the route's own auth afterwards.
const documentsAuth = createLocalBrowserAuth();
app.use('/api/browser/local/documents', (req, res, next) => {
  if (req.method !== 'POST') return next();
  if (!/^Bearer xroga_browser_[A-Za-z0-9_-]{43}$/.test(String(req.headers.authorization ?? ''))) return res.status(401).json({ error: 'BROWSER_DEVICE_AUTH_REQUIRED' });
  // The device token is verified BEFORE the large body is read, so an unauthenticated caller cannot make the server parse 36 MB.
  return documentsAuth(req, res, (error?: unknown) => (error ? next(error) : express.json({ limit: '36mb' })(req, res, next)));
});
// A pasted API description may be up to 10 MiB (RFC-005); this one route gets room for it plus the other fields.
app.use('/api/integrations/custom-api', express.json({ limit: '12mb' }));
app.use(express.json({ limit: '10mb' }));

app.get('/', (_req, res) => {
  res.json({
    ...publicHealthPayload(),
    message: 'Xroga API is running with capability-routed build and verification services.',
    docs: {
      health: '/health',
      chat: '/api/phase1/chat',
      build: '/api/swarm/execute',
      github: '/api/github',
      capabilities: '/api/capabilities',
      billing: '/api/billing',
    },
  });
});

app.use(
  '/api/project-runtime',
  authMiddleware,
  projectRuntimeRouter,
);

app.use(
  '/api/delivery',
  authMiddleware,
  deliveryRouter,
);

app.get('/health', (_req, res) => {
  res.json(publicHealthPayload());
});

app.get('/ready', credentialVaultReadinessMiddleware(credentialVaultReadiness), async (_req, res) => {
  const result = await runReadiness(apiProbes(process.env, { database: probeDatabaseReadiness, databaseTls: probeDatabaseTls }));
  if (result.ready) {
    const health = publicHealthPayload();
    res.json({ status: 'ready', service: 'xroga-api', release: health.release, checks: result.checks, timestamp: new Date().toISOString() });
    return;
  }
  const failing = result.checks.find(check => check.status === 'fail');
  res.status(503).json({ status: 'not_ready', reason: failing?.reason ?? 'not_ready' });
});

app.get('/api/health', (_req, res) => {
  res.json(publicHealthPayload());
});

app.get('/api/config', (_req, res) => {
  res.json({
    frontendUrl: process.env.FRONTEND_URL ?? 'https://xroga.com',
    orchestration: 'capability-routed',
    execution: 'build-and-verify',
    capabilities: ['chat', 'build', 'github', 'deployment'],
  });
});

app.use('/chat', simpleChatRouter);

app.use('/api/swarm', authMiddleware, swarmRouter);
app.use('/api/v1', authMiddleware, v1Router);
if (workforceOn()) app.use('/api/workforce', authMiddleware, createWorkforceRouter(workforce));
app.use(
  '/api/phase1',
  phase1AuthMiddleware,
  phase1HiddenKeysRouter,
  phase1ChatProgressRouter,
  phase1BusinessPreflightRouter,
  businessAutomationsRouter,
  scheduledTasksRouter,
  phase1Router,
);
app.use('/api/native-openui', nativeOpenUiEvaluationRouter);
app.use('/api/browser-builder', browserBuilderRouter);
app.use('/api/build-runs', buildRunsRouter);
app.use('/api/computer', computerRouter);
app.use('/api/dashboard', authMiddleware, dashboardRouter);
app.use('/api/tasks', authMiddleware, tasksRouter);
app.use('/api/referrals', authMiddleware, referralsRouter);
app.use('/api/community', communityRouter);
// Read access is token-scoped; create/revoke apply auth inside the router.
app.use('/api/message-shares', messageSharesRouter);
// A file a connected app gave back: the random address is the permission, and it lives a few minutes.
app.use('/api/app-files', appFilesRouter);
// Team invitations: auth required; permissions are enforced in service-only SQL functions.
app.use('/api/teams', authMiddleware, teamsRouter);
app.use('/api/token-distribution', authMiddleware, tokenDistributionRouter);
app.use('/api/marketplace', authMiddleware, marketplaceRouter);
app.use('/api/influencer', authMiddleware, influencerRouter);
app.use('/api/analytics', authMiddleware, analyticsRouter);
app.use('/api/admin', authMiddleware, adminMiddleware, adminRouter);
// Operations routes enforce tenant membership and action-specific permissions in
// the service layer; hiding controls or requiring global admin is not security.
app.use('/api/operations', authMiddleware, operationsRouter);
app.use('/api/growth', authMiddleware, growthRouter);
app.get('/metrics', authMiddleware, adminMiddleware, (_req, res) => {
  res.setHeader('Content-Type', 'text/plain; version=0.0.4');
  res.send(`${getMetricsText()}${getSupabaseCounterText()}`);
});
app.use('/api/voice', authMiddleware, voiceRouter);
app.use('/api/chat', authMiddleware, chatRouter);
app.use('/api/projects', authMiddleware, projectsRouter);
app.use('/api/terminal-sessions', authMiddleware, terminalSessionsRouter);
app.use('/api/profile', authMiddleware, profileRouter);
app.use('/api/memory', authMiddleware, userMemoryRouter);
app.use('/api/work', authMiddleware, workLeasesRouter);
// Showcase template export writes to a user's repository, so it is auth-gated.
app.use('/api/showcase', authMiddleware, showcaseRouter);
app.use('/api/media', authMiddleware, mediaRouter);
app.use('/api/drive', authMiddleware, driveRouter);
app.use('/api/browser/runs', authMiddleware, browserRunsRouter);
app.use('/api/browser/local/device', createBrowserDeviceRouter());
app.use('/api/browser/local', hopTrace(), createLocalBrowserAuth(), localBrowserRouter);
app.use('/api/builder', authMiddleware, builderRouter);
app.use('/api/capabilities', authMiddleware, capabilitiesRouter);
app.use('/api/debug', authMiddleware, debugRouter);
app.use('/api/wellbeing', authMiddleware, wellbeingRouter);
app.use('/api/github', authMiddleware, githubRouter);
app.use('/api/existing-source', authMiddleware, existingSourceRouter);
app.use('/api/vercel', authMiddleware, vercelRouter);
app.use('/api/integrations', authMiddleware, integrationsRouter);
app.use('/api/supabase', authMiddleware, supabaseOAuthRouter);
app.use('/api/publish', authMiddleware, publishRouter);
app.get('/auth/github', authMiddleware, (req, res, next) => {
  req.url = '/redirect';
  githubRouter(req, res, next);
});
app.use('/api/notifications', authMiddleware, notificationsRouter);
app.use('/api/billing', authMiddleware, billingRouter);

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  if (res.headersSent) return;

  const requestError = err as Error & { status?: number; type?: string };
  if (requestError.status === 413 || requestError.type === 'entity.too.large') {
    res.status(413).json({
      error: 'Request payload is too large.',
      code: 'REQUEST_TOO_LARGE',
    });
    return;
  }

  res.status(500).json({
    error: 'Internal server error',
    code: 'INTERNAL_ERROR',
  });
});

const server = createServer(app);
attachRuntimePreviewWebSocketGateway(
  server,
);

server.listen(port, '0.0.0.0', () => {
  if (process.env.XROGA_AUTOMATION_SCHEDULER_MODE !== 'cloud') {
    stopBusinessAutomationScheduler = startBusinessAutomationScheduler();
  }
  console.log(`Server running on port ${port}`);
  startMemoryReport();
  console.log(`Environment: ${process.env.NODE_ENV ?? 'development'}`);
  console.log('[AI] Converter→Builder online — DeepSeek@OpenRouter + Kimi/GLM/Grok official + Tavily');
  console.log('[AI] Keys:', JSON.stringify(modelKeyStatus()));
  console.log('[AI] Routes:', JSON.stringify(modelTransportStatus()));
  if (!process.env.SUPABASE_URL) {
    console.warn('WARNING: SUPABASE_URL is not set — authenticated routes will fail');
  }
  { // an invalid storage switch must be loud at boot; writes then fail closed (see storage/runtime.ts)
    const storageCfg = resolveStorageConfig();
    if (storageCfg.problems.length) console.error('[storage] INVALID CONFIGURATION:', storageCfg.problems.join('; '));
  }
  // Schema changes belong to the migration gate, never request/startup credentials.
  // Provider health survives this restart (§15). Without it a circuit opened against a
  // failing provider was forgotten on every deploy, and the model went straight back into
  // rotation — a breaker that resets exactly when a bad deploy lands protects nothing.
  //
  // An expired circuit is deliberately not restored, so a provider that recovered while the
  // process was down is available immediately rather than serving a second cooling period.
  void hydrateProviderHealth()
    .then((restored) => {
      if (restored) console.log(`[providerRuntime] Restored health for ${restored} model(s)`);
    })
    .catch((err) => {
      console.warn('[providerRuntime] Health hydration skipped:', (err as Error).message);
    });
  // Reconcile only stale durable worker leases. During a rolling deploy the outgoing
  // API may still own a long build, so a row being old and `running` is not enough.
  if (startupReconciliationAllowed(process.env)) {
    const startup = decideStartup(process.env);
    if (startup.duties.reconcileOrphanedRuns) {
      void reconcileOrphanedRuns().catch((err) => {
        console.warn('[runReconciler] Startup reconcile skipped:', (err as Error).message);
      });
    }
  }
  // Registers a hosted isolation worker only if an operator configured one. With no
  // XROGA_SANDBOX_WORKER_URL this does nothing and costs nothing: the container
  // providers are tried and, failing those, executable validation refuses rather than
  // running generated code on this host.
  const remoteSandbox = configureRemoteSandboxProvider();
  console.log(
    remoteSandbox
      ? `[sandbox] Remote isolation worker registered as "${remoteSandbox.name}" (probed before every use)`
      : '[sandbox] No remote isolation worker configured — container providers only',
  );
  // Same contract as above: inert without XROGA_SANDBOX_FLY_APP and _TOKEN. When both are
  // set, each execution gets a throwaway Fly microVM in an app that holds no secrets, so
  // there is no standing machine to pay for between builds.
  const flySandbox = configureFlyMachineSandboxProvider();
  console.log(
    flySandbox
      ? `[sandbox] Fly Machine sandbox registered as "${flySandbox.name}" (one disposable microVM per execution)`
      : '[sandbox] No Fly Machine sandbox configured',
  );
});

/**
 * Graceful shutdown.
 *
 * Fly sends SIGTERM on every deploy. Without this, in-flight builds died with the
 * process and their rows stayed `running` with no worker and no explanation — a
 * routine API deploy silently killed user builds. Now they end truthfully first.
 */
let shuttingDown = false;
let stopBusinessAutomationScheduler: (() => void) | null = null;
async function shutdown(signal: NodeJS.Signals) {
  if (shuttingDown) return;
  shuttingDown = true;
  stopBusinessAutomationScheduler?.();
  const active = activeRunIds();
  if (active.length) {
    console.warn(`[shutdown] ${signal}: failing ${active.length} in-flight run(s) before exit`);
    await failInFlightRuns(
      active,
      'deploy_interrupted',
      {
        workerId:
          currentRunWorkerId(),
      },
    ).catch((err) => {
      console.warn('[shutdown] could not fail in-flight runs:', (err as Error).message);
    });
  }
  server.close(() => process.exit(0));
  // The platform will kill us regardless; do not hang waiting on open sockets.
  setTimeout(() => process.exit(0), 5_000).unref();
}
process.on('SIGTERM', (signal) => void shutdown(signal));
process.on('SIGINT', (signal) => void shutdown(signal));

process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection:', reason);
});

export default app;
