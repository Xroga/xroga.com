/**
 * The key that proves an app event really came from the connected-apps provider. An operator can set it by hand; when nobody has,
 * the server reads it from its own project there, and registers Xroga's address first when the project has none. It is kept in
 * memory only, and never logged, returned to a caller outside the server or shown to a model.
 */
const API = 'https://backend.composio.dev/api/v3.1/webhook_subscriptions';
export const TRIGGER_EVENT = 'composio.trigger.message';
const KEEP_MS = 60 * 60_000, RETRY_MS = 60_000;

type Subscription = { id?: unknown; webhook_url?: unknown; version?: unknown; enabled_events?: unknown; secret?: unknown };
type Held = { key: string; secret?: string; at: number; register: boolean };
let held: Held | undefined;
const asking = new Map<boolean, Promise<string | undefined>>();

export const webhookAddress = (): string =>
  `${process.env.XROGA_API_PUBLIC_URL?.trim().replace(/\/+$/, '') || 'https://api.xroga.com'}/api/integrations/composio/webhook`;

async function call(key: string, method: 'GET' | 'POST' | 'PATCH', path = '', body?: unknown): Promise<Record<string, unknown>> {
  const response = await fetch(API + path, { method, redirect: 'manual', signal: AbortSignal.timeout(8_000),
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'x-api-key': key }, ...(body ? { body: JSON.stringify(body) } : {}) });
  if (!response.ok) { await response.body?.cancel().catch(() => undefined); throw new Error(`HTTP ${response.status}`); }
  return await response.json() as Record<string, unknown>;
}

async function find(key: string, register: boolean): Promise<string | undefined> {
  const listed = await call(key, 'GET', '?limit=50');
  if (!Array.isArray(listed.items)) throw new Error('unreadable list');
  const all = listed.items as Subscription[], ours = all.find((one) => one.webhook_url === webhookAddress());
  let current: Subscription | undefined = ours;
  const events = Array.isArray(ours?.enabled_events) ? ours.enabled_events.filter((one): one is string => typeof one === 'string') : [];
  // Only the live server changes the project, and only because a person is turning alerts on: an unsigned post from outside never does.
  const live = register && process.env.XROGA_DEPLOYMENT_ENVIRONMENT === 'production';
  if (!ours) {
    // An address somebody else registered is theirs: it is never taken over.
    if (all.length || !live) { console.warn(`[instantAlerts] not on: ${all.length ? 'the project sends its events to another address' : 'no address is registered'}`); return undefined; }
    current = await call(key, 'POST', '', { webhook_url: webhookAddress(), enabled_events: [TRIGGER_EVENT], version: 'V3' });
  } else if (ours.version !== 'V3' || !events.includes(TRIGGER_EVENT)) {
    if (!live || typeof ours.id !== 'string') return undefined;
    current = await call(key, 'PATCH', `/${encodeURIComponent(ours.id)}`, { enabled_events: [...new Set([...events, TRIGGER_EVENT])], version: 'V3' });
  }
  const secret = typeof current?.secret === 'string' ? current.secret.trim() : '';
  // A masked key would only make every real event look false.
  return secret && !/\*{3}|…|\.{3}/.test(secret) ? secret : undefined;
}

/**
 * The signing key, or undefined when events cannot be checked yet. `register` is for a person who is turning alerts on: only then may
 * the address be registered. `again` reads the key anew after a signature did not match, at most once a minute.
 */
export async function composioWebhookSecret({ register = false, again = false } = {}): Promise<string | undefined> {
  const set = process.env.COMPOSIO_WEBHOOK_SECRET?.trim();
  if (set) return set;
  const key = process.env.COMPOSIO_API_KEY?.trim();
  if (!key) return undefined;
  const kept = held?.key === key && (held.secret || held.register || !register) ? held : undefined;
  if (kept && Date.now() - kept.at < (again || !kept.secret ? RETRY_MS : KEEP_MS)) return kept.secret;
  const running = asking.get(register);
  if (running) return running;
  const request = find(key, register).catch((error: unknown) => {
    console.warn('[instantAlerts] the signing key could not be read:', error instanceof Error ? error.message : 'unknown');
    return held?.key === key ? held.secret : undefined;
  }).then((secret) => { held = { key, secret, at: Date.now(), register }; return secret; }).finally(() => { asking.delete(register); });
  asking.set(register, request);
  return request;
}

export const forgetWebhookSecret = (): void => { held = undefined; };
