/**
 * The workforce on this computer only, to try /employees before anything is released: the real routes, rules and engine,
 * with rows in a local file, a local stand-in for sign-in and teams, and no connected apps. Writing is clearly marked as
 * simulated unless you point it at a model with XROGA_PREVIEW_MODEL_URL, _KEY and _NAME (OpenAI-compatible).
 * It refuses to run in production and listens on 127.0.0.1 only. The production server never imports it.
 */
import express from 'express';
import cors from 'cors';
import { fileURLToPath } from 'node:url';
import type { AuthRequest } from '../../middleware/auth.js';
import { createTenantContext } from '../../security/tenantContext.js';
import { createWorkforceRouter } from '../../routes/workforce.js';
import { Workforce } from './service.js';
import { MemoryStore } from './store.js';
import { memoryTeams, sandboxApps, simulatedModel } from './testing.js';
import type { Model } from './types.js';

if (process.env.NODE_ENV === 'production') throw new Error('The local preview never runs in production.');

const OWNER = '11111111-1111-4111-8111-111111111111';
const MEMBER = '22222222-2222-4222-8222-222222222222';
const { XROGA_PREVIEW_MODEL_URL: url, XROGA_PREVIEW_MODEL_KEY: key, XROGA_PREVIEW_MODEL_NAME: name } = process.env;

// A developer's tool: it stands in for sign-in, so it refuses to start on a server.
if (process.env.NODE_ENV === 'production') throw new Error('The local workforce preview never runs in production.');

const ownModel: Model = async (_context, system, user, json, signal) => {
  const response = await fetch(`${url!.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST', signal, redirect: 'error', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: name, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], ...(json ? { response_format: { type: 'json_object' } } : {}) }),
  });
  if (!response.ok) throw new Error(`The model answered ${response.status}.`);
  return ((await response.json()) as { choices: Array<{ message: { content: string } }> }).choices[0]!.message.content;
};

const model = url && key && name ? ownModel : simulatedModel;
// Stand-ins for existing Xroga accounts: search "sara" to invite one.
const data = process.env.XROGA_PREVIEW_DATA || fileURLToPath(new URL('../../../../.local/workforce-preview.json', import.meta.url));
const people = memoryTeams({ [OWNER]: 'You (owner)' }, { [MEMBER]: { username: 'sara', name: 'Sara Khan', email: 'sara@example.com' } }, data.replace(/\.json$/, '') + '-teams.json');
const store = new MemoryStore(data);
const service = new Workforce({ store, model, apps: sandboxApps(), people });

const app = express();
app.use(cors({ origin: /^http:\/\/(localhost|127\.0\.0\.1):\d+$/ }));
app.use(express.json({ limit: '64kb' }));
app.get('/health', (_req, res) => void res.json({ status: 'ok', preview: true, model: model === ownModel ? name : 'simulated' }));
app.use('/api/workforce', (req: AuthRequest, _res, next) => {
  req.tenantContext = createTenantContext({ userId: req.get('x-preview-user') === 'member' ? MEMBER : OWNER, via: 'persisted_owner' });
  req.userId = req.tenantContext.userId;
  next();
});
// Stands in for a person opening the invitation link.
app.post('/api/workforce/preview/join', (req, res) => {
  try { people.join(String(req.body?.path), MEMBER, String(req.body?.name || 'Sara').slice(0, 40)); res.json({ ok: true }); }
  catch (error) { res.status(400).json({ error: (error as Error).message }); }
});
app.use('/api/workforce', createWorkforceRouter(() => service));

const port = Number(process.env.PORT || 8791);
app.listen(port, '127.0.0.1', () => console.log(`[workforce preview] http://127.0.0.1:${port} (model: ${model === ownModel ? name : 'simulated'})`));
setInterval(() => void service.tick().catch((error) => console.warn('[workforce preview] tick', error.message)), 30_000);
