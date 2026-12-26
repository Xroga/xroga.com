/**
 * How a person's own web API is signed in to when one key in a header is not enough: a token fetched with a user name and password
 * or a signed statement (JWT), and requests that carry a signature (AWS Signature Version 4, OAuth 1.0a, or a recipe the API's own
 * manual gives). Everything here only computes: no network, no storage, no logging. Errors never repeat a value.
 */
import { constants, createHash, createHmac, createPrivateKey, createSign, randomBytes, sign as signWith } from 'node:crypto';

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json => !!value && typeof value === 'object' && !Array.isArray(value);

export interface ToSign { url: URL; method: string; headers: Record<string, string>; body?: Buffer }
export class SignInProblem extends Error {}

// ---------------------------------------------------------------------------------------------------------------------------
// What the person writes

export interface SignInLine { name: string; value: string; in: 'header' | 'query' }
/** One on each line: "name=value" or "Name: value". The first of the two signs decides. */
export function signInLines(text: string | undefined): SignInLine[] {
  return (text ?? '').split(/\r?\n/).filter(line => line.trim()).map(line => {
    const [, name = '', sign, value = ''] = /^\s*([^:=\s]+)\s*([:=])\s*(.*?)\s*$/.exec(line) ?? [];
    if (!sign || !/^[A-Za-z0-9_.@$[\]-]{1,200}$/.test(name) || /[\u0000]/.test(value)) throw new SignInProblem('Write each detail on its own line, as "name=value".');
    return { name, value, in: sign === '=' ? 'query' : 'header' };
  });
}
/** Puts the values into "{name}" places. A place nobody knows is left as it stands. */
export const filled = (text: string, values: Record<string, string>): string =>
  text.replace(/\{([A-Za-z0-9]+)\}/g, (whole, name: string) => (Object.prototype.hasOwnProperty.call(values, name) ? values[name]! : whole));

/** Named values as nested data: "user.name=x" is { user: { name: 'x' } }. */
export function nested(pairs: ReadonlyArray<readonly [string, string]>): Json {
  const out: Json = Object.create(null) as Json;
  for (const [name, value] of pairs) {
    const parts = name.split('.');
    let at = out;
    for (const part of parts.slice(0, -1)) { if (!isRecord(at[part])) at[part] = Object.create(null) as Json; at = at[part] as Json; }
    at[parts[parts.length - 1]!] = value;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------------
// The sign-in request and its answer

export interface SignInTry { contentType: string; body: string }
const asForm = (pairs: ReadonlyArray<readonly [string, string]>): SignInTry => ({ contentType: 'application/x-www-form-urlencoded', body: new URLSearchParams(pairs.map(([name, value]): [string, string] => [name, value])).toString() });
const asJson = (pairs: ReadonlyArray<readonly [string, string]>): SignInTry => ({ contentType: 'application/json', body: JSON.stringify(nested(pairs)) });

/**
 * The ways a sign-in is asked for with a name and password. What the person wrote, or the API's description names, is sent and nothing
 * else is guessed; a service that was not described is asked as the standard says (RFC 6749 section 4.3), then in the plain JSON most
 * others read. Few and in a fixed order, so that no account is locked by many attempts.
 */
export function passwordTries(input: { username: string; password: string; fields: readonly SignInLine[]; described?: { user: string; password: string; form: boolean } }): SignInTry[] {
  const { username, password, fields, described } = input, values = { username, password };
  const own = fields.map(one => [one.name, filled(one.value, values)] as const);
  if (fields.some(one => /\{(?:username|password)\}/.test(one.value))) return own.some(([name]) => name.includes('.')) ? [asJson(own)] : [asJson(own), asForm(own)];
  if (described) { const pairs = [[described.user, username], [described.password, password], ...own] as const; return [described.form ? asForm(pairs) : asJson(pairs)]; }
  const user = username.includes('@') ? 'email' : 'username';
  return [asForm([['grant_type', 'password'], ['username', username], ['password', password], ...own]), asJson([[user, username], ['password', password], ...own])];
}

/** The names a described sign-in gives the user name and the password, read from the description of the API. */
export function describedSignIn(spec: unknown, tokenUrl: URL, resolve: (schema: unknown) => unknown): { user: string; password: string; form: boolean } | undefined {
  if (!isRecord(spec) || !isRecord(spec.paths)) return undefined;
  const path = tokenUrl.pathname.replace(/\/+$/, '');
  const entry = Object.entries(spec.paths).filter(([name]) => name.length > 1 && path.endsWith(name.replace(/\/+$/, ''))).sort((a, b) => b[0].length - a[0].length)[0]?.[1];
  const post = isRecord(entry) ? resolve(entry.post) : undefined;
  if (!isRecord(post)) return undefined;
  const content = isRecord(post.requestBody) && isRecord(post.requestBody.content) ? post.requestBody.content : {};
  const type = Object.keys(content).find(one => /json/i.test(one)) ?? Object.keys(content).find(one => /form/i.test(one));
  const media = type ? content[type] : undefined, list = Array.isArray(post.parameters) ? post.parameters.filter(isRecord) : [];
  const fields = list.filter(one => one.in === 'formData').map(one => String(one.name));
  const schema = isRecord(media) ? media.schema : list.find(one => one.in === 'body')?.schema;
  const names = fields.length ? fields : isRecord(schema) && isRecord(schema.properties) ? Object.keys(schema.properties) : [];
  const password = names.find(name => /^(?:password|passwd|pass|pwd)$/i.test(name)) ?? names.find(name => /password/i.test(name) && !/new|confirm|repeat/i.test(name));
  const user = names.find(name => /^(?:user_?name|user|login|email|e_?mail|user_?id|account)$/i.test(name)) ?? names.find(name => /user_?name|email|login/i.test(name));
  return user && password ? { user, password, form: fields.length > 0 || !!type && /form/i.test(type) } : undefined;
}

const plainName = (name: string) => name.toLowerCase().replace(/[^a-z]/g, '');
const whenOf = (value: unknown, now: number): number => {
  const number = typeof value === 'number' ? value : typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : NaN;
  if (Number.isFinite(number)) return number > 1e12 ? (number - now) / 1000 : number > 1e9 ? number - now / 1000 : number;
  const date = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(date) ? (date - now) / 1000 : 0;
};
export interface TokenAnswer { token?: string; refresh?: string; seconds: number }
/**
 * The token in an answer, whatever the service calls it and however deep it lies, how many seconds it is good, and the token for the
 * next sign-in. A number is seconds or a moment, a date is a moment.
 */
export function tokenAnswer(answer: unknown, now = Date.now(), depth = 0): TokenAnswer {
  // Some answer with nothing but the token.
  if (depth === 0 && typeof answer === 'string') { const only = answer.trim(); return /^[\w.~+/=:-]{16,8000}$/.test(only) ? { token: only, seconds: 0 } : { seconds: 0 }; }
  if (!answer || typeof answer !== 'object' || depth > 6) return { seconds: 0 };
  const entries = Object.entries(answer);
  const named = (wanted: RegExp) => entries.find(([name, value]) => typeof value === 'string' && value && wanted.test(plainName(name)))?.[1] as string | undefined;
  const token = named(/^accesstoken$/) ?? named(/^(?:token|jwt|jwttoken|authtoken|bearertoken|apitoken)$/) ?? named(/^idtoken$/) ?? named(/^(?:sessionid|sessiontoken|session|userkey|ticket)$/)
    ?? named(/^(?!.*(?:refresh|type|csrf|expir)).*accesstoken$/);
  if (token) {
    const until = entries.find(([name]) => /^(?:expiresin|expiresinseconds|expiryseconds|accesstokenexpiresin|accesstokenvalidity)$/.test(plainName(name)))
      ?? entries.find(([name]) => /^(?:expires|expiresat|expiration|expirationdate|expirytime|expiry|exp|accesstokenexpire|accesstokenexpiresat|estimatedtimetoexpiration)$/.test(plainName(name)));
    const refresh = named(/^refreshtoken$/);
    return { token, ...(refresh ? { refresh } : {}), seconds: Math.max(0, until ? whenOf(until[1], now) : 0) };
  }
  for (const [, value] of entries) { const inner = tokenAnswer(value, now, depth + 1); if (inner.token) return inner; }
  return { seconds: 0 };
}

// ---------------------------------------------------------------------------------------------------------------------------
// JWT (RFC 7519)

const url64 = (value: string | Buffer) => Buffer.from(value).toString('base64url');
export interface JwtInput { secret: string; keyId?: string; claims: readonly SignInLine[]; seconds?: number }
/** A key file of a service (Google and others who write the same) holds everything a sign-in needs. */
export function keyFile(text: string): { secret: string; keyId?: string; issuer?: string; tokenUrl?: string } | undefined {
  try {
    const file = JSON.parse(text) as Json;
    const word = (name: string) => (typeof file[name] === 'string' && file[name] ? file[name] as string : undefined);
    const secret = word('private_key');
    return secret ? { secret, keyId: word('private_key_id'), issuer: word('client_email') ?? word('client_id'), tokenUrl: word('token_uri') } : undefined;
  } catch { return undefined; }
}
/** A signed statement. The kind of key decides the signature: a private key signs with it, anything else is a shared secret. */
export function signedJwt(input: JwtInput, now = Date.now()): string {
  const { secret, keyId, claims, seconds = 300 } = input, issued = Math.floor(now / 1000);
  const payload: Json = { iat: issued, exp: issued + seconds }, header: Json = { alg: 'HS256', typ: 'JWT', ...(keyId ? { kid: keyId } : {}) };
  for (const { name, value } of claims) {
    const said = filled(value, { now: String(issued), nonce: randomBytes(16).toString('hex') });
    payload[name] = /^\s*[[{]/.test(said) ? (() => { try { return JSON.parse(said) as unknown; } catch { return said; } })() : /^(?:iat|exp|nbf)$/.test(name) && /^\d+$/.test(said) ? Number(said) : said;
  }
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(secret)) {
    let key;
    try { key = createPrivateKey(secret.replace(/\\n/g, '\n')); } catch { throw new SignInProblem('The private key could not be read. Paste the whole file, from BEGIN to END.'); }
    const kind = key.asymmetricKeyType, curve = key.asymmetricKeyDetails?.namedCurve;
    const alg = kind === 'rsa' ? 'RS256' : kind === 'ed25519' ? 'EdDSA' : curve === 'secp384r1' ? 'ES384' : curve === 'secp521r1' ? 'ES512' : curve === 'secp256k1' ? 'ES256K' : 'ES256';
    const text = `${url64(JSON.stringify({ ...header, alg }))}.${url64(JSON.stringify(payload))}`;
    const made = alg === 'EdDSA' ? signWith(null, Buffer.from(text), key)
      : createSign(alg === 'ES384' ? 'sha384' : alg === 'ES512' ? 'sha512' : 'sha256').update(text).sign(kind === 'rsa' ? key : { key, dsaEncoding: 'ieee-p1363' });
    return `${text}.${made.toString('base64url')}`;
  }
  // Ghost writes the id of the key before the secret, "id:secret", and the secret in hex.
  const pair = /^([0-9a-f]{24}):([0-9a-f]{64})$/.exec(secret);
  if (pair) header.kid = pair[1];
  const text = `${url64(JSON.stringify(header))}.${url64(JSON.stringify(payload))}`;
  return `${text}.${createHmac('sha256', pair ? Buffer.from(pair[2]!, 'hex') : secret).update(text).digest('base64url')}`;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Signed requests

/** Percent-encoding as RFC 3986 lays down, which both AWS and OAuth 1 ask for. */
const strict = (text: string) => encodeURIComponent(text).replace(/[!'()*]/g, sign => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`);
const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const byPair = (a: readonly [string, string], b: readonly [string, string]) => order(a[0], b[0]) || order(a[1], b[1]);
const sha256 = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const put = (headers: Record<string, string>, name: string, value: string) => {
  for (const one of Object.keys(headers)) if (one.toLowerCase() === name.toLowerCase()) delete headers[one];
  headers[name] = value;
};

/** The service and the region an Amazon address names. One without a region is served from us-east-1. */
export function awsPlace(host: string): { service?: string; region?: string } {
  const [, front] = /^(.+)\.amazonaws\.com(?:\.cn)?$/.exec(host.toLowerCase()) ?? [];
  if (!front) return {};
  const parts = front.split('.'), at = parts.findIndex(part => /^[a-z]{2}(?:-[a-z]+)+-\d$/.test(part));
  const region = at >= 0 ? parts[at]! : 'us-east-1', service = parts[at > 0 ? at - 1 : parts.length - 1]!;
  return { region, service: /^s3(?:-|$)/.test(service) ? 's3' : service === 'email' ? 'ses' : service };
}
export interface AwsInput { keyId: string; secret: string; sessionToken?: string; region?: string; service?: string }
/** AWS Signature Version 4, also what storage services that speak S3 read. */
export function signAws(req: ToSign, input: AwsInput, now = new Date()): Record<string, string> {
  const place = awsPlace(req.url.hostname), region = input.region || place.region || 'auto', service = input.service || place.service || 's3';
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, ''), day = stamp.slice(0, 8), content = sha256(req.body ?? '');
  const headers = { ...req.headers };
  put(headers, 'X-Amz-Date', stamp);
  if (service === 's3') put(headers, 'X-Amz-Content-Sha256', content);
  if (input.sessionToken) put(headers, 'X-Amz-Security-Token', input.sessionToken);
  const signed = [...Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value.trim().replace(/\s+/g, ' ')] as const), ['host', req.url.host] as const].sort(byPair);
  const names = signed.map(([name]) => name).join(';');
  // Every service but S3 signs the path with its percent signs written once more.
  const path = req.url.pathname.split('/').map(part => { let raw = part; try { raw = decodeURIComponent(part); } catch { /* as it stands */ } return service === 's3' ? strict(raw) : strict(strict(raw)); }).join('/') || '/';
  const query = [...req.url.searchParams].map(([name, value]) => [strict(name), strict(value)] as const).sort(byPair).map(pair => pair.join('=')).join('&');
  const canonical = [req.method, path, query, ...signed.map(([name, value]) => `${name}:${value}`), '', names, content].join('\n');
  const scope = `${day}/${region}/${service}/aws4_request`;
  const key = [region, service, 'aws4_request'].reduce<Buffer>((made, part) => createHmac('sha256', made).update(part).digest(), createHmac('sha256', `AWS4${input.secret}`).update(day).digest());
  const signature = createHmac('sha256', key).update(['AWS4-HMAC-SHA256', stamp, scope, sha256(canonical)].join('\n')).digest('hex');
  put(headers, 'Authorization', `AWS4-HMAC-SHA256 Credential=${input.keyId}/${scope}, SignedHeaders=${names}, Signature=${signature}`);
  return headers;
}

export interface Oauth1Input { consumerKey: string; consumerSecret: string; token?: string; tokenSecret?: string; realm?: string; method?: string }
export const OAUTH1_METHODS = ['HMAC-SHA1', 'HMAC-SHA256', 'PLAINTEXT'] as const;
/** OAuth 1.0a (RFC 5849), with a token the person already has or with none. */
export function signOauth1(req: ToSign, input: Oauth1Input, now = Date.now(), nonce = randomBytes(16).toString('hex')): Record<string, string> {
  const method = input.method || 'HMAC-SHA1';
  const own: Array<[string, string]> = [['oauth_consumer_key', input.consumerKey], ['oauth_nonce', nonce], ['oauth_signature_method', method],
    ['oauth_timestamp', String(Math.floor(now / 1000))], ...(input.token ? [['oauth_token', input.token] as [string, string]] : []), ['oauth_version', '1.0']];
  const form = Object.entries(req.headers).some(([name, value]) => name.toLowerCase() === 'content-type' && /^application\/x-www-form-urlencoded/i.test(value));
  const all = [...own, ...req.url.searchParams, ...(form && req.body ? new URLSearchParams(req.body.toString('utf8')) : [])].map(([name, value]) => [strict(name!), strict(value!)] as const).sort(byPair);
  const base = [req.method, strict(req.url.origin + req.url.pathname), strict(all.map(pair => pair.join('=')).join('&'))].join('&');
  const key = `${strict(input.consumerSecret)}&${strict(input.tokenSecret ?? '')}`;
  const signature = method === 'PLAINTEXT' ? key : createHmac(method === 'HMAC-SHA256' ? 'sha256' : 'sha1', key).update(base).digest('base64');
  const said = [...(input.realm ? [['realm', input.realm] as const] : []), ...own, ['oauth_signature', signature] as const].map(([name, value]) => `${name}="${name === 'realm' ? value.replace(/["\\\r\n]/g, '') : strict(value)}"`);
  const headers = { ...req.headers };
  put(headers, 'Authorization', `OAuth ${said.join(', ')}`);
  return headers;
}

export const SIGNATURE_KINDS = ['hmac-sha256', 'hmac-sha512', 'hmac-sha1', 'hmac-md5', 'sha256', 'sha1', 'md5', 'rsa-sha256'] as const;
export const SIGNATURE_FORMS = ['hex', 'base64', 'base64url', 'base64 of hex'] as const;
export interface RecipeInput {
  secret: string; keyId?: string; /** What is signed, with places such as {timestamp}{method}{path}{body}. */ text: string;
  kind: typeof SIGNATURE_KINDS[number]; form: typeof SIGNATURE_FORMS[number]; /** The secret is written in base64 and signs as its bytes. */ secretInBase64?: boolean;
  /** Where the signature and what goes with it are sent: "Name: value" in a header, "name=value" in the address. */
  lines: readonly SignInLine[];
}
/** A signature by the recipe in the API's own manual. What stands in the address without the signature is there before it is signed. */
export function signByRecipe(req: ToSign, input: RecipeInput, now = Date.now(), nonce = randomBytes(16).toString('hex')): { url: URL; headers: Record<string, string> } {
  const url = new URL(req.url.href), headers = { ...req.headers }, body = req.body ?? Buffer.alloc(0), iso = new Date(now).toISOString();
  const values: Record<string, string> = { key: input.keyId ?? '', secret: input.secret, timestamp: String(Math.floor(now / 1000)), timestampMs: String(now), iso, isoSeconds: iso.replace(/\.\d{3}/, ''),
    nonce, method: req.method, host: url.host, path: url.pathname, body: body.toString('utf8'), bodySha256: sha256(body), bodySha256Base64: createHash('sha256').update(body).digest('base64'), bodyMd5: createHash('md5').update(body).digest('hex'), bodyMd5Base64: createHash('md5').update(body).digest('base64') };
  const send = (line: SignInLine) => {
    const value = filled(line.value, values).replace(/[\r\n]/g, '');
    if (line.in === 'query') url.searchParams.set(line.name, value); else put(headers, line.name, value);
  };
  const signs = (line: SignInLine) => line.value.includes('{signature}');
  input.lines.filter(line => !signs(line)).forEach(send);
  const query = url.search.slice(1);
  Object.assign(values, { query, sortedQuery: query.split('&').sort(order).join('&'), pathWithQuery: url.pathname + url.search, url: url.href });
  const text = filled(input.text.replace(/\\n/g, '\n'), values);
  let made: Buffer;
  if (input.kind === 'rsa-sha256') {
    try { made = createSign('sha256').update(text).sign({ key: createPrivateKey(input.secret.replace(/\\n/g, '\n')), padding: constants.RSA_PKCS1_PADDING }); } catch { throw new SignInProblem('The private key could not be read. Paste the whole file, from BEGIN to END.'); }
  } else if (input.kind.startsWith('hmac-')) made = createHmac(input.kind.slice(5), input.secretInBase64 ? Buffer.from(input.secret, 'base64') : input.secret).update(text).digest();
  else made = createHash(input.kind).update(text).digest();
  values.signature = input.form === 'base64 of hex' ? Buffer.from(made.toString('hex')).toString('base64') : made.toString(input.form);
  input.lines.filter(signs).forEach(send);
  return { url, headers };
}
