/**
 * The real chat and sidebar code in a real Chromium, with two open tabs: neither tab may keep waking the other, and a task on the
 * computer goes on while its page is left, shows itself again on return, and carries on by itself after a reload.
 * Sign-in, the server and the computer are stood in for here; no model is called and no window opens.
 * node scripts/xroga/check-background-browser.mjs   (BEFORE=<commit>: the files changed since then as they were at that commit)
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url)), req = createRequire(root + 'package.json'), { chromium } = req('playwright');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64e6 });
const before = process.env.BEFORE, old = new Map();
if (before) for (const path of git('diff', '--name-only', before, '--', 'frontend/src').split('\n').filter((one) => one && !/\.test\./.test(one))) {
  try { old.set((root + path).replace(/\\/g, '/').toLowerCase(), git('show', `${before}:${path}`)); } catch { /* new since then */ }
}
const user = '11111111-1111-4111-8111-111111111111';
const stand = {
  'next/navigation': `const router={push(){},replace(){},refresh(){},prefetch(){}}; export const useRouter=()=>router; export const usePathname=()=>'/workspace'; export const useSearchParams=()=>new URLSearchParams(); export const useParams=()=>({});`,
  '@/lib/supabase/client': `const session={access_token:'fixture',user:{id:'${user}'}}; export const createClient=()=>({auth:{getSession:async()=>({data:{session},error:null}),getUser:async()=>({data:{user:session.user},error:null}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}});`,
};
const scripts = new Map(), server = createServer((request, response) => serve(request, response)).listen(0, '127.0.0.1');
await new Promise((done) => { server.once('listening', done); });
const origin = `http://127.0.0.1:${server.address().port}`;
const built = await req('esbuild').build({
  stdin: { contents: `import React, { useState } from 'react'; import { createRoot } from 'react-dom/client'; import { TerminalChatProvider, useTerminalChat } from '@/context/TerminalChatContext'; import { SidebarProjectHistory } from '@/components/layout/SidebarProjectHistory'; import { computer } from '@/lib/computer/store'; import { WorkspaceIdentityProvider } from '@/components/layout/WorkspaceIdentityContext';
    window.computer = computer; const Show = () => { window.chat = useTerminalChat(); return null; };
    const App = () => { const [on, set] = useState(true); window.openWorkspace = set; return on ? <WorkspaceIdentityProvider status="authenticated" userId="${user}" displayName="Test"><TerminalChatProvider><Show/><SidebarProjectHistory expanded/></TerminalChatProvider></WorkspaceIdentityProvider> : <p>Plugins</p>; };
    createRoot(document.getElementById('root')).render(<App/>);`, resolveDir: root + 'frontend', loader: 'tsx' },
  bundle: true, splitting: true, format: 'esm', outdir: 'kit', write: false, platform: 'browser', jsx: 'automatic', logLevel: 'error', tsconfig: root + 'frontend/tsconfig.json',
  define: { 'process.env.NODE_ENV': '"test"', 'process.env.NEXT_PUBLIC_API_URL': JSON.stringify(origin), 'process.env': '{}' }, loader: { '.woff2': 'empty', '.svg': 'dataurl', '.png': 'dataurl' },
  plugins: [{ name: 'stand-ins', setup(build) {
    build.onResolve({ filter: /^(next\/navigation|@\/lib\/supabase\/client)$/ }, (one) => ({ path: one.path, namespace: 'stand' }));
    build.onLoad({ filter: /.*/, namespace: 'stand' }, (one) => ({ contents: stand[one.path], loader: 'js' }));
    if (old.size) build.onLoad({ filter: /\.tsx?$/ }, (one) => { const was = old.get(one.path.replace(/\\/g, '/').toLowerCase()); return was === undefined ? undefined : { contents: was, loader: one.path.endsWith('x') ? 'tsx' : 'ts' }; });
  } }],
});
for (const file of built.outputFiles) scripts.set('/' + basename(file.path), { text: file.text, type: file.path.endsWith('.css') ? 'text/css' : 'text/javascript' });

const STEPS = 6;
let steps = 0;
async function serve(request, response) {
  const path = request.url.split('?')[0], json = (value) => { if (!response.destroyed) response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(value)); };
  if (scripts.has(path)) return response.writeHead(200, { 'content-type': scripts.get(path).type }).end(scripts.get(path).text);
  if (!path.startsWith('/api/')) return response.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><div id="root"></div><script type="module" src="/stdin.js"></script>');
  let text = ''; for await (const part of request) text += part;
  const body = text ? JSON.parse(text) : {};
  if (path === '/api/computer/step') {
    await new Promise((done) => { setTimeout(done, 700); });
    if (response.destroyed) return;
    steps += 1;
    const did = body.turns.filter((turn) => turn.tool === 'write').length;
    return json(did >= STEPS ? { done: 'All six files are written.', status: 'complete' } : { say: `Writing file ${did + 1}`, tool: 'write', args: { path: `C:\\work\\${did + 1}.txt`, text: 'x' } });
  }
  // The planner is slower than the lead here, so the lead does the work, as it does for a task on the computer.
  if (path === '/api/phase1/plan') { await new Promise((done) => { setTimeout(done, 60_000).unref(); }); return json({}); }
  return json({});
}

// The full Chromium without a window; the small headless one need not be installed.
const browser = await chromium.launch({ channel: 'chromium' }), context = await browser.newContext();
let failed = 0;
const check = (name, ok, seen) => { if (!ok) failed += 1; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : JSON.stringify(seen)?.slice(0, 900)); };
// The computer's helper, and nothing else outside this script.
await context.route((url) => url.origin !== origin, async (route) => {
  const url = new URL(route.request().url()), headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  if (url.port !== '47820') return route.abort();
  if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
  const { tool, args } = route.request().postDataJSON() ?? {};
  await new Promise((done) => { setTimeout(done, 150); });
  return route.fulfill({ headers, json: { ok: true, result: tool === 'info' ? { system: 'Windows 11', mode: 'full' } : { path: args?.path, written: true } } });
});
await context.addInitScript((id) => {
  // Before anything reads the storage: a person with a lot of history, as in the report.
  if (!localStorage.getItem('fixture')) {
    localStorage.setItem('fixture', '1');
    localStorage.setItem('xroga-cache-owner', `v2:${id}`);
    localStorage.setItem('xroga-computer-key', 'f'.repeat(64));
    localStorage.setItem('xroga-computer-ready', '1');
  }
  window.writes = 0;
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) { if (this === localStorage && window.counting) window.writes += 1; return set.call(this, key, value); };
}, user);
const open = async () => {
  const page = await context.newPage();
  page.on('pageerror', (error) => console.log('page error:', error.message.slice(0, 300)));
  await page.goto(origin);
  await page.waitForFunction(() => window.chat && !window.chat.sessionRestoring, undefined, { timeout: 30_000 });
  return page;
};
const last = (page) => page.evaluate(() => { const one = window.chat.messages.at(-1); return one && { role: one.role, content: one.content, state: one.replyState }; });
const finished = (page) => page.waitForFunction(() => /All six files/.test(window.chat.messages.at(-1)?.content ?? ''), undefined, { timeout: 25_000 }).then(() => true, () => false);
const waitSteps = async (n) => { for (let i = 0; i < 100 && steps < n; i += 1) await new Promise((done) => { setTimeout(done, 100); }); };
try {
  const one = await open();
  // A long history, put in once the account is known, so it is not cleared as another person's.
  await one.evaluate(() => {
    const entry = (i, repo) => ({ id: `chat-${i}`, title: `Chat ${i}`, preview: '', prompt: 'p', kind: 'chat', status: 'active', messageCount: 2, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', ...(repo ? { githubRepoName: 'a/b' } : {}),
      messages: [{ id: `u${i}`, role: 'user', content: 'hello', createdAt: 1 }, { id: `a${i}`, role: 'assistant', content: 'word '.repeat(4_800), createdAt: 2 }] });
    localStorage.setItem('xroga_terminal_history', JSON.stringify(Array.from({ length: 95 }, (_, i) => entry(i, i % 2))));
    localStorage.setItem('xroga-repo-context', JSON.stringify({ repo: 'a/b', branch: 'main' }));
  });
  await one.evaluate(() => { void window.chat.submit('Write six files in C:\\work'); });
  await waitSteps(2);
  const two = await open();
  const chatOf = (page) => page.evaluate(() => ({ words: window.chat.messages.filter((message) => message.role === 'user').map((message) => message.content).join(' | '), id: sessionStorage.getItem('xroga-tab-chat') }));
  const fresh = await chatOf(two);
  check('a new tab starts with its own chat, not the one open in the first tab', fresh.words === '', fresh);
  // Both tabs at rest but for the running task; every save of one is news for the other.
  await two.evaluate(() => { window.counting = true; });
  await one.evaluate(() => { window.counting = true; });
  const longest = await two.evaluate(async () => {
    let worst = 0, before = performance.now();
    const until = before + 6_000;
    while (performance.now() < until) { await new Promise((done) => { setTimeout(done, 20); }); const now = performance.now(); worst = Math.max(worst, now - before - 20); before = now; }
    return Math.round(worst);
  });
  const quiet = await two.evaluate(() => window.writes);
  console.log(`     second tab: ${quiet} saves in 6 s, longest pause ${longest} ms`);
  check('a tab that does nothing answers another tab with no stream of saves', quiet <= 10, { quiet });
  check('and stays quick', longest < 400, { longest });
  check('the task in the first tab ended meanwhile', await finished(one), await last(one));
  await two.close();

  // Two tabs with a chat each: a reload brings back each tab's own, whichever wrote last.
  const three = await open();
  steps = 0;
  await three.evaluate(() => { void window.chat.submit('Write six other files in C:\\else'); });
  check('the second tab does its own task', await finished(three), await last(three));
  const [mine, other] = [await chatOf(one), await chatOf(three)];
  check('the chats of two tabs are not mixed', /C:\\work/.test(mine.words) && !/else/.test(mine.words) && /else/.test(other.words) && !/work/.test(other.words) && mine.id !== other.id, { mine, other });
  await one.waitForTimeout(800);
  await one.reload();
  await one.waitForFunction(() => window.chat && !window.chat.sessionRestoring && window.chat.messages.length);
  const again = await chatOf(one);
  check('after a reload a tab has its own chat again', again.words === mine.words, { mine, again });
  await three.close();

  steps = 0;
  await one.evaluate(() => { void window.chat.submit('Write six files in C:\\work again'); });
  await waitSteps(2);
  await one.evaluate(() => window.openWorkspace(false));
  const left = steps;
  await new Promise((done) => { setTimeout(done, 2_500); });
  check('the task goes on while another section is open', steps > left, { left, steps });
  await one.evaluate(() => window.openWorkspace(true));
  await one.waitForTimeout(600);
  const back = await one.evaluate(() => ({ loading: window.chat.loading, state: window.chat.messages.at(-1)?.replyState }));
  check('coming back shows it still working', back.loading === true && back.state === 'running', back);
  check('and its answer arrives there', await finished(one), await last(one));

  steps = 0;
  await one.evaluate(() => { void window.chat.submit('Write six files in C:\\work a third time'); });
  await waitSteps(2);
  await one.evaluate(() => window.openWorkspace(false));
  await waitSteps(STEPS + 1);
  await one.waitForTimeout(1_500);
  await one.evaluate(() => window.openWorkspace(true));
  check('a task that ended while away has its answer waiting', await finished(one), await last(one));

  steps = 0;
  await one.evaluate(() => { void window.chat.submit('Write six files in C:\\work a fourth time'); });
  await waitSteps(3);
  await one.reload();
  await one.waitForFunction(() => window.chat);
  check('after a reload it carries on with nobody writing anything', await finished(one), await last(one));
  check('and does not start again from the beginning', steps <= STEPS + 3, { steps });
} finally { await browser.close(); server.close(); }
process.exitCode = failed ? 1 : 0;
