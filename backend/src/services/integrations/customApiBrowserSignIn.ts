/**
 * Signing in to a person's own web API in the browser (OAuth 2 authorization code with PKCE, RFC 6749 and 7636). The person gives as
 * little as possible: the addresses are read from the API's description or from what the service publishes about itself (RFC 8414 and
 * 9728), and a service that takes new apps by itself (RFC 7591) needs no app id either. Nothing here stores or logs anything; every
 * request goes through the caller's guarded network step.
 */
import { createHash } from 'node:crypto';
import { publicHttpsUrl } from '../../security/egress/urlPolicy.js';
import { tokenAnswer, type TokenAnswer } from './customApiSignIn.js';
import { looksLikeXml, xmlToData } from './customApiXml.js';

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json => !!value && typeof value === 'object' && !Array.isArray(value);
const word = (value: unknown): string | undefined => (typeof value === 'string' && value ? value : undefined);
const words = (value: unknown): string[] => (Array.isArray(value) ? value.filter((one): one is string => typeof one === 'string' && !!one) : []);
const address = (value: unknown, near?: URL): string | undefined => {
  if (typeof value !== 'string' || !value) return undefined;
  try { return publicHttpsUrl(value, near).href; } catch { return undefined; }
};

export type Send = (url: URL, method: string, headers: Record<string, string>, body?: Buffer) => Promise<{ statusCode: number; contentType: string; text: string }>;
export interface SignInService { authorizeUrl: string; tokenUrl: string; registrationUrl?: string; revokeUrl?: string; issuer?: string; scope?: string; secretInForm?: boolean; /** It gives a lasting sign-in when asked for "offline_access". */ lasting?: boolean }

/** What an answer of a sign-in service says, in any of the forms such services write. */
export function answerData(answer: { contentType: string; text: string }): unknown {
  try { return JSON.parse(answer.text) as unknown; } catch { /* another form */ }
  if (looksLikeXml(answer.contentType, answer.text)) return xmlToData(answer.text);
  if (/x-www-form-urlencoded/i.test(answer.contentType) || /^[\w-]+=[^\s<>&]*(?:&[\w-]+=[^\s<>&]*)+$/.test(answer.text.trim())) return Object.fromEntries(new URLSearchParams(answer.text.trim()));
  return answer.text;
}

/** The browser sign-in the API's own description names. */
export function describedService(spec: unknown, base: URL): SignInService | undefined {
  if (!isRecord(spec)) return undefined;
  const schemes = isRecord(spec.components) && isRecord(spec.components.securitySchemes) ? spec.components.securitySchemes : isRecord(spec.securityDefinitions) ? spec.securityDefinitions : {};
  for (const one of Object.values(schemes)) {
    if (!isRecord(one)) continue;
    const flow = isRecord(one.flows) && isRecord(one.flows.authorizationCode) ? one.flows.authorizationCode : one.flow === 'accessCode' ? one : undefined;
    const authorizeUrl = address(flow?.authorizationUrl, base), tokenUrl = address(flow?.tokenUrl, base);
    if (authorizeUrl && tokenUrl) return { authorizeUrl, tokenUrl, ...(isRecord(flow?.scopes) && Object.keys(flow.scopes).length ? { scope: Object.keys(flow.scopes).join(' ') } : {}) };
  }
  return undefined;
}

/** The sign-in service the API publishes for itself, or the one at another address of it. */
export async function publishedService(base: URL, send: Send, also: readonly string[] = []): Promise<SignInService | undefined> {
  const get = async (at: string): Promise<Json> => {
    try { const answer = await send(publicHttpsUrl(at), 'GET', { Accept: 'application/json' }); const said = answer.statusCode === 200 ? JSON.parse(answer.text) as unknown : {}; return isRecord(said) ? said : {}; } catch { return {}; }
  };
  const path = base.pathname.replace(/\/+$/, '');
  const resources = await Promise.all([...new Set([`${base.origin}/.well-known/oauth-protected-resource${path}`, `${base.origin}/.well-known/oauth-protected-resource`])].map(get));
  const issuers = [...new Set([...resources.flatMap(one => words(one.authorization_servers)), base.origin + path, base.origin, ...also])].slice(0, 6);
  const found = await Promise.all(issuers.map(async issuer => {
    const at = address(issuer);
    if (!at) return undefined;
    const url = new URL(at), tail = url.pathname.replace(/\/+$/, '');
    const answers = await Promise.all([...new Set([`${url.origin}/.well-known/oauth-authorization-server${tail}`, `${url.origin}${tail}/.well-known/openid-configuration`])].map(get));
    const said = answers.find(one => address(one.authorization_endpoint) && address(one.token_endpoint));
    if (!said) return undefined;
    const ways = words(said.token_endpoint_auth_methods_supported);
    return { authorizeUrl: address(said.authorization_endpoint)!, tokenUrl: address(said.token_endpoint)!, registrationUrl: address(said.registration_endpoint), ...(address(said.revocation_endpoint) ? { revokeUrl: address(said.revocation_endpoint) } : {}), issuer: word(said.issuer), ...(words(said.scopes_supported).includes('offline_access') ? { lasting: true } : {}),
      ...(ways.length && !ways.includes('client_secret_basic') ? { secretInForm: true } : {}) } satisfies SignInService;
  }));
  const service = found.find(Boolean);
  const wanted = resources.flatMap(one => words(one.scopes_supported));
  // Without this one many services end the sign-in after an hour.
  const scope = [...new Set([...wanted, ...(wanted.length && service?.lasting ? ['offline_access'] : [])])].join(' ');
  return service ? { ...service, ...(scope ? { scope } : {}) } : undefined;
}

export interface SignInApp { clientId: string; clientSecret?: string }
/** Makes Xroga known to a service that takes new apps by itself. */
export async function registerApp(service: SignInService, returnUrl: string, send: Send): Promise<SignInApp | undefined> {
  if (!service.registrationUrl) return undefined;
  const ask = { client_name: 'Xroga', redirect_uris: [returnUrl], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none', ...(service.scope ? { scope: service.scope } : {}) };
  for (const token_endpoint_auth_method of ['none', 'client_secret_post']) {
    const answer = await send(publicHttpsUrl(service.registrationUrl), 'POST', { 'Content-Type': 'application/json', Accept: 'application/json' }, Buffer.from(JSON.stringify({ ...ask, token_endpoint_auth_method })));
    let said: unknown;
    try { said = JSON.parse(answer.text); } catch { /* not JSON */ }
    const clientId = isRecord(said) ? word(said.client_id) : undefined;
    if (answer.statusCode >= 200 && answer.statusCode < 300 && clientId) { const clientSecret = isRecord(said) ? word(said.client_secret) : undefined; return { clientId, ...(clientSecret ? { clientSecret } : {}) }; }
    if (answer.statusCode !== 400) return undefined;
  }
  return undefined;
}

/** The page of the service where the person signs in. */
export function signInPage(service: SignInService, app: SignInApp, input: { returnUrl: string; state: string; verifier: string; scope?: string; again?: boolean }): string {
  const url = publicHttpsUrl(service.authorizeUrl);
  const said = { response_type: 'code', client_id: app.clientId, redirect_uri: input.returnUrl, state: input.state, code_challenge: createHash('sha256').update(input.verifier).digest('base64url'), code_challenge_method: 'S256', ...(input.scope ? { scope: input.scope } : {}) };
  for (const [name, value] of Object.entries(said)) url.searchParams.set(name, value);
  // Google gives a lasting sign-in only when asked like this, and a second one only after asking the person; services that do not know the words must ignore them.
  if (!url.searchParams.has('access_type')) url.searchParams.set('access_type', 'offline');
  if (input.again && !url.searchParams.has('prompt')) url.searchParams.set('prompt', 'consent');
  return url.href;
}

/** Trades a code, or the token kept for the next sign-in, for a new token. A refusal comes back without one. */
export async function askForToken(service: Pick<SignInService, 'tokenUrl' | 'secretInForm'>, app: SignInApp, what: Record<string, string>, send: Send): Promise<TokenAnswer & { statusCode: number }> {
  const form = new URLSearchParams({ ...what, client_id: app.clientId }), type = { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' };
  const ask = async (headers: Record<string, string>) => {
    const answer = await send(publicHttpsUrl(service.tokenUrl), 'POST', { ...type, ...headers }, Buffer.from(form.toString()));
    const good = answer.statusCode >= 200 && answer.statusCode < 300 ? tokenAnswer(answerData(answer)) : { seconds: 0 };
    return { ...good, statusCode: answer.statusCode };
  };
  if (app.clientSecret && !service.secretInForm) {
    const first = await ask({ Authorization: `Basic ${Buffer.from(`${encodeURIComponent(app.clientId)}:${encodeURIComponent(app.clientSecret)}`).toString('base64')}` });
    // Some take the secret only inside the form; one of them says so with a plain 200.
    if (first.token || first.statusCode >= 500) return first;
  }
  if (app.clientSecret) form.set('client_secret', app.clientSecret);
  return ask({});
}

/** Ends a sign-in at the service (RFC 7009). It answers 200 also for a token it no longer knows, so nothing is read from the answer. */
export async function endSignIn(service: { revokeUrl: string; secretInForm?: boolean }, app: SignInApp, token: string, kind: 'refresh_token' | 'access_token', send: Send): Promise<void> {
  const form = new URLSearchParams({ token, token_type_hint: kind, client_id: app.clientId }), basic = app.clientSecret && !service.secretInForm;
  if (app.clientSecret && !basic) form.set('client_secret', app.clientSecret);
  await send(publicHttpsUrl(service.revokeUrl), 'POST', { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json',
    ...(basic ? { Authorization: `Basic ${Buffer.from(`${encodeURIComponent(app.clientId)}:${encodeURIComponent(app.clientSecret!)}`).toString('base64')}` } : {}) }, Buffer.from(form.toString()));
}
