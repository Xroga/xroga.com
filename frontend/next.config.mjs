import { nextRedirects } from './redirects.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolveAuthBuildConfiguration } from './src/lib/supabase/authBuildRealm.mjs';
import { hostedWorkspaceManifestVersion, stagingWebOrigin } from '../scripts/security/hosted-workspace-staging.mjs';
import {browserProxyHeaders,imageProxyHeaders} from './src/lib/untrustedProxyResponsePolicy.mjs';
const stagingManifest=process.env.XROGA_STAGING_AUTH_BUILD==='1'?JSON.parse(readFileSync(process.env.XROGA_STAGING_MANIFEST_PATH??'', 'utf8')):undefined;
const authBuildConfiguration = resolveAuthBuildConfiguration(process.env,stagingManifest);
const hostedWorkspace = stagingManifest?.version === hostedWorkspaceManifestVersion;

const configuredApiOrigin = (() => {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_API_URL ?? '');
    const isSafe = url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname));
    return isSafe ? url.origin : null;
  } catch {
    return null;
  }
})();

// Xroga Drive uploads go straight from the browser to the private R2 bucket through short-lived signed URLs. Allow exactly that bucket's
// origin (never a wildcard) and only when the Drive screen is switched on; the bucket's own CORS rules still limit methods and origins.
const driveStorageOrigin = process.env.NEXT_PUBLIC_XROGA_DRIVE === '1'
  ? 'https://xroga-drive-prod.f14d36fd540c59ad410272122edc1a7e.r2.cloudflarestorage.com'
  : null;

const connectSources = (hostedWorkspace ? [
  "'self'", authBuildConfiguration.url, authBuildConfiguration.url.replace(/^https:/, 'wss:'),
] : authBuildConfiguration.projectRef==='self-hosted-staging' ? [
  "'self'", configuredApiOrigin, authBuildConfiguration.url,
  authBuildConfiguration.url.replace(/^https:/,'wss:'),
] : [
  "'self'",
  'https://api.xroga.com',
  'wss://api.xroga.com',
  'https://*.supabase.co',
  'wss://*.supabase.co',
  'https://api.github.com',
  'https://accounts.google.com/gsi/',
  'https://api.vercel.com',
  // Published exchange rates for calculators in answers.
  'https://api.gold-api.com',
  'https://api.frankfurter.dev',
  // Openly licensed film clips, fetched by the page that makes the video.
  'https://en.wikipedia.org',
  'https://upload.wikimedia.org',
  'https://cdn.jsdelivr.net',
  'https://latest.currency-api.pages.dev',
  // Public registers of scholarly works, asked when a person wants references checked.
  'https://api.crossref.org',
  'https://api.datacite.org',
  'https://*.google-analytics.com',
  'https://*.analytics.google.com',
  'https://www.googletagmanager.com',
  'https://*.clarity.ms',
  'https://c.bing.com',
  'https://analytics.ahrefs.com',
  // Free real clips and photos for films made here.
  'https://en.wikipedia.org',
  'https://upload.wikimedia.org',
  'https://thumb.wikimedia.org',
  // Free 3D models (CC0 and CC BY), searched and downloaded by the person's own browser and kept on their computer.
  'https://grab3d.com',
  'https://3d.shep.bot',
  'https://polyfork.dev',
  // Preview pictures looked at before a model is chosen.
  'https://api.sketchfab.com',
  'https://media.sketchfab.com',
  'https://huggingface.co',
  'https://*.huggingface.co',
  'https://*.hf.co',
  configuredApiOrigin,
  driveStorageOrigin,
  ...(authBuildConfiguration.projectRef === 'local-disposable' ? ['http://127.0.0.1:54321', 'ws://127.0.0.1:54321'] : []),
]).concat('http://127.0.0.1:47820').filter(Boolean).join(' ');

const scriptSources = [
  "'self'",
  "'unsafe-inline'",
  ...(!hostedWorkspace ? ['https://accounts.google.com/gsi/client', 'https://www.googletagmanager.com', 'https://www.clarity.ms',
    'https://*.clarity.ms', 'https://analytics.ahrefs.com'] : []),
  ...(process.env.NODE_ENV === 'development' ? ["'unsafe-eval'"] : []),
].join(' ');

const csp = (frameAncestors) =>
  `default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors ${frameAncestors}; object-src 'none'; script-src ${scriptSources}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com/gsi/style; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; connect-src ${connectSources}; frame-src 'self' https:; worker-src 'self' blob:`;

const baseSecurityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
];

const securityHeaders = [
  ...baseSecurityHeaders,
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Content-Security-Policy', value: csp("'none'") },
];

// Next's configured headers can replace route headers. Keep each proxy's
// sandbox effective without changing the policy of any application document.
/** @param {Readonly<Record<string,string>>} policy */
const proxySecurityHeaders = (policy) => [
  ...baseSecurityHeaders.filter(header=>!Object.keys(policy).some(key=>key.toLowerCase()===header.key.toLowerCase())),
  ...Object.entries(policy).map(([key,value])=>({key,value})),
];

const freshMarketingHeaders = [
  ...securityHeaders,
  { key: 'Cache-Control', value: 'no-store, max-age=0' },
];

/**
 * Showcase product previews are the one surface we frame ourselves: the cards and
 * the device preview embed the real route so they can never advertise something the
 * product does not render.
 *
 * Relaxing this to `'self'` is safe for these paths specifically. A preview page is
 * public, carries no session or account state, is `noindex`, and contains no action
 * that affects a user's account — so there is nothing for a clickjacker to hijack.
 * Third-party framing is still refused, and every other route keeps DENY / 'none'.
 */
const framableSecurityHeaders = [
  ...baseSecurityHeaders,
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Content-Security-Policy', value: csp("'self'") },
];

/**
 * The page that runs a reader's own code in their browser. The sandbox directive gives it no origin even if it is
 * opened directly; it may load code engines and packages from public package sources and call public web APIs over https.
 * It holds nothing to steal (no cookies, no storage, no Xroga page), so an https request adds nothing that img-src https: did not already allow.
 */
const ENGINES = 'https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com';
const MODULES = 'https://esm.sh';
// A Python server's own libraries, such as Flask and FastAPI.
const PYTHON_PACKAGES = 'https://pypi.org https://files.pythonhosted.org';
const RUN_FRAME_POLICY = "sandbox allow-scripts allow-forms; default-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; frame-src 'none'; "
  + `script-src 'unsafe-inline' 'unsafe-eval' blob: ${ENGINES} ${MODULES}; worker-src blob:; connect-src https: wss: ${ENGINES} ${MODULES} ${PYTHON_PACKAGES} blob: data:; `
  + "style-src 'unsafe-inline' https:; img-src https: data: blob:; font-src https: data:; media-src https: data: blob:";
const RUN_FRAME_SOURCE = '/run-frame.html';
const runFrameHeaders = [
  ...baseSecurityHeaders,
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Content-Security-Policy', value: RUN_FRAME_POLICY },
];

// Trained models run in one worker file with its own rule, so WebAssembly and the model sources are allowed there and
// not on the Workspace page. The worker is given no sign-in and only downloads.
const LOCAL_AI_SOURCE = '/local-ai/worker.js';
const localAiHeaders = [
  ...baseSecurityHeaders,
  { key: 'Content-Security-Policy', value: "default-src 'none'; script-src 'self' blob: 'wasm-unsafe-eval'; connect-src 'self' blob: https://cdn.jsdelivr.net https://huggingface.co https://*.hf.co" },
];

// The character reader for scanned pages (lib/papers/ocr.ts) is a worker of its own with WebAssembly, served from this
// site. It may only run what this site serves and only download the files of a language.
const OCR_SOURCE = '/ocr/:path*';
const ocrHeaders = [
  ...baseSecurityHeaders,
  { key: 'Content-Security-Policy', value: "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https://cdn.jsdelivr.net" },
];

// Exactly one rule must match any given path, so the catch-all excludes the
// preview paths rather than relying on header-override ordering.
const PREVIEW_SOURCE = '/showcase/:slug/preview';
const CRYPTO_SHOWCASE_SOURCE = '/showcase/black-hole-vinfinity-crypto';
const CLARITY_DEMO_SOURCE = '/demos/xroga-clarity-workflow.html';
const BROWSER_EMPLOYEES_DEMO_SOURCE = '/demos/xroga-browser-employees-exact.html';
const NON_PREVIEW_SOURCE = '/((?!(?:$|about$|api/(?:browser-view|image-fetch)/?$|showcase/[^/]+/preview$|showcase/black-hole-vinfinity-crypto$|demos/xroga-clarity-workflow[.]html$|demos/xroga-browser-employees-exact[.]html$|run-frame[.]html$|ocr/|local-ai/worker[.]js$)).*)';

/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(hostedWorkspace ? { output: 'standalone', outputFileTracingRoot: fileURLToPath(new URL('..', import.meta.url)) } : {}),
  // Compile the shared canonical server-only guest budget from this monorepo.
  experimental: {externalDir: true, extensionAlias: {'.js': ['.js', '.ts', '.tsx']}},
  // Next inlines this validated public issuer in both server and browser builds.
  // Runtime hosting URLs/body/query parameters cannot redirect credentials.
  env: { NEXT_PUBLIC_XROGA_AUTH_PROJECT_REF: authBuildConfiguration.projectRef,NEXT_PUBLIC_XROGA_AUTH_BASE_URL:authBuildConfiguration.url,
    NEXT_PUBLIC_XROGA_WORKSPACE_STAGING_ORIGIN: hostedWorkspace ? stagingWebOrigin : '' },
  webpack(config, { isServer, webpack }) {
    // The shared native validator is imported from backend source. With separate
    // installs, its OpenUI dependency can otherwise resolve Zod 3's older v4
    // compatibility entry. Keep all frontend v4 schemas on the frontend's
    // pinned Zod 4. Unqualified Zod imports and the backend runtime are unchanged.
    Object.assign(config.resolve.alias, {
      'zod/v4$': fileURLToPath(import.meta.resolve('zod/v4')),
      'zod/v4/core$': fileURLToPath(import.meta.resolve('zod/v4/core')),
    });
    if (!isServer) {
      // PptxGenJS guards these Node-only imports at runtime, but webpack still
      // attempts to resolve their node: specifiers in the browser bundle.
      config.plugins.push(new webpack.IgnorePlugin({ resourceRegExp: /^node:(fs|https)$/ }));
    }
    return config;
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'i.postimg.cc' },
      { protocol: 'https', hostname: 'api.dicebear.com' },
      { protocol: 'https', hostname: 'i.pinimg.com' },
      { protocol: 'https', hostname: 'cdn.simpleicons.org' },
      { protocol: 'https', hostname: 'www.google.com' },
    ],
  },
  async headers() {
    return [
      { source: '/', headers: freshMarketingHeaders },
      { source: '/about', headers: freshMarketingHeaders },
      { source: '/api/browser-view', headers: proxySecurityHeaders(browserProxyHeaders) },
      { source: '/api/image-fetch', headers: proxySecurityHeaders(imageProxyHeaders) },
      { source: PREVIEW_SOURCE, headers: framableSecurityHeaders },
      { source: CRYPTO_SHOWCASE_SOURCE, headers: framableSecurityHeaders },
      { source: CLARITY_DEMO_SOURCE, headers: framableSecurityHeaders },
      { source: BROWSER_EMPLOYEES_DEMO_SOURCE, headers: framableSecurityHeaders },
      { source: RUN_FRAME_SOURCE, headers: runFrameHeaders },
      { source: LOCAL_AI_SOURCE, headers: localAiHeaders },
      { source: OCR_SOURCE, headers: ocrHeaders },
      { source: NON_PREVIEW_SOURCE, headers: securityHeaders },
      // Public CC0 game models, read by built apps that run in sealed frames and as downloaded copies.
      { source: '/game-assets/:path*', headers: [{ key: 'Access-Control-Allow-Origin', value: '*' }, { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' }, { key: 'Cache-Control', value: 'public, max-age=86400' }] },
    ];
  },
  async redirects() {
    return nextRedirects();
  },
  ...(hostedWorkspace ? {
    async rewrites() {
      // Existing Next routes (including /api/release and private files) take priority.
      return { beforeFiles: [], afterFiles: [], fallback: [
        { source: '/api/:path*', destination: '/workspace-staging-transport/:path*' },
      ] };
    },
  } : {}),
};

export default nextConfig;
