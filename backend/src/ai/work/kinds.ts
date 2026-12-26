/**
 * Known kinds of values: account numbers, codes, addresses and dates that have a form, and often a check digit, of their
 * own. It says whether a value is written right, never whether the account, book or person behind it exists. Studied in
 * Batch 7 (Great Expectations, ERPNext, Odoo); the code is Xroga's own.
 */
import { ibanIsRight } from './moneyFiles.js';
import { checkDigit } from './warehouse.js';

interface Kind { form: RegExp | ((text: string) => boolean); check?: (text: string) => boolean; /** So loose that it says little when nobody asked for it. */ weak?: true; /** Spaces and dashes are only for reading. */ tight?: true }
const luhn = (digits: string) => [...digits].reverse().reduce((sum, one, index) => { const twice = Number(one) * (index % 2 ? 2 : 1); return sum + (twice > 9 ? twice - 9 : twice); }, 0) % 10 === 0;
const weighed = (digits: string, weights: readonly number[]) => weights.reduce((sum, weight, index) => sum + weight * Number(digits[index]), 0);
const barcode = (digits: string) => checkDigit(digits.slice(0, -1)) === Number(digits.at(-1));
const parsed = (text: string): unknown => { try { return JSON.parse(text); } catch { return undefined; } };
/** The check digit of Aadhaar (Verhoeff), which also finds two digits written the wrong way round. */
const verhoeff = (digits: string) => {
  const turn = [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], flip = (a: number, b: number) => (a < 5 ? (b < 5 ? (a + b) % 5 : 5 + (a + b) % 5) : b < 5 ? 5 + (a - b + 5) % 5 : (a - b + 5) % 5);
  return [...digits].reverse().reduce((sum, one, index) => { let digit = Number(one); for (let step = index % 8; step > 0; step -= 1) digit = turn[digit]!; return flip(sum, digit); }, 0) === 0;
};
const gstin = (text: string) => { const signs = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', sum = [...text.slice(0, 14)].reduce((held, one, index) => { const part = signs.indexOf(one) * (index % 2 ? 2 : 1); return held + Math.floor(part / 36) + part % 36; }, 0); return signs[(36 - sum % 36) % 36] === text[14]; };
const cpf = (text: string) => !/^(\d)\1+$/.test(text) && [9, 10].every((size) => { const rest = Array.from({ length: size }, (_, index) => (size + 1 - index) * Number(text[index])).reduce((a, b) => a + b, 0) * 10 % 11 % 10; return rest === Number(text[size]); });
const cnpj = (text: string) => !/^(\d)\1+$/.test(text) && [12, 13].every((size) => { const rest = weighed(text, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2].slice(13 - size)) % 11; return (rest < 2 ? 0 : 11 - rest) === Number(text[size]); });
const isin = (text: string) => luhn([...text].map((one) => parseInt(one, 36)).join(''));
const isbn10 = (text: string) => (weighed(text.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]) + (text[9] === 'X' ? 10 : Number(text[9]))) % 11 === 0;
const eleven = (text: string) => { let sum = 0; for (const one of text.slice(0, -1)) sum = (sum + Number(one)) * 2; const digit = (12 - sum % 11) % 11; return (digit === 10 ? 'X' : String(digit)) === text.at(-1); };
const issn = (text: string) => { const rest = (11 - weighed(text, [8, 7, 6, 5, 4, 3, 2]) % 11) % 11; return (rest === 10 ? 'X' : String(rest)) === text[7]; };
const ip4 = (text: string) => /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/.test(text);
const ip6 = (text: string) => { if (!/^[\da-f:.]+$/i.test(text) || !text.includes(':')) return false; try { return new URL(`http://[${text}]/`).hostname.length > 2; } catch { return false; } };
const named = (type: 'region' | 'language', code: string) => { try { const found = new Intl.DisplayNames(['en'], { type, fallback: 'none' }).of(code); return Boolean(found) && !/unknown|pseudo/i.test(found!); } catch { return false; } };
const domain = (text: string) => text.length <= 253 && /^(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+(?:\p{L}{2,63}|xn--[a-z\d-]+)$/iu.test(text);
const email = (text: string) => { const at = text.lastIndexOf('@'); return at > 0 && at <= 64 && /^[^\s@"(),:;<>[\]\\]+$/.test(text.slice(0, at)) && !/^\.|\.\.|\.$/.test(text.slice(0, at)) && domain(text.slice(at + 1)); };
const VAT: Record<string, string> = { AT: 'U\\d{8}', BE: '[01]\\d{9}', BG: '\\d{9,10}', CY: '\\d{8}[A-Z]', CZ: '\\d{8,10}', DE: '\\d{9}', DK: '\\d{8}', EE: '\\d{9}', EL: '\\d{9}', ES: '[A-Z\\d]\\d{7}[A-Z\\d]', FI: '\\d{8}', FR: '[A-HJ-NP-Z\\d]{2}\\d{9}', GB: '(?:\\d{9}|\\d{12}|(?:GD|HA)\\d{3})', HR: '\\d{11}', HU: '\\d{8}', IE: '(?:\\d{7}[A-Z]{1,2}|\\d[A-Z+*]\\d{5}[A-Z])', IT: '\\d{11}', LT: '(?:\\d{9}|\\d{12})', LU: '\\d{8}', LV: '\\d{11}', MT: '\\d{8}', NL: '\\d{9}B\\d{2}', PL: '\\d{10}', PT: '\\d{9}', RO: '\\d{2,10}', SE: '\\d{12}', SI: '\\d{8}', SK: '\\d{10}', XI: '\\d{9}' };
const THROWAWAY = new Set(['mailinator.com', 'guerrillamail.com', '10minutemail.com', 'tempmail.com', 'temp-mail.org', 'yopmail.com', 'trashmail.com', 'sharklasers.com', 'getnada.com', 'dispostable.com', 'maildrop.cc', 'throwawaymail.com', 'fakeinbox.com', 'mintemail.com', 'mohmal.com', 'emailondeck.com']);
const KINDS: Readonly<Record<string, Kind>> = {
  // Money and tax.
  iban: { tight: true, form: /^[A-Z]{2}\d{2}[A-Z\d]{11,30}$/, check: ibanIsRight },
  card: { tight: true, form: /^(?:4\d{12}(?:\d{3}){0,2}|5[1-5]\d{14}|2[2-7]\d{14}|3[47]\d{13}|6\d{15,18}|3(?:0[0-5]|[68]\d)\d{11}|35\d{14}|9792\d{12})$/, check: luhn },
  isin: { tight: true, form: /^[A-Z]{2}[A-Z\d]{9}\d$/, check: isin },
  gstin: { tight: true, form: /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/, check: gstin },
  cnpj: { tight: true, form: /^\d{14}$/, check: cnpj }, cpf: { tight: true, form: /^\d{11}$/, check: cpf },
  aadhaar: { tight: true, form: /^[2-9]\d{11}$/, check: verhoeff },
  'vat number': { tight: true, form: (text) => new RegExp(`^${VAT[text.slice(0, 2)] ?? '(?!)'}$`).test(text.slice(2)) },
  pan: { tight: true, form: /^[A-Z]{3}[ABCFGHLJPT][A-Z]\d{4}[A-Z]$/ }, cnic: { form: /^\d{5}-\d{7}-\d$/ },
  'us routing number': { form: /^\d{9}$/, check: (text) => (3 * weighed(text, [1, 0, 0, 1, 0, 0, 1]) + 7 * weighed(text, [0, 1, 0, 0, 1, 0, 0, 1]) + weighed(text, [0, 0, 1, 0, 0, 1, 0, 0, 1])) % 10 === 0, weak: true },
  bic: { form: (text) => /^[A-Z]{4}[A-Z]{2}[A-Z\d]{2}(?:[A-Z\d]{3})?$/.test(text) && named('region', text.slice(4, 6)), weak: true },
  // Things.
  isbn: { tight: true, form: /^(?:\d{9}[\dX]|97[89]\d{10})$/, check: (text) => (text.length === 10 ? isbn10(text) : barcode(text)) },
  issn: { form: /^\d{4}-\d{3}[\dX]$/, check: (text) => issn(text.replace('-', '')) },
  barcode: { tight: true, form: /^(?:\d{8}|\d{12,14})$/, check: barcode }, imei: { tight: true, form: /^\d{15}$/, check: luhn },
  orcid: { form: /^(?:https:\/\/orcid\.org\/)?\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/, check: (text) => eleven(text.slice(-19).replace(/-/g, '')) },
  doi: { form: /^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:)?10\.\d{4,9}\/\S+$/i }, arxiv: { form: /^(?:arxiv:)?(?:\d{2}(?:0[1-9]|1[0-2])\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(?:v\d+)?$/i },
  // Computers.
  uuid: { form: /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i }, mac: { form: /^[\da-f]{2}([:-])(?:[\da-f]{2}\1){4}[\da-f]{2}$/i },
  ipv4: { form: ip4 }, ipv6: { form: ip6 }, 'private ip': { form: (text) => (ip4(text) ? /^(?:10|127|192\.168|169\.254|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./.test(text) : ip6(text) && /^(?:f[cd]|fe[89ab]|::1$)/i.test(text)) },
  email: { form: email }, 'throwaway email': { form: (text) => email(text) && THROWAWAY.has(text.slice(text.lastIndexOf('@') + 1).toLowerCase()) },
  web: { form: (text) => { try { const url = new URL(text); return /^https?:$/.test(url.protocol) && (domain(url.hostname) || ip4(url.hostname) || url.hostname === 'localhost'); } catch { return false; } } },
  domain: { form: domain }, mime: { form: /^(?:application|audio|font|image|message|model|multipart|text|video)\/[\w.+-]+(?:;.*)?$/i },
  sha256: { form: /^[\da-f]{64}$/i }, sha1: { form: /^[\da-f]{40}$/i }, md5: { form: /^[\da-f]{32}$/i },
  jwt: { form: (text) => { const [head = '', body = '', sign] = text.split('.'); if (sign === undefined || !/^[\w-]+$/.test(head + body)) return false; try { return typeof (parsed(atob(head.replace(/-/g, '+').replace(/_/g, '/'))) as { alg?: unknown } | undefined)?.alg === 'string'; } catch { return false; } } },
  ethereum: { form: /^0x[\da-f]{40}$/i }, bitcoin: { form: /^(?:bc1[02-9ac-hj-np-z]{11,71}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/ },
  geojson: { form: (text) => { const read = parsed(text) as { type?: unknown; features?: unknown; geometry?: unknown; coordinates?: unknown } | undefined; return Boolean(read && typeof read === 'object' && (read.type === 'FeatureCollection' ? Array.isArray(read.features) : read.type === 'Feature' ? 'geometry' in read : /^(?:Multi)?(?:Point|LineString|Polygon)$/.test(String(read.type)) && Array.isArray(read.coordinates))); } },
  json: { form: (text) => /^\s*[[{]/.test(text) && parsed(text) !== undefined }, colour: { form: /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i },
  version: { form: /^v?(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[\da-z.-]+)?(?:\+[\da-z.-]+)?$/i },
  base64: { form: (text) => text.length >= 8 && text.length % 4 === 0 && /^[A-Za-z\d+/]+={0,2}$/.test(text), weak: true }, slug: { form: /^[a-z\d]+(?:-[a-z\d]+)*$/, weak: true },
  'http status': { form: /^[1-5]\d\d$/, weak: true }, port: { form: (text) => /^\d{1,5}$/.test(text) && Number(text) > 0 && Number(text) < 65_536, weak: true },
  // The world.
  phone: { tight: true, form: /^\+[1-9]\d{6,14}$/ },
  'time zone': { form: (text) => { if (!/^(?:UTC|[A-Z][\w+-]+\/[\w+/-]+)$/.test(text)) return false; try { new Intl.DateTimeFormat('en', { timeZone: text }); return true; } catch { return false; } } },
  country: { form: (text) => { if (!/^[A-Z]{2}$/.test(text) || /^(?:EU|EZ|UN|ZZ|QO|XA|XB)$/.test(text)) return false; try { return new Intl.Locale(`und-${text}`).region === text && named('region', text); } catch { return false; } }, weak: true },
  currency: { form: (text) => /^[A-Z]{3}$/.test(text) && Intl.supportedValuesOf('currency').includes(text), weak: true },
  language: { form: (text) => /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|\d{3}))?$/.test(text) && named('language', text), weak: true },
  latitude: { form: (text) => /^-?\d{1,2}(?:\.\d+)?$/.test(text) && Math.abs(Number(text)) <= 90, weak: true }, longitude: { form: (text) => /^-?\d{1,3}(?:\.\d+)?$/.test(text) && Math.abs(Number(text)) <= 180, weak: true },
  geohash: { form: /^(?=.*\d)[\db-hjkmnp-z]{5,12}$/, weak: true }, roman: { form: /^(?=.)M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/, weak: true },
};
export const kindNames = Object.keys(KINDS);
const signs = (value: unknown, kind: Kind) => { const text = String(value ?? '').normalize('NFKC').trim(); return kind.tight ? text.replace(/[\s.\-/()]/g, '').toUpperCase() : text; };
/** checkKind('DE89 3704 …', 'iban') says whether it is written right, and if not whether its form or its check digit is wrong. */
export function checkKind(value: unknown, name: string): { ok: boolean; why?: string } {
  const kind = Object.hasOwn(KINDS, name) ? KINDS[name] : undefined;
  if (!kind) throw new Error(`“${name}” is not a known kind. There are: ${kindNames.join(', ')}.`);
  const text = signs(value, kind).slice(0, 100_000);
  if (!(typeof kind.form === 'function' ? kind.form(text) : kind.form.test(text))) return { ok: false, why: `this is not the form of ${/^[aeio]/.test(name) ? 'an' : 'a'} ${name}` };
  return !kind.check || kind.check(text) ? { ok: true } : { ok: false, why: 'the check digit does not fit, so a letter or digit is wrong' };
}
/** What a value may be, those with a right check digit first. Loose kinds are named only when nothing better fits. */
export function whatIs(value: unknown): Array<{ kind: string; sure: boolean }> {
  const found = kindNames.filter((name) => checkKind(value, name).ok).map((name) => ({ kind: name, sure: Boolean(KINDS[name]!.check), weak: KINDS[name]!.weak }));
  const firm = found.filter((one) => !one.weak);
  return (firm.length ? firm : found).map(({ kind, sure }) => ({ kind, sure })).sort((a, b) => Number(b.sure) - Number(a.sure));
}
