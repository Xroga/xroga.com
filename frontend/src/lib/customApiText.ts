// Pure types and wording for custom APIs (RFC-005); no browser or network imports, so tests can load it.
/** A custom API the person connected (RFC-005). The server never sends the key, only whether one is saved. */
export type CustomApiAuthStyle = 'bearer' | 'header' | 'query' | 'basic' | 'oauth2' | 'none';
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
}

export const CUSTOM_API_AUTH_CHOICES: Array<{ value: CustomApiAuthStyle; label: string; needsName: boolean }> = [
  { value: 'bearer', label: 'As a Bearer token (most APIs)', needsName: false },
  { value: 'header', label: 'In a header I name', needsName: true },
  { value: 'query', label: 'In the address, as a parameter I name', needsName: true },
  { value: 'basic', label: 'As user:password (Basic)', needsName: false },
  { value: 'oauth2', label: 'Sign in with a client id and secret (OAuth 2)', needsName: false },
  { value: 'none', label: 'No key needed', needsName: false },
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
