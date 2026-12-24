import { Router, type Response as ExpressResponse } from 'express';
import { z } from 'zod';
import { getSupabaseAdmin } from '../config/supabase.js';
import type { AuthRequest } from '../middleware/auth.js';
import { requireTenantContext, requireResourceOwner, type TenantContext } from '../security/tenantContext.js';
import { getTenantSupabaseAdmin } from '../security/serviceRoleGuard.js';
import { createOAuthState, verifyOAuthState } from '../lib/oauthState.js';
import { defaultExistingSourceService } from './existingSource.js';
import { storePkceSession, consumePkceSession } from '../services/integrations/oauthPkceStore.js';
import {
  getGitHubToken,
  saveGitHubConnection,
  clearGitHubConnection,
  getGitHubStorageMeta,
  saveGitHubSettings,
} from '../services/integrations/githubAuth.js';

const router = Router();

const GITHUB_CLIENT_ID = process.env.GITHUB_CLIENT_ID ?? '';
const GITHUB_CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET ?? '';

const ALLOWED_CALLBACK_ORIGINS = [
  'https://xroga.com',
  'https://www.xroga.com',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

const CALLBACK_PATH = '/dashboard/integrations/github/callback';

function productionFrontendBase(): string {
  const raw = (process.env.FRONTEND_URL ?? '').replace(/\/$/, '');
  if (raw && !/\.vercel\.app$/i.test(raw)) return raw;
  return 'https://xroga.com';
}

/** Must match GitHub OAuth App → Authorization callback URL exactly */
export function getGitHubOAuthCallbackUrl(requested?: string): string {
  const explicit = process.env.GITHUB_OAUTH_CALLBACK_URL?.trim();
  if (explicit) return explicit.replace(/\/$/, '');

  if (requested && isAllowedCallbackUrl(requested)) {
    return requested.replace(/\/$/, '');
  }

  const base =
    process.env.NODE_ENV === 'production'
      ? productionFrontendBase()
      : (process.env.FRONTEND_URL ?? 'http://localhost:3000').replace(/\/$/, '');

  return `${base}${CALLBACK_PATH}`;
}

function isAllowedCallbackUrl(url: string): boolean {
  try {
    const u = new URL(url);
    const origin = u.origin;
    return (
      ALLOWED_CALLBACK_ORIGINS.includes(origin) &&
      u.pathname.replace(/\/$/, '') === CALLBACK_PATH
    );
  } catch {
    return false;
  }
}

class GitHubIdentityTransportDenied extends Error {
  readonly code='CAPABILITY_AUTH_REQUIRED';
  readonly retryable=false;
  constructor(){super('GitHub account access was denied by security policy.');}
}

type GitHubReadLease={token:string;assertCurrent:()=>Promise<void>};
async function getUserGitHubToken(req:AuthRequest):Promise<GitHubReadLease|null>{
  const context=requireTenantContext(req.tenantContext);requireResourceOwner(context,req.userId);
  let invalidated=false;
  const denied=()=>{invalidated=true;return new GitHubIdentityTransportDenied();};
  const read=async()=>{
    requireTenantContext(context);requireResourceOwner(context,req.userId);
    const {data,error}=await getTenantSupabaseAdmin(context).from('user_integrations').select('user_id,provider,access_token,credential_revision,metadata')
      .eq('user_id',context.userId).eq('provider','github').maybeSingle();
    if(error)throw denied();
    if(!data||!data.access_token||data.metadata?.revoked===true)return null;
    if(data.user_id!==context.userId||data.provider!=='github'
      ||typeof data.access_token!=='string'||!data.access_token.startsWith('vault:v3:')
      ||typeof data.credential_revision!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(data.credential_revision))throw denied();
    return JSON.stringify([data.access_token,data.credential_revision,data.metadata]);
  };
  const selected=await read();if(!selected)return null;
  const token=await getGitHubToken(context.userId);
  if(!token)return null;
  const assertCurrent=async()=>{if(invalidated||await read()!==selected)throw denied();};
  await assertCurrent();return{token,assertCurrent};
}

/** A refused stored credential must finish the HTTP request without attempting
 * provider lookup or exposing the credential. Missing connections stay distinct. */
async function gitHubTokenOrRespond(req:AuthRequest,res:ExpressResponse):Promise<GitHubReadLease|null|undefined>{
  try{return await getUserGitHubToken(req);}
  catch(error){
    if(!(error instanceof GitHubIdentityTransportDenied))throw error;
    res.status(503).json({connected:false,error:'GitHub account verification is unavailable.'});
    return undefined;
  }
}

/** Finite credential issuer/account reads only. No repository write, source
 * export, deployment or approval authority is granted by this transport. */
async function githubIdentityRequest(destination:string,init:RequestInit={}):Promise<Response>{
  const method=init.method??'GET';
  const allowed=method==='POST'&&destination==='https://github.com/login/oauth/access_token'
    ||method==='GET'&&(destination==='https://api.github.com/user'
      ||destination==='https://api.github.com/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator'
      ||/^https:\/\/api\.github\.com\/repos\/[A-Za-z0-9-]{1,39}\/[A-Za-z0-9_.-]{1,100}\/branches\?per_page=100$/.test(destination));
  if(!allowed||new URL(destination).href!==destination||init.body&&(typeof init.body!=='string'||Buffer.byteLength(init.body)>65536))throw new GitHubIdentityTransportDenied();
  const response=await fetch(destination,{...init,redirect:'manual',signal:AbortSignal.timeout(15000)});
  if(response.redirected||response.status>=300&&response.status<400||response.status===401||response.status===403){await response.body?.cancel().catch(()=>undefined);throw new GitHubIdentityTransportDenied();}
  if(!response.ok){await response.body?.cancel().catch(()=>undefined);return Response.json({error:'GitHub provider request failed'},{status:response.status});}
  const reader=response.body?.getReader(),chunks:Uint8Array[]=[];let bytes=0;
  try{if(reader)for(;;){const next=await reader.read();if(next.done)break;bytes+=next.value.length;if(bytes>2*1024*1024)throw new GitHubIdentityTransportDenied();chunks.push(next.value);}}
  finally{await reader?.cancel().catch(()=>undefined);reader?.releaseLock();}
  const body=Buffer.concat(chunks);try{JSON.parse(body.toString('utf8'));}catch{throw new GitHubIdentityTransportDenied();}
  return new Response(body,{status:response.status,headers:{'Content-Type':'application/json'}});
}

async function ghApi<T>(lease:GitHubReadLease,path:string):Promise<T> {
  await lease.assertCurrent();
  const res = await githubIdentityRequest(`https://api.github.com${path}`, {
    headers: {
      Authorization: `Bearer ${lease.token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  await lease.assertCurrent();
  if (!res.ok) {
    throw new Error(`GitHub API request failed (${res.status}).`);
  }
  const data=await res.json() as T;await lease.assertCurrent();return data;
}

async function buildGitHubAuthorizeUrl(context: TenantContext, redirectUri: string): Promise<string | null> {
  const { userId } = requireTenantContext(context);
  if (!GITHUB_CLIENT_ID) return null;
  if (!GITHUB_CLIENT_SECRET) return null;
  const state = createOAuthState(userId, GITHUB_CLIENT_SECRET);
  // GitHub's current flow uses a signed state, not a PKCE verifier. Reuse the
  // existing one-use server session with an explicit non-secret flow marker.
  await storePkceSession(context, 'github_oauth_pkce', {verifier:'github-signed-state',state,
    redirect_uri:redirectUri,created_at:new Date().toISOString()});
  return `https://github.com/login/oauth/authorize?client_id=${GITHUB_CLIENT_ID}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=repo,user:email&state=${state}`;
}

router.get('/oauth', async (req: AuthRequest, res) => {
  const requested = typeof req.query.redirect_uri === 'string' ? req.query.redirect_uri : undefined;
  const redirectUri = getGitHubOAuthCallbackUrl(requested);
  let url: string | null;
  try { url = await buildGitHubAuthorizeUrl(req.tenantContext!, redirectUri); }
  catch { res.status(503).json({error:'GitHub authorization could not be started. Retry shortly.'});return; }
  if (!url) {
    res.status(503).json({ error: 'GitHub OAuth not configured' });
    return;
  }
  res.json({ url, redirectUri });
});

/** Shows exact callback URL — use this to configure GitHub OAuth App */
router.get('/oauth-config', (_req: AuthRequest, res) => {
  const redirectUri = getGitHubOAuthCallbackUrl();
  res.json({
    redirectUri,
    frontendUrl: process.env.FRONTEND_URL ?? null,
    githubOAuthCallbackUrl: process.env.GITHUB_OAUTH_CALLBACK_URL ?? null,
    clientIdConfigured: Boolean(GITHUB_CLIENT_ID),
    allowedOrigins: ALLOWED_CALLBACK_ORIGINS,
    hint: 'GitHub OAuth App → Authorization callback URL must match redirectUri exactly.',
  });
});

/** GET /auth/github — redirect straight to GitHub OAuth (alias mount) */
router.get('/redirect', async (req: AuthRequest, res) => {
  const requested = typeof req.query.redirect_uri === 'string' ? req.query.redirect_uri : undefined;
  const redirectUri = getGitHubOAuthCallbackUrl(requested);
  let url: string | null;
  try { url = await buildGitHubAuthorizeUrl(req.tenantContext!, redirectUri); }
  catch { res.status(503).json({error:'GitHub authorization could not be started. Retry shortly.'});return; }
  if (!url) {
    res.status(503).json({ error: 'GitHub OAuth not configured' });
    return;
  }
  res.redirect(url);
});

router.post('/connect', async (req: AuthRequest, res) => {
  const schema = z.object({
    code: z.string().min(1),
    state: z.string().min(1),
    repoStrategy: z.enum(['auto', 'monorepo', 'manual']).optional(),
    defaultRepo: z.string().optional(),
    redirectUri: z.string().optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  if (!GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET) {
    res.status(503).json({ error: 'GitHub OAuth not configured' });
    return;
  }

  if (!verifyOAuthState(parsed.data.state, req.userId!, GITHUB_CLIENT_SECRET)) {
    res.status(400).json({ error: 'Invalid or expired GitHub authorization state' });
    return;
  }

  try {
  const context = requireTenantContext(req.tenantContext);
  requireResourceOwner(context,req.userId);
  const session = await consumePkceSession(context, 'github_oauth_pkce', parsed.data.state);
  if (!session?.authorization_revision) {
    res.status(400).json({error:'Invalid or expired GitHub authorization state'});return;
  }
  const redirectUri = session.redirect_uri;

  const tokenRes = await githubIdentityRequest('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      client_id: GITHUB_CLIENT_ID,
      client_secret: GITHUB_CLIENT_SECRET,
      code: parsed.data.code,
      redirect_uri: redirectUri,
    }),
  });

  const tokenData = (await tokenRes.json()) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };

  if (!tokenRes.ok || typeof tokenData.access_token !== 'string' || !tokenData.access_token||tokenData.access_token.length>16384||/[\x00-\x20\x7f]/.test(tokenData.access_token)) {
    res.status(400).json({ error: 'Failed to exchange GitHub authorization code. Authorize again.' });
    return;
  }

  const userRes = await githubIdentityRequest('https://api.github.com/user', {
    headers: { Authorization: `Bearer ${tokenData.access_token}`, Accept: 'application/vnd.github+json' },
  });
  const ghUser = (await userRes.json()) as { login: string; id: number };
  if (!userRes.ok || typeof ghUser.login !== 'string' || !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(ghUser.login)
    ||ghUser.login.includes(tokenData.access_token)|| !Number.isSafeInteger(ghUser.id) || ghUser.id<=0) {
    res.status(502).json({error:'GitHub account verification failed. Authorize again.'});return;
  }

  try {
    await saveGitHubConnection(context.userId, tokenData.access_token, {
      providerUserId: String(ghUser.id),
      username: ghUser.login,
      repoStrategy: parsed.data.repoStrategy ?? 'auto',
      defaultRepo: parsed.data.defaultRepo ?? null,
      authorizationRevision: session.authorization_revision,
    });
  } catch (saveErr) {
    console.error('[github/connect] save failed:', (saveErr as Error).message);
    res.status(500).json({ error: (saveErr as Error).message });
    return;
  }

  res.json({ connected: true, username: ghUser.login });
  } catch {
    res.status(503).json({error:'GitHub authorization could not be completed. Authorize again.'});
  }
});

router.get('/status', async (req: AuthRequest, res) => {
  const token = await gitHubTokenOrRespond(req,res);
  if(token===undefined)return;
  if (!token) {
    res.json({ connected: false });
    return;
  }

  const supabase = getSupabaseAdmin();

  // The three reads do not depend on each other, so they run together instead of one after another.
  const [{ data: ghInt }, storageMeta, { data: userInt, error: userIntErr }] = await Promise.all([
    supabase.from('github_integrations').select('repo_strategy, default_repo').eq('user_id', req.userId!).maybeSingle(),
    getGitHubStorageMeta(req.userId!),
    supabase.from('user_integrations').select('metadata').eq('user_id', req.userId!).eq('provider', 'github').maybeSingle(),
  ]);

  let username: string | null = storageMeta?.username ?? null;

  if (!username && !userIntErr && userInt?.metadata) {
    const metadata = userInt.metadata as { username?: string };
    username = metadata.username ?? null;
  }

  if (!username) {
    try {
      const ghUser = await ghApi<{ login: string }>(token, '/user');
      username = ghUser.login;
    } catch(error) {
      if(error instanceof GitHubIdentityTransportDenied){res.status(503).json({connected:false,error:'GitHub account verification is unavailable.'});return;}
      username = 'github-user';
    }
  }

  try{await token.assertCurrent();}catch{res.status(503).json({connected:false,error:'GitHub account verification is unavailable.'});return;}
  res.json({
    connected: true,
    username,
    repoStrategy: ghInt?.repo_strategy ?? storageMeta?.repo_strategy ?? 'auto',
    defaultRepo: ghInt?.default_repo ?? storageMeta?.default_repo ?? null,
  });
});

/** List repositories the user can push to */
router.get('/repos', async (req: AuthRequest, res) => {
  const token = await gitHubTokenOrRespond(req,res);
  if(token===undefined)return;
  if (!token) {
    res.status(401).json({ error: 'GitHub not connected' });
    return;
  }

  try {
    const repos = await ghApi<
      Array<{ full_name: string; default_branch: string; private: boolean; updated_at: string }>
    >(token, '/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator');

    res.json({
      repos: repos.map((r) => ({
        fullName: r.full_name,
        defaultBranch: r.default_branch,
        private: r.private,
        updatedAt: r.updated_at,
      })),
    });
  } catch (e) {
    res.status(502).json({ error: (e as Error).message });
  }
});

/** List branches for a repository */
router.get('/repos/:owner/:repo/branches', async (req: AuthRequest, res) => {
  const token = await gitHubTokenOrRespond(req,res);
  if(token===undefined)return;
  if (!token) {
    res.status(401).json({ error: 'GitHub not connected' });
    return;
  }

  const owner = String(req.params.owner ?? '');
  const repo = String(req.params.repo ?? '');
  if (!owner || !repo) {
    res.status(400).json({ error: 'owner and repo required' });
    return;
  }

  try {
    const branches = await ghApi<Array<{ name: string; protected: boolean }>>(
      token,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches?per_page=100`
    );

    res.json({
      branches: branches.map((b) => ({ name: b.name, protected: b.protected })),
    });
  } catch (e) {
    res.status(502).json({ error: (e as Error).message });
  }
});

router.patch('/settings', async (req: AuthRequest, res) => {
  const schema = z.object({
    repoStrategy: z.enum(['auto', 'monorepo', 'manual']),
    defaultRepo: z.string().trim().regex(/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9_.-]{1,100}$/).or(z.literal('')).optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  try {
    const saved = await saveGitHubSettings(req.userId!, parsed.data.repoStrategy, parsed.data.defaultRepo || null);
    if (!saved) {
      res.status(409).json({ error: 'GitHub connection is unavailable. Connect again before saving settings.' });
      return;
    }
    res.json({ success: true });
  } catch {
    res.status(503).json({ error: 'GitHub settings could not be saved. Retry shortly.' });
  }
});

router.delete('/disconnect', async (req: AuthRequest, res) => {
  try {
    await clearGitHubConnection(req.userId!);
    // Linked existing repositories stop reading at once: their access came from this connection.
    await defaultExistingSourceService(requireTenantContext(req.tenantContext)).connectionRemoved(req.userId!).catch(() => undefined);
    res.json({ disconnected: true });
  } catch {
    res.status(503).json({ error: 'GitHub disconnect could not be fully completed. Retry shortly.' });
  }
});

/** Full repository analysis before builds — tree, languages, and core site files. */
router.get('/analyze', async (req: AuthRequest, res) => {
  const repoName = typeof req.query.repoName === 'string' ? req.query.repoName.trim() : '';
  const branch = typeof req.query.branch === 'string' ? req.query.branch.trim() : undefined;
  const lite =
    req.query.lite === '1' ||
    req.query.lite === 'true' ||
    req.query.mode === 'lite';
  if (!repoName) {
    res.status(400).json({ error: 'repoName query required' });
    return;
  }

  try {
    const { analyzeGitHubRepo } = await import('../services/integrations/githubDeploy.js');
    const analysis = await analyzeGitHubRepo(req.userId!, repoName, branch, { lite, tenantContext:req.tenantContext });
    if (lite) {
      res.json({
        repoName: analysis.repoName,
        defaultBranch: analysis.defaultBranch,
        fileCount: analysis.fileCount,
        hasBuildFiles: analysis.hasBuildFiles,
        summary: analysis.summary,
        techStack: analysis.techStack,
        filesAnalyzed: analysis.filesAnalyzed,
        totalLinesEstimate: analysis.totalLinesEstimate,
        languages: analysis.languages,
        topLevelEntries: analysis.topLevelEntries?.slice?.(0, 24) ?? analysis.topLevelEntries,
        treeSample: (analysis.treeSample ?? []).slice(0, 40),
        report: analysis.report,
        buildFiles: { html: '', css: '', js: '' },
      });
      return;
    }
    res.json(analysis);
  } catch (e) {
    res.status(502).json({ error: (e as Error).message });
  }
});

/**
 * Read the exact connected-repository branch HEAD for UI sync confidence and safe Undo.
 * This is a cheap GitHub read; it never calls an AI model.
 */
router.get('/repo-state', async (req: AuthRequest, res) => {
  const repoName = typeof req.query.repoName === 'string' ? req.query.repoName.trim() : '';
  const branch =
    typeof req.query.branch === 'string' && req.query.branch.trim()
      ? req.query.branch.trim()
      : 'main';

  if (!/^[^/]+\/[^/]+$/.test(repoName)) {
    res.status(400).json({ error: 'repoName must be owner/repo' });
    return;
  }
  if (!branch || branch.length > 100) {
    res.status(400).json({ error: 'Invalid branch' });
    return;
  }

  try {
    const { inspectConnectedRepositoryState } = await import(
      '../services/integrations/githubDeploy.js'
    );
    const state = await inspectConnectedRepositoryState(
      req.userId!,
      repoName,
      branch,
      req.tenantContext,
    );
    res.json(state);
  } catch (e) {
    res.status(502).json({ error: (e as Error).message });
  }
});

/** Pull build files from an existing GitHub repo. */
router.get('/build-files', async (req: AuthRequest, res) => {
  const repoName = typeof req.query.repoName === 'string' ? req.query.repoName.trim() : '';
  if (!repoName) {
    res.status(400).json({ error: 'repoName query required' });
    return;
  }

  try {
    const { fetchBuildFilesFromGitHub } = await import('../services/integrations/githubDeploy.js');
    const files = await fetchBuildFilesFromGitHub(req.userId!, repoName, undefined, req.tenantContext);
    const html = files.find((f: { path: string; content: string }) => f.path === 'index.html')?.content ?? '';
    const css = files.find((f: { path: string; content: string }) => f.path === 'styles.css')?.content ?? '';
    const js = files.find((f: { path: string; content: string }) => f.path === 'script.js')?.content ?? '';
    res.json({ html, css, js });
  } catch (e) {
    res.status(502).json({ error: (e as Error).message });
  }
});

/** Redeploy live preview from files already pushed to GitHub (no full rebuild). */
router.post('/redeploy-preview', async (req: AuthRequest, res) => {
  const schema = z.object({
    repoName: z.string().min(3).optional(),
    branch: z.string().max(100).optional(),
    html: z.string().optional(),
    css: z.string().optional(),
    js: z.string().optional(),
    platform: z.enum(['vercel', 'netlify', 'both']).optional(),
    projectSlug: z.string().max(80).optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  try {
    const {
      deployPreviewFromSource,
      redeployPreviewFromGitHub,
    } = await import('../services/integrations/githubDeploy.js');

    if (parsed.data.html?.trim()) {
      const slug = parsed.data.projectSlug ?? 'xroga-build';
      const result = await deployPreviewFromSource(
        slug,
        parsed.data.html,
        parsed.data.css ?? '',
        parsed.data.js ?? '',
        parsed.data.platform === 'netlify' ? 'vercel' : (parsed.data.platform ?? 'vercel'),
        req.userId!
      );
      res.json({
        vercel: result.vercel,
        netlify: result.netlify,
        deployUrl: result.vercel?.deployVerified
          ? result.vercel.deployUrl
          : result.netlify?.deployVerified
            ? result.netlify.deployUrl
            : result.vercel?.deployUrl || result.netlify?.deployUrl || '',
        deployVerified:
          result.vercel?.deployVerified === true || result.netlify?.deployVerified === true,
        deployPlatform: result.vercel?.deployVerified
          ? 'vercel'
          : result.netlify?.deployVerified
            ? 'netlify'
            : 'none',
      });
      return;
    }

    if (!parsed.data.repoName) {
      res.status(400).json({ error: 'repoName or html/css/js required' });
      return;
    }

    const result = await redeployPreviewFromGitHub(
      req.userId!,
      parsed.data.repoName,
      parsed.data.branch ?? 'main',
      req.tenantContext,
    );
    res.json({
      deployUrl: result.deployUrl,
      deployVerified: result.deployVerified,
      deployPlatform: result.deployPlatform,
      vercelDeploymentId: result.vercelDeploymentId,
      netlifyDeployId: result.netlifyDeployId,
    });
  } catch (e) {
    res.status(502).json({ error: (e as Error).message });
  }
});

/** Push generated code to selected GitHub repo. */
router.post('/push-build', async (req: AuthRequest, res) => {
  const schema = z.object({
    html: z.string().min(1).optional(),
    css: z.string().optional(),
    js: z.string().optional(),
    repoName: z.string().min(3),
    branch: z.string().max(100).optional(),
    projectSlug: z.string().max(80).optional(),
    userPrompt: z.string().max(5000).optional(),
    projectName: z.string().max(200).optional(),
    files: z
      .array(z.object({ path: z.string().min(1).max(260), content: z.string() }))
      // As many as one Builder change can hold: a rename across a repository is one change and one approval.
      .max(300)
      .optional(),
    incremental: z.boolean().optional(),
    /** Paths created by the last Xroga turn that an inverse write must remove. */
    deletePaths: z.array(z.string().min(1).max(260)).max(300).optional(),
    /** Refuse before writing if this is no longer the branch HEAD we expect. */
    expectedHeadSha: z.string().regex(/^[0-9a-f]{40}$/i).optional(),
    visibility: z.enum(['private', 'public']).optional(),
    directWriteAuthorized: z.boolean().optional(),
    runId: z.string().max(120).optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  try {
    const { pushBuildToGitHub } = await import('../services/integrations/githubDeploy.js');
    const { buildFullProjectFiles, scaffoldFilePaths } = await import('../services/projectScaffold.js');

    const title = parsed.data.projectName ?? parsed.data.projectSlug ?? 'XROGA Build';
    const prompt = parsed.data.userPrompt ?? title;
    const incremental =
      parsed.data.incremental === true ||
      (Array.isArray(parsed.data.files) && parsed.data.files.length > 0);

    let files: Array<{ path: string; content: string }>;
    if (incremental && parsed.data.files?.length) {
      files = parsed.data.files.filter((f) => f.path.trim() && f.content != null);
    } else if (parsed.data.html?.trim()) {
      files = buildFullProjectFiles({
        html: parsed.data.html,
        css: parsed.data.css ?? '',
        js: parsed.data.js ?? '',
        projectName: title,
        userPrompt: prompt,
      });
    } else {
      res.status(400).json({ error: 'html or files required' });
      return;
    }

    const github = await pushBuildToGitHub(req.userId!, files, {
      tenantContext:req.tenantContext,
      targetRepo: parsed.data.repoName,
      targetBranch: parsed.data.branch ?? 'main',
      slug: parsed.data.projectSlug,
      deletePaths: parsed.data.deletePaths ?? [],
      visibility: parsed.data.visibility ?? 'private',
      ...(parsed.data.runId ? { runId: parsed.data.runId } : {}),
      ...(parsed.data.expectedHeadSha
        ? { expectedStartingHeadSha: parsed.data.expectedHeadSha }
        : {}),
      ...(parsed.data.directWriteAuthorized === true ? { directWriteAuthorized: true } : {}),
    });
    if(github.needsConfirmation){res.status(202).json({...github,pushed:false,githubRepoName:github.repoName,githubRepoUrl:github.htmlUrl});return;}
    res.json({
      githubRepoUrl: github.htmlUrl,
      githubRepoName: github.repoName,
      commitSha: github.commitSha,
      branch: github.branch,
      ...(github.pullRequestUrl ? { pullRequestUrl: github.pullRequestUrl } : {}),
      ...(github.warning ? { warning: github.warning } : {}),
      pushed: true,
      fileCount: files.length,
      generatedFiles: incremental ? files.map((f) => f.path) : scaffoldFilePaths(prompt),
      incremental,
    });
  } catch (e) {
    res.status(502).json({ error: (e as Error).message });
  }
});

/** Roll back the selected repo branch to a prior commit SHA from a Xroga build. */
router.post('/rollback', async (req: AuthRequest, res) => {
  const schema = z.object({
    repoName: z.string().min(3),
    commitSha: z.string().min(7).max(40),
    branch: z.string().max(100).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  try {
    const { rollbackRepoToCommit, deployToAllPlatforms, fetchBuildFilesFromGitHub } =
      await import('../services/integrations/githubDeploy.js');
    const rolled = await rollbackRepoToCommit(
      req.userId!,
      parsed.data.repoName,
      parsed.data.commitSha,
      parsed.data.branch ?? 'main',
      req.tenantContext,
    );
    if(rolled.needsConfirmation){res.status(202).json(rolled);return;}
    let deployUrl = '';
    let deployVerified = false;
    try {
      const files = await fetchBuildFilesFromGitHub(
        req.userId!,
        parsed.data.repoName,
        parsed.data.branch ?? 'main',
        req.tenantContext,
      );
      const slug =
        parsed.data.repoName.split('/').pop()?.replace(/^xroga-/, '') ?? 'xroga-build';
      const preview = await deployToAllPlatforms(slug, files, req.userId!);
      deployUrl = preview.deployUrl;
      deployVerified = preview.deployVerified;
    } catch {
      /* rollback on GitHub still succeeded */
    }
    res.json({ ...rolled, deployUrl, deployVerified });
  } catch (e) {
    res.status(502).json({ error: (e as Error).message });
  }
});

export default router;
