// Pure types and wording for custom APIs (RFC-005); no browser or network imports, so tests can load it.
/** A custom API the person connected (RFC-005). The server never sends the key, only whether one is saved. */
export type CustomApiAuthStyle = 'bearer' | 'header' | 'query' | 'basic' | 'oauth2' | 'none' | 'password' | 'jwt' | 'aws' | 'oauth1' | 'signature' | 'browser' | 'mailbox';
export interface SafeCustomApi {
  id: string;
  toolkit: string;
  name: string;
  host: string;
  authStyle: CustomApiAuthStyle;
  hasKey: boolean;
  operations: Array<{ title: string; kind: 'reads' | 'changes' | 'asks first' | 'not offered' }>;
  /** Only right after connecting: the API answered a first test read with "not signed in". */
  keyRefused?: true;
  /** The person still has to sign in at the service, or has to sign in again. */
  needsSignIn?: true;
  /** Only right after connecting: the page of the service to sign in on. */
  signInUrl?: string;
}
export interface CustomApiInput {
  name: string;
  baseUrl: string;
  specText?: string;
  specUrl?: string;
  authStyle: CustomApiAuthStyle;
  authName?: string;
  apiKey?: string;
  /** One on each line: "Name: value" or "name=value". */
  moreKeys?: string;
  tokenUrl?: string;
  clientId?: string;
  scope?: string;
  /** What the other ways of signing in want; see customApiFields. */
  signIn?: Record<string, string | boolean>;
}

export interface CustomApiField {
  name: string;
  label: string;
  /** Sent beside the name of the API instead of inside "signIn". */
  top?: true;
  required?: true;
  kind?: 'lines' | 'check';
  options?: readonly string[];
  placeholder?: string;
  hint?: string;
}
/** What each way of signing in asks for. The required ones are shown; the others wait under "More details". */
export const customApiFields: Partial<Record<CustomApiAuthStyle, readonly CustomApiField[]>> = {
  oauth2: [
    { name: 'tokenUrl', top: true, required: true, label: 'Token address', placeholder: 'https://auth.example.com/oauth/token' },
    { name: 'clientId', top: true, required: true, label: 'Client id' },
    { name: 'scope', top: true, label: 'Scope' },
  ],
  password: [
    { name: 'tokenUrl', top: true, required: true, label: 'Sign-in address', placeholder: 'https://api.example.com/auth/login', hint: 'Where the API gives a token for a user name and password.' },
    { name: 'username', required: true, label: 'User name or email' },
    { name: 'fields', kind: 'lines', label: 'What the sign-in is sent', placeholder: 'login={username}\npass={password}\ncompany=12', hint: 'Only if the API wants other names or more details. One on each line.' },
    { name: 'tokenHeader', label: 'Where the token goes', placeholder: 'X-Auth-Token: {token}', hint: 'Empty: as a Bearer token.' },
  ],
  jwt: [
    { name: 'keyId', label: 'Key id' },
    { name: 'clientId', top: true, label: 'Issuer or client id' },
    { name: 'claims', kind: 'lines', label: 'What the token says', placeholder: 'aud=appstoreconnect-v1\nsub=user@example.com', hint: 'One on each line. The time it was made and when it ends are added.' },
    { name: 'tokenUrl', top: true, label: 'Token address', placeholder: 'https://auth.example.com/token', hint: 'Only if the API trades the signed token for another one.' },
    { name: 'scope', top: true, label: 'Scope' },
    { name: 'tokenHeader', label: 'Where the token goes', placeholder: 'Authorization: Bearer {token}' },
  ],
  aws: [
    { name: 'clientId', top: true, required: true, label: 'Access key id' },
    { name: 'region', label: 'Region', placeholder: 'us-east-1', hint: 'Empty: read from the address.' },
    { name: 'service', label: 'Service', placeholder: 's3', hint: 'Empty: read from the address.' },
    { name: 'sessionToken', label: 'Session token' },
  ],
  oauth1: [
    { name: 'clientId', top: true, required: true, label: 'Consumer key' },
    { name: 'token', label: 'Access token' },
    { name: 'tokenSecret', label: 'Token secret' },
    { name: 'method', label: 'Signed with', options: ['HMAC-SHA1', 'HMAC-SHA256', 'PLAINTEXT'] },
    { name: 'realm', label: 'Realm or account id' },
  ],
  signature: [
    { name: 'text', required: true, label: 'What is signed', placeholder: '{timestamp}{method}{pathWithQuery}{body}', hint: 'As the manual of the API says. Places you can use: {timestamp} {timestampMs} {iso} {nonce} {method} {host} {path} {query} {pathWithQuery} {body} {bodySha256} {key}.' },
    { name: 'lines', required: true, kind: 'lines', label: 'Where it is sent', placeholder: 'X-Api-Key: {key}\nX-Timestamp: {timestamp}\nX-Signature: {signature}', hint: '\u201cName: value\u201d goes in a header, \u201cname=value\u201d in the address.' },
    { name: 'clientId', top: true, label: 'Key id' },
    { name: 'kind', label: 'Signed with', options: ['hmac-sha256', 'hmac-sha512', 'hmac-sha1', 'hmac-md5', 'sha256', 'sha1', 'md5', 'rsa-sha256'] },
    { name: 'form', label: 'Written as', options: ['hex', 'base64', 'base64url', 'base64 of hex'] },
    { name: 'secretInBase64', kind: 'check', label: 'The secret is written in base64' },
  ],
  browser: [
    { name: 'clientId', top: true, label: 'Client id', hint: 'Only for a service that wants its own app.' },
    { name: 'authorizeUrl', label: 'Sign-in address', hint: 'Empty: Xroga looks for it itself.' },
    { name: 'tokenUrl', top: true, label: 'Token address', hint: 'Empty: Xroga looks for it itself.' },
    { name: 'scope', top: true, label: 'Scope' },
  ],
  mailbox: [
    { name: 'username', required: true, label: 'Email address', placeholder: 'you@yourcompany.com' },
    { name: 'clientId', top: true, label: 'User name', hint: 'Only if you sign in to your mail with something other than your address.' },
    { name: 'imapServer', label: 'Server that reads mail (IMAP)', placeholder: 'imap.yourcompany.com', hint: 'Empty: Xroga looks for it itself.' },
    { name: 'smtpServer', label: 'Server that sends mail (SMTP)', placeholder: 'smtp.yourcompany.com', hint: 'Empty: Xroga looks for it itself.' },
  ],
};
/** The secret of each way, and whether it may be written on several lines. Browser sign-in needs one only for some apps. */
export function customApiSecret(style: CustomApiAuthStyle): { label: string; severalLines?: true; optional?: true } | null {
  if (style === 'none') return null;
  return ({
    basic: { label: 'User name and password, as user:password' },
    oauth2: { label: 'Client secret' },
    password: { label: 'Password' },
    jwt: { label: 'Private key, key file or secret', severalLines: true },
    aws: { label: 'Secret access key' },
    oauth1: { label: 'Consumer secret' },
    signature: { label: 'Secret or private key', severalLines: true },
    browser: { label: 'Client secret', optional: true },
    mailbox: { label: 'Password or app password' },
  } as Partial<Record<CustomApiAuthStyle, { label: string; severalLines?: true; optional?: true }>>)[style] ?? { label: 'Your key' };
}
/** Only what belongs to the chosen way is sent, so nothing typed for another way goes along. */
export function customApiSignInInput(style: CustomApiAuthStyle, typed: Readonly<Record<string, string | boolean>>): Pick<CustomApiInput, 'tokenUrl' | 'clientId' | 'scope' | 'signIn'> {
  const top: Record<string, string> = {}, inside: Record<string, string | boolean> = {};
  for (const one of customApiFields[style] ?? []) {
    const value = typed[one.name];
    if (value === undefined || value === false || (typeof value === 'string' && !value.trim())) continue;
    if (one.top) top[one.name] = String(value).trim(); else inside[one.name] = typeof value === 'string' && !one.kind ? value.trim() : value;
  }
  return { ...top, ...(Object.keys(inside).length ? { signIn: inside } : {}) };
}

export const CUSTOM_API_AUTH_CHOICES: Array<{ value: CustomApiAuthStyle; label: string; needsName: boolean }> = [
  { value: 'bearer', label: 'As a Bearer token (most APIs)', needsName: false },
  { value: 'header', label: 'In a header I name', needsName: true },
  { value: 'query', label: 'In the address, as a parameter I name', needsName: true },
  { value: 'basic', label: 'As user:password (Basic)', needsName: false },
  { value: 'browser', label: 'Sign in in the browser', needsName: false },
  { value: 'password', label: 'Get a token with a user name and password', needsName: false },
  { value: 'oauth2', label: 'Sign in with a client id and secret (OAuth 2)', needsName: false },
  { value: 'jwt', label: 'With a signed token (JWT) or a key file', needsName: false },
  { value: 'aws', label: 'Signed for Amazon Web Services or S3 storage', needsName: false },
  { value: 'oauth1', label: 'Signed with OAuth 1', needsName: false },
  { value: 'signature', label: 'Signed as the API\u2019s manual says', needsName: false },
  { value: 'none', label: 'No key needed', needsName: false },
  { value: 'mailbox', label: 'It is a mailbox (any email provider)', needsName: false },
];

/** "customapi_1234567890" is shown as "Your API"; the card's own sentence names the API. */
export function isCustomApiToolkit(toolkit: string): boolean {
  return /^customapi_\d{10}$/.test(toolkit);
}

/** A short plain count of what an API can do in chat, for its row on the Plugins page. */
export function customApiAbilities(api: Pick<SafeCustomApi, 'operations'>): string {
  const count = (kind: SafeCustomApi['operations'][number]['kind']) => api.operations.filter((op) => op.kind === kind).length;
  const parts = [
    count('reads') ? `${count('reads')} to read` : '',
    count('changes') ? `${count('changes')} to change` : '',
    count('asks first') ? `${count('asks first')} that always ask first` : '',
    count('not offered') ? `${count('not offered')} payment actions not offered` : '',
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : 'No actions found';
}
