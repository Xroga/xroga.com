/**
 * The one list of secret-key formats, for everything the server checks before code leaves it. Each rule says what kind
 * of key it is and on which line, never the key itself. Builder's own guard runs in the browser and keeps its list in
 * frontend/src/lib/browserBuilder/guards.ts; secretSamples.json, beside this file, holds both to the same samples.
 */
export interface SecretRule { label: string; re: RegExp }

/** Formats that name their provider and are never public, so ordinary text and code cannot be mistaken for them. */
const UNMISTAKABLE: ReadonlyArray<[label: string, source: string]> = [
  ['OpenAI or OpenRouter secret key', 'sk-(?:proj|svcacct|admin|or-v1)-[A-Za-z0-9_-]{20,}'],
  ['Stripe secret key', '[sr]k_live_[A-Za-z0-9]{16,}'],
  ['webhook signing secret', 'whsec_[A-Za-z0-9+/=]{24,}'],
  ['GitHub fine-grained PAT', 'github_pat_[A-Za-z0-9_]{40,}'],
  ['GitHub token', 'gh[pousr]_[A-Za-z0-9]{30,}'],
  ['GitLab token', 'glpat-[A-Za-z0-9_-]{20,}'],
  ['Slack token', 'xox[abeprs]-[A-Za-z0-9-]{20,}'],
  ['Slack webhook address', 'hooks\\.slack\\.com/services/T[A-Z0-9]{6,}/B[A-Z0-9]{6,}/[A-Za-z0-9]{20,}'],
  ['Google OAuth client secret', 'GOCSPX-[A-Za-z0-9_-]{24,}'],
  ['npm token', 'npm_[A-Za-z0-9]{36}(?![A-Za-z0-9])'],
  ['SendGrid key', 'SG\\.[A-Za-z0-9_-]{22}\\.[A-Za-z0-9_-]{43}'],
  ['Supabase secret key', 'sb_secret_[A-Za-z0-9_-]{20,}'],
  ['Supabase access token', 'sbp_[a-f0-9]{40}'],
  ['Hugging Face token', 'hf_[A-Za-z0-9]{34}(?![A-Za-z0-9])'],
  ['Replicate token', 'r8_[A-Za-z0-9]{37}(?![A-Za-z0-9])'],
  ['Resend key', 're_[A-Za-z0-9]{8}_[A-Za-z0-9]{24}(?![A-Za-z0-9])'],
  ['xAI secret key', 'xai-[A-Za-z0-9]{40,}'],
];
const START = '(?<![A-Za-z0-9_])';
/** For the check on what is sent to a model or a service. */
export const UNMISTAKABLE_SECRET = START + '(?:' + UNMISTAKABLE.map(([, source]) => source).join('|') + ')';

/** The whole block, so taking out the first line never leaves the key itself behind. */
const PRIVATE_KEY = /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----(?:[\s\S]{0,20000}?-----END (?:[A-Z]+ )*PRIVATE KEY-----)?/;

export const SECRET_RULES: readonly SecretRule[] = [
  ...UNMISTAKABLE.map(([label, source]) => ({ label, re: new RegExp(START + source) })),
  { label: 'OpenAI-style secret key', re: /sk-[a-zA-Z0-9]{20,}/ },
  { label: 'Anthropic secret key', re: /sk-ant-[a-zA-Z0-9\-_]{20,}/ },
  { label: 'xAI secret key', re: /xai-[a-zA-Z0-9]{20,}/ },
  { label: 'GitHub PAT', re: /ghp_[a-zA-Z0-9]{30,}/ },
  { label: 'Google API key', re: /AIza[0-9A-Za-z\-_]{30,}/ },
  { label: 'Private key PEM', re: PRIVATE_KEY },
  { label: 'AWS access key', re: /(?:AKIA|ASIA)[0-9A-Z]{16}/ },
  { label: 'Telegram bot token', re: /(?<!\d)\d{8,10}:AA[A-Za-z0-9_-]{33}(?![A-Za-z0-9_-])/ },
  { label: 'Supabase service role inline', re: /supabase_service_role['"]?\s*[:=]\s*['"][a-zA-Z0-9._\-]{20,}/i },
];

const JWT = /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/;
/** Supabase's older admin key is a token that says its own role. The one every local Supabase ships with is public. */
const adminKey = (token: string) => { const said = Buffer.from(token.split('.')[1]!, 'base64url').toString('utf8'); return said.includes('"service_role"') && !said.includes('"supabase-demo"'); };

const DATABASE_URL = /(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|rediss?|amqps?):\/\/[^\s:@/'"`<>]*:([^\s@/'"`<>]+)@([^\s:/'"`?<>]+)[^\s'"`<>]*/;
/** A password for this computer, a setting's name or a made-up word is how such an address is shown, not a secret. */
const realAddress = ([, password, host]: RegExpMatchArray) => !/^(?:localhost|127\.|0\.0\.0\.0|\[|db$|postgres$|mysql$|mongo(?:db)?$|redis$|host\b|.*\.local$|.*example\.)/i.test(host!)
  && !/[${}[\]%*]|^(?:password|passwd|pass|postgres|root|admin|secret|user|changeme|example|test|x+|\.+)$|your|password\b/i.test(password!);

export interface FoundSecret { label: string; line: number; start: number; end: number }

/** What a disguised piece of code says when it runs: pieces joined with +, characters written as escapes, or base64. */
const JOINED = /(["'`])[^"'`\n]{1,300}\1(?:\s*\+\s*(["'`])[^"'`\n]{1,300}\2){1,40}/g;
const ESCAPED = /(?:\\x[0-9a-f]{2}|\\u[0-9a-f]{4}|\\u\{[0-9a-f]{1,6}\}|&#x[0-9a-f]{1,6};|&#\d{1,7};){8,}/gi;
const ENCODED = /(?<![A-Za-z0-9+/=_-])[A-Za-z0-9+/_-]{24,4000}={0,2}(?![A-Za-z0-9+/=_-])/g;
const plainOf = (text: string) => text.replace(/\\x([0-9a-f]{2})|\\u\{?([0-9a-f]{1,6})\}?|&#x([0-9a-f]{1,6});|&#(\d{1,7});/gi, (_, a, b, c, d) => { const code = d ? Number(d) : Number.parseInt(a ?? b ?? c, 16); return code < 0x11_0000 ? String.fromCodePoint(code) : ''; });
const decoded = (text: string) => { const said = Buffer.from(text, 'base64').toString('latin1'); return /^[\t\n\r -~]+$/.test(said) ? said : ''; };

/** Keys that a search for the key itself does not see, without the outer quotes. Each is looked at once, so nothing is unwrapped without end. */
function disguised(text: string): Array<{ start: number; end: number; says: string }> {
  const out: Array<{ start: number; end: number; says: string }> = [];
  const add = (re: RegExp, read: (piece: string) => string) => { for (const match of text.matchAll(re)) { const says = read(match[0]); if (says.length >= 16) { const quoted = re === JOINED && match[0][0] === match[0].at(-1) ? 1 : 0; out.push({ start: match.index + quoted, end: match.index + match[0].length - quoted, says }); } } };
  if (/["'`]\s*\+\s*["'`]/.test(text)) add(JOINED, (piece) => Array.from(piece.matchAll(/(["'`])([^"'`\n]*)\1/g), (part) => part[2]).join(''));
  if (/\\[xu]|&#/.test(text)) add(ESCAPED, plainOf);
  add(ENCODED, decoded);
  return out;
}

/** Every secret in a text, by kind and place. Two rules that see the same key give one finding. */
export function findSecrets(text: string): FoundSecret[] {
  const found = openSecrets(text);
  for (const { start, end, says } of disguised(text)) {
    const inside = openSecrets(says)[0];
    if (inside && !found.some((item) => item.start < end && start < item.end)) found.push({ label: `${inside.label}, disguised`, line: 0, start, end });
  }
  // A file saved as UTF-16 and read as bytes has an empty byte between its letters.
  if (text.includes('\u0000')) {
    const places: number[] = [], kept: string[] = [];
    for (let i = 0; i < text.length; i += 1) if (text.charCodeAt(i)) { kept.push(text[i]!); places.push(i); }
    for (const item of openSecrets(kept.join(''))) {
      const start = places[item.start]!, end = places[item.end - 1]! + 1;
      if (!found.some((other) => other.start < end && start < other.end)) found.push({ ...item, start, end });
    }
  }
  found.sort((a, b) => a.start - b.start);
  let at = 0, line = 1;
  for (const item of found) { for (; at < item.start; at += 1) if (text.charCodeAt(at) === 10) line += 1; item.line = line; }
  return found;
}

function openSecrets(text: string): FoundSecret[] {
  const found: FoundSecret[] = [];
  const each = (label: string, re: RegExp, real: (match: RegExpMatchArray) => boolean = () => true) => {
    for (const match of text.matchAll(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'))) {
      if (!real(match)) continue;
      const start = match.index!, end = start + match[0].length, same = found.find((item) => item.start < end && start < item.end);
      // The longer of two overlapping findings is kept, so nothing of the key is left when it is taken out.
      if (same) { same.start = Math.min(same.start, start); same.end = Math.max(same.end, end); } else found.push({ label, line: 0, start, end });
    }
  };
  for (const { label, re } of SECRET_RULES) each(label, re);
  each('Supabase admin key', JWT, (match) => adminKey(match[0]));
  each('database address with its password', DATABASE_URL, realAddress);
  return found;
}

export function replaceSecrets(text: string, put: (found: FoundSecret, value: string) => string): string {
  let out = '', from = 0;
  for (const item of findSecrets(text)) { out += text.slice(from, item.start) + put(item, text.slice(item.start, item.end)); from = item.end; }
  return from ? out + text.slice(from) : text;
}

/** In instructions and examples a key is mostly a stand-in: a real one has varied characters and no such word in it. */
export const standIn = (value: string) => new Set(value.replace(/^[a-z]{2,}[-_]/i, '')).size < 10 || /example|your|x{6,}|placeholder|\.{3}/i.test(value);
