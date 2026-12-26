/**
 * The real chat code in a real Chromium: a file asked for in words nobody listed is really made, and a short "yes" keeps the
 * conversation. Only sign-in and the server's replies are written here; no model is called.
 * node scripts/xroga/check-chat-browser.mjs   (SMALL=1: the screen, memory and speed of a cheap phone)
 */
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url)), req = createRequire(root + 'package.json'), { chromium } = req('playwright');
const stand = {
  'next/navigation': `const router={push(){},replace(){},refresh(){},prefetch(){}}; export const useRouter=()=>router; export const usePathname=()=>'/dashboard'; export const useSearchParams=()=>new URLSearchParams();`,
  '@/lib/supabase/client': `const session={access_token:'fixture',user:{id:'11111111-1111-4111-8111-111111111111'}}; export const createClient=()=>({auth:{getSession:async()=>({data:{session},error:null}),getUser:async()=>({data:{user:session.user},error:null}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}});`,
};
const scripts = new Map(), server = createServer((request, response) => serve(request, response)).listen(0, '127.0.0.1');
await new Promise((done) => { server.once('listening', done); });
const origin = `http://127.0.0.1:${server.address().port}`;
const built = await req('esbuild').build({
  stdin: { contents: `import React from 'react'; import { madeFile } from '@/lib/video/made'; import { createRoot } from 'react-dom/client'; import { TerminalChatProvider, useTerminalChat } from '@/context/TerminalChatContext'; window.madeFile = madeFile; const Show = () => { window.chat = useTerminalChat(); return null; }; createRoot(document.getElementById('root')).render(<TerminalChatProvider><Show/></TerminalChatProvider>);`, resolveDir: root + 'frontend', loader: 'tsx' },
  bundle: true, splitting: true, format: 'esm', outdir: 'kit', write: false, platform: 'browser', jsx: 'automatic', logLevel: 'error', tsconfig: root + 'frontend/tsconfig.json',
  define: { 'process.env.NODE_ENV': '"test"', 'process.env.NEXT_PUBLIC_API_URL': JSON.stringify(origin), 'process.env': '{}' }, loader: { '.woff2': 'empty', '.svg': 'dataurl', '.png': 'dataurl' },
  plugins: [{ name: 'stand-ins', setup(build) {
    build.onResolve({ filter: /^(next\/navigation|@\/lib\/supabase\/client)$/ }, (one) => ({ path: one.path, namespace: 'stand' }));
    build.onLoad({ filter: /.*/, namespace: 'stand' }, (one) => ({ contents: stand[one.path], loader: 'js' }));
  } }],
});
for (const file of built.outputFiles) scripts.set('/' + basename(file.path), file.text);

const asked = [], long = 'Here is what each part covers. '.repeat(200) + 'Shall I start with the second part?';
const answer = ({ message, attachments = [] }) => {
  if (/abuela/.test(message)) return attachments.some((file) => file.name === 'xroga-picture-index.txt' || /index/.test(file.name ?? ''))
    ? 'Aquí tienes la felicitación.\n\n```xroga-video\n' + JSON.stringify({ requests: [{ tool: 'edit', name: 'felicidades', format: 'gif', size: [320, 240], parts: [{ card: 'Feliz cumpleaños', sub: 'abuela', seconds: 1, background: '#7a1f3d', color: '#ffffff' }, { card: 'Te queremos', seconds: 1 }] }] }) + '\n```'
    : '[[make-files]]';
  if (/figures/.test(message)) return 'Hello Maria, here are the figures.';
  return message === 'yes' ? 'The second part it is.' : long;
};
const plan = (message) => {
  const goal = { version: '1.0', goal: message, desiredOutcome: message, semanticIntent: 'ANSWER', requiredCapabilities: ['conversation.respond'], requiredAuthorities: [], confidence: 0.9, previewRequirement: 'NONE', contextComplexity: 'medium', blockers: [], ...(/abuela/.test(message) ? { deliverables: ['gif'] } : {}) };
  return /figures/.test(message) ? { goalContract: { ...goal, blockers: ['Xroga cannot send this yet.'] }, dispatch: 'blocked', capabilityIds: ['business.read'], rationale: '', blockers: ['Xroga cannot send this yet.'] }
    : { goalContract: goal, dispatch: 'chat', capabilityIds: goal.requiredCapabilities, rationale: '', blockers: [] };
};
async function serve(request, response) {
  const path = request.url.split('?')[0], json = (value) => response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(value));
  if (scripts.has(path)) return response.writeHead(200, { 'content-type': 'text/javascript' }).end(scripts.get(path));
  if (!path.startsWith('/api/')) return response.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><div id="root"></div><script type="module" src="/stdin.js"></script>');
  let text = ''; for await (const part of request) text += part;
  const body = text ? JSON.parse(text) : {};
  if (path === '/api/phase1/plan') { asked.push({ path, body }); await new Promise((done) => { setTimeout(done, 300); }); return json(plan(body.message)); }
  if (path === '/api/phase1/chat') { asked.push({ path, body }); return json({ response: answer(body), conversationId: 'fixture' }); }
  return json({});
}

const small = process.env.SMALL === '1', browser = await chromium.launch(small ? { args: ['--js-flags=--max-old-space-size=256', '--enable-low-end-device-mode'] } : {});
let failed = 0;
const check = (name, ok, seen) => { if (!ok) failed += 1; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : JSON.stringify(seen)?.slice(0, 900)); };
try {
  const page = await browser.newPage(small ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : {});
  if (small) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
  page.on('pageerror', (error) => console.log('page error:', error.message.slice(0, 300)));
  // Nothing here may reach another address, Xroga's own live API included.
  await page.route((url) => /^https?:$/.test(url.protocol) && url.origin !== origin, (route) => route.abort());
  await page.goto(origin);
  await page.waitForFunction(() => window.chat, undefined, { timeout: 30_000 });
  const say = async (text) => {
    const from = asked.length, before = await page.evaluate(() => window.chat.messages.length), start = Date.now();
    await page.evaluate((one) => { void window.chat.submit(one); }, text);
    await page.waitForFunction((n) => { const all = window.chat.messages, last = all.at(-1); return all.length > n && !window.chat.loading && last.role === 'assistant' && (last.content || last.madeFiles?.length); }, before, { timeout: 60_000 }).catch(() => {});
    const last = await page.evaluate(() => { const one = window.chat.messages.at(-1); return one && { role: one.role, content: one.content, files: one.madeFiles }; });
    return { last, calls: asked.slice(from), ms: Date.now() - start };
  };
  const card = await say('Hazme una felicitación animada para mi abuela');
  const file = card.last?.files?.[0], bytes = file ? await page.evaluate(async (id) => Array.from(new Uint8Array(await window.madeFile(id).arrayBuffer()).slice(0, 10)), file.id) : [];
  check('a Spanish request with no known word gets a real animated picture', String.fromCharCode(...bytes.slice(0, 6)) === 'GIF89a' && bytes[6] + bytes[7] * 256 === 320, { card: card.last, bytes });
  check('the mark is never shown', !/make-files|xroga-video/.test(card.last?.content ?? ''), card.last);
  check('it took one extra call, not more', card.calls.filter((one) => one.path.endsWith('/chat')).length === 2, card.calls.map((one) => [one.path, one.body.attachments?.map((a) => a.name)]));
  console.log('     file ready after', card.ms, 'ms; the planner stood in for took 300 of them');
  await say('Explain the plan in detail');
  const yes = await say('yes');
  check('"yes" is sent with the question it answers', yes.calls.length > 0 && yes.calls.every((one) => one.body.history?.at(-1)?.content.endsWith('second part?')), yes.calls.map((one) => [one.path, one.body.history?.length]));
  const refused = await say('Email the figures in this sheet to Maria');
  check('what cannot be sent is still written, and the limit is said', /Hello Maria/.test(refused.last?.content) && /cannot send/.test(refused.last?.content), refused.last);
} finally { await browser.close(); server.close(); }
process.exitCode = failed ? 1 : 0;
