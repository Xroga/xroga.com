import { execSync } from 'node:child_process';
// Xroga packages the browser agent without its developer entry points.
import { createHash, createPublicKey } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { defineConfig } from 'wxt';
import react from '@vitejs/plugin-react-swc';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import { CONNECT_SRC, extensionPagesPolicy } from './src/ui/extension-csp';
import { permissionLists } from './src/ui/manifest-permissions';

// The autorun build (fixtures/autorun.mjs) keeps the optional permissions required, unless it is asked to build with the
// product's lists (WXT_PRODUCT_PERMISSIONS), to check the features without them.
const autorun = !!process.env.WXT_AUTORUN_URL;
const productPermissions = !autorun || !!process.env.WXT_PRODUCT_PERMISSIONS;
// The public half of the key that fixes the extension ID xroga.com accepts (XROGA_CHROME_EXTENSION_ID on the website,
// XROGA_LOCAL_BROWSER_DEVICE_EXTENSION_ID on the API). Without it Chrome makes an ID from the folder and Connect is
// refused. The Chrome Web Store gives an item its own, so a store upload is built with WXT_XROGA_STORE=1.
const XROGA_PUBLIC_KEY = 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA1XvCcB6ClX4GqiFavhrElGB4ewksHiC28tBYuCna071NRUQQnxNNqb1PE+NuSnl7ZY7Kbf1WRIXmm82HQrBi1TDuS+4HxbHCn00+nwaCPkr+VyRmUq6Wh6UgxXXnl2DKDKawz+5LMx0PkTQqd2HKumF7iJnq3ovj+MjVM9amTwWHnj8euDgomonqV9icYxfzwuRpTmaS1dsUM358NzjmBgPiVv3BUCrwyHTeiwe/LSaHpunH07XcqgYug78fFeBsUlDguAgj4gpV4RNgbG3uOAYM9nkmrYELGdWQPP6qDQwMSsr9yETzeub3L9PFs1KsFJwNeZsJxeCFO/wXiAXj4wIDAQAB';
// Shown in chrome://extensions next to the version, so a tester and the team can tell which build is installed (every build said 0.3.0, and an old test zip
// looked like the current extension, 2026-12-23).
const BUILD_NAME = (() => {
  let commit = '';
  try { commit = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { commit = ''; }
  return `0.3.0 · ${new Date().toISOString().slice(0, 10)}${commit ? ` · ${commit}` : ''}`;
})();
const manifestKey = process.env.WXT_XROGA_EXTENSION_PUBLIC_KEY?.trim()
  || (autorun || process.env.WXT_XROGA_STORE ? undefined : XROGA_PUBLIC_KEY);
if (manifestKey) {
  const key = Buffer.from(manifestKey, 'base64');
  if (key.toString('base64') !== manifestKey || createPublicKey({ key, format: 'der', type: 'spki' }).asymmetricKeyType !== 'rsa') {
    throw new Error('Use the public Chrome Web Store item key in DER SPKI base64 format.');
  }
  const id = createHash('sha256').update(key).digest('hex').slice(0, 32)
    .replace(/[0-9a-f]/g, digit => String.fromCharCode(97 + parseInt(digit, 16)));
  const expected = process.env.WXT_XROGA_EXPECTED_EXTENSION_ID
    || (manifestKey === XROGA_PUBLIC_KEY ? 'ogebkgkppocnjeojdbkiokcpeaenonop' : undefined);
  if (expected !== id) {
    throw new Error('The public key does not match the expected Xroga extension ID.');
  }
} else if (process.env.WXT_XROGA_EXPECTED_EXTENSION_ID) {
  throw new Error('The expected Xroga extension ID requires its public manifest key.');
}
const workspaceOrigin = process.env.WXT_XROGA_WORKSPACE_ORIGIN ?? 'https://xroga.com';
const staging = workspaceOrigin !== 'https://xroga.com';
const apiOrigin = process.env.WXT_XROGA_BROWSER_API_ORIGIN ?? (staging ? '' : 'https://api.xroga.com');
if (apiOrigin && (staging ? !/^https:\/\/(?:api\.xroga\.com|[a-z0-9-]+\.[a-z0-9-]+\.run\.app)$/.test(apiOrigin) : apiOrigin !== 'https://api.xroga.com')) {
  throw new Error('Browser device auth requires an exact Xroga API origin.');
}
if (
  workspaceOrigin !== 'https://xroga.com' &&
  !/^https:\/\/xrogaaicom-[a-z0-9-]+-xrogas-projects\.vercel\.app$/.test(workspaceOrigin)
) {
  throw new Error('Workspace pairing requires the production origin or an exact Xroga Preview origin.');
}
export default defineConfig({
  imports: false,
  // Unattended development builds (fixtures/autorun.mjs) go elsewhere, so dist/ stays a normal build.
  outDir: !autorun ? 'dist' : productPermissions ? '.output/autorun-product' : '.output/autorun',
  outDirTemplate: '',
  filterEntrypoints: autorun ? undefined : ['background', 'sidepanel', 'options', 'offscreen', 'permission', 'lighthouse', 'ptc'],
  alias: {
    '@src': 'src',
  },
  manifest: {
    // The name, description and the strings Chrome shows itself follow Chrome's language (public/_locales).
    name: autorun ? '__MSG_extName__' : staging ? 'Xroga Browser Automation (Staging)' : 'Xroga Browser Automation',
    description: autorun
      ? '__MSG_extDescription__'
      : 'Use Xroga to work in your own Chrome tabs, with live actions and approval controls.',
    default_locale: 'en',
    // The harness build keeps the pinned extension id when a key is given, so a device enrolled against the real backend is bound to it.
    ...(autorun ? (manifestKey ? { key: manifestKey } : {}) : { version: '0.3.0', version_name: BUILD_NAME, ...(manifestKey ? { key: manifestKey } : {}) }),
    minimum_chrome_version: '125',
    ...(autorun
      ? {
          host_permissions: ['<all_urls>'],
          ...permissionLists(productPermissions ? 'product' : 'autorun'),
          // A harness build that is given a Workspace origin can be paired from that Workspace like the real build (the interactive live checks).
          ...(process.env.WXT_XROGA_WORKSPACE_ORIGIN ? { externally_connectable: { matches: [`${workspaceOrigin}/workspace*`], ids: [] } } : {}),
          action: { default_icon: 'icon-32.png', default_title: '__MSG_actionTitle__' },
          icons: { 128: 'icon-128.png' },
          // The text recognition engine is WebAssembly, which a Manifest V3 page may only compile when its policy says so (the product build carries the same word).
          content_security_policy: { extension_pages: `script-src 'self' 'wasm-unsafe-eval'; object-src 'self'; ${CONNECT_SRC}`, sandbox: "sandbox allow-scripts; script-src 'self' 'unsafe-inline' 'unsafe-eval'; connect-src 'none'; default-src 'none'" },
        }
      : {
          // Every web page, http as well as https, so a plain-http site never ends as a blank tab (founder, 2026-12-23: all sites enabled by default).
          host_permissions: ['https://*/*', 'http://*/*'],
          ...permissionLists('xroga'),
          action: { default_icon: 'icon-32.png', default_title: 'Open Xroga Browser Automation' },
          icons: { 16: 'icon-16.png', 32: 'icon-32.png', 48: 'xroga-icon-48.png', 128: 'icon-128.png' },
          // huggingface.co and its download hosts (*.hf.co) serve only the open model weights (OCR-free vision, speech, layout, icon detection) that run on the device; no page or user data is sent there.
          // Chrome matches the path with its query. The listener validates the exact pathname.
          externally_connectable: { matches: [`${workspaceOrigin}/workspace*`], ids: [] },
          content_security_policy: {
            extension_pages: extensionPagesPolicy(workspaceOrigin),
            // run_code programs: evaluated only in this sandboxed page, which has no network (every action goes through the agent's tools).
            sandbox: "sandbox allow-scripts; script-src 'self' 'unsafe-inline' 'unsafe-eval'; connect-src 'none'; default-src 'none'"
          },
        }),
    incognito: 'not_allowed',
    ...(autorun
      ? {
          commands: {
            'open-panel': { suggested_key: { default: 'Alt+Shift+N' }, description: '__MSG_commandOpenPanel__' },
            'open-test-panel': { description: 'Open the browser control test panel (developers)' },
          },
        }
      : { commands: { 'open-panel': { suggested_key: { default: 'Alt+Shift+N' }, description: 'Open Xroga' } } }),
  },
  // `pnpm zip` packs dist/ into dist-zip/, outside the folder Chrome loads.
  zip: {
    artifactTemplate: staging ? '../dist-zip/xroga-browser-extension-staging-{{version}}.zip' : '../dist-zip/{{name}}-{{version}}.zip',
    exclude: ['**/*.map'],
  },
  hooks: {
    // Every page the code opens or frames must be in the build it runs in. The program sandbox (ptc.html) was missing from the product build only, so every
    // test passed while run_code hung for 20 minutes on a person's computer (2026-12-25): a missing page now stops the build.
    'build:done': async (_wxt, output) => {
      const files = new Set([...output.publicAssets, ...output.steps.flatMap(step => step.chunks)].map(file => file.fileName));
      const needed = autorun ? ['sidepanel.html', 'offscreen.html', 'ptc.html'] : ['sidepanel.html', 'options.html', 'offscreen.html', 'permission.html', 'lighthouse.html', 'ptc.html'];
      const missing = needed.filter(file => !files.has(file));
      if (missing.length) throw new Error(`The build has no ${missing.join(', ')}: a tool that opens it would never start.`);
      const sandboxed = (output.manifest as { sandbox?: { pages?: string[] } }).sandbox?.pages ?? [];
      if (!sandboxed.includes('ptc.html')) throw new Error('ptc.html is not listed as a sandbox page: run_code programs could not run.');
    },
    'zip:extension:start': async () => {
      if (autorun) throw new Error('Developer fixture builds cannot be packaged for distribution.');
      await mkdir('dist-zip', { recursive: true });
    },
    'build:publicAssets': (_wxt, files) => {
      if (autorun) return;
      for (const file of ['icon-16.png', 'icon-32.png', 'icon-128.png']) {
        const index = files.findIndex(entry => entry.relativeDest === file);
        if (index >= 0) files.splice(index, 1);
        const src = file === 'icon-128.png' ? 'public/xroga-icon-128.png' : '../../chrome-extension/' + file;
        files.push({ absoluteSrc: resolve(import.meta.dirname, src), relativeDest: file });
      }
      files.push({
        absoluteSrc: resolve(import.meta.dirname, '../../chrome-extension/icon-32.png'),
        relativeDest: 'xroga-icon.png',
      });
      for (const file of ['LICENSE', 'NOTICE', 'XROGA-OPERATOR.md', 'INSTALL-XROGA.md', 'PRIVACY.md']) {
        files.push({ absoluteSrc: resolve(import.meta.dirname, file), relativeDest: file });
      }
    },
    'config:resolved': wxt => {
      // WXT 0.21.4 still installs Unimport's Vite plugin with imports: false; clear its presets.
      wxt.config.imports.presets = [];
      wxt.config.imports.imports = [];
    },
    'build:manifestGenerated': (_wxt, manifest) => {
      if (manifest.background) (manifest.background as { type?: string }).type = 'module';
      // No panel by default: the worker enables it per tab with a path.
      delete (manifest as { side_panel?: unknown }).side_panel;
    },
  },
  vite: env => ({
    plugins: [
      react(),
      // The answer renderer is shared with the website, whose files import each other as '@/…'. WXT always gives '@' to
      // this folder, which nothing here uses, so it is pointed at the website's sources once WXT's config is merged.
      {
        name: 'xroga-shared-renderer',
        enforce: 'post' as const,
        config(config: { resolve?: { alias?: unknown } }) {
          const website = resolve(import.meta.dirname, '../../frontend/src');
          const alias = config.resolve?.alias;
          if (Array.isArray(alias)) {
            for (const entry of alias as { find: unknown; replacement: string }[])
              if (String(entry.find) === '@' || String(entry.find) === String(/^@\//)) entry.replacement = website;
          } else if (alias) (alias as Record<string, string>)['@'] = website;
        },
      },
    ],
    define: { __XROGA_WORKSPACE_ORIGIN__: JSON.stringify(workspaceOrigin), __XROGA_BROWSER_API_ORIGIN__: JSON.stringify(apiOrigin) },
    resolve: {
      alias: {
        '@xroga/runtime-background': resolve(
          import.meta.dirname,
          autorun
            ? process.env.WXT_AUTORUN_PRODUCT === '1'
              ? 'src/xroga/product-autorun-background.ts'
              : 'src/xroga/fixture-background.ts'
            : 'src/xroga/agent-background.ts',
        ),
        // puppeteer-core 25 imports @puppeteer/browsers for the `channel` option, which is never used here.
        '@puppeteer/browsers': resolve(import.meta.dirname, 'src/browser-control/host/puppeteer-browsers-stub.ts'),
      },
      // The shared renderer lives outside this folder; it must use this panel's React, not a second copy.
      dedupe: ['react', 'react-dom', 'lucide-react'],
      conditions: ['browser', 'module', 'import', 'default'],
      mainFields: ['browser', 'module', 'main'],
    },
    css: {
      postcss: {
        plugins: [tailwindcss({ config: resolve(import.meta.dirname, 'tailwind.config.ts') }), autoprefixer()],
      },
    },
    build: {
      sourcemap: env.mode === 'development',
      minify: env.mode === 'production',
    },
  }),
});
