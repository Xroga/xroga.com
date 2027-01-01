/**
 * What the reader's browser says about where they are. It is untrusted request data and only a hint for currency,
 * units and examples: it grants nothing, is not stored, and only a well-formed tag or real time zone is used.
 */
const languageTag = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/;
const zoneName = /^[A-Za-z]+(?:\/[A-Za-z0-9_+-]+){1,2}$/;

function realZone(value: unknown): string {
  if (typeof value !== 'string' || value.length > 64 || !zoneName.test(value)) return '';
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return value; } catch { return ''; }
}

/** The city named by the reader's time zone, used to find sellers near them. Empty when unknown. */
export function readerCity(reader: unknown): string {
  const zone = reader && typeof reader === 'object' ? realZone((reader as { timeZone?: unknown }).timeZone) : '';
  return zone && zone.includes('/') && !zone.startsWith('Etc/') ? zone.split('/').pop()!.replace(/_/g, ' ') : '';
}

const canonicalZone = (zone: string) => new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone;
let zoneCountries: Map<string, string> | undefined;

/** The country that uses the reader's time zone, from the runtime's own region data. Empty when unknown. */
export function readerCountry(reader: unknown): string {
  const zone = reader && typeof reader === 'object' ? realZone((reader as { timeZone?: unknown }).timeZone) : '';
  if (!zone) return '';
  if (!zoneCountries) {
    zoneCountries = new Map();
    const names = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
    const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
    for (const code of letters.flatMap(first => letters.map(second => first + second))) {
      const name = names.of(code);
      if (!name) continue;
      const region = new Intl.Locale('und-' + code) as Intl.Locale & { timeZones?: string[]; getTimeZones?: () => string[] };
      for (const used of region.getTimeZones?.() ?? region.timeZones ?? []) zoneCountries.set(canonicalZone(used), name);
    }
  }
  return zoneCountries.get(canonicalZone(zone)) ?? '';
}

/** Where the person most likely is, for choosing sellers, prices and places. Nobody has to say it. */
export function readerPlaceRule(reader: unknown): string {
  const country = readerCountry(reader);
  const city = readerCity(reader);
  return country && `The person is most likely in ${country}${city ? ` (device time zone city: ${city})` : ''}. Whatever they would buy, book, price, apply for or visit locally is searched and answered for ${country}: its own shops and sellers, its currency and availability there. A foreign shop or currency is used only when ${country} has none, and that is said. A place named in the request or the conversation always wins.`;
}

/** The date and clock where the person is, so that "today" and "tomorrow" are theirs and not the server's. */
export function readerNow(reader: unknown, now: Date = new Date()): string {
  const zone = reader && typeof reader === 'object' ? realZone((reader as { timeZone?: unknown }).timeZone) : '';
  if (!zone) return '';
  const local = new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
  return `For this person it is now ${local} (${zone}). Use this date and clock, not any other, for today, tomorrow, deadlines and every time or date you state to them.`;
}

export function readerInstruction(reader: unknown, now: Date = new Date()): string {
  if (!reader || typeof reader !== 'object') return '';
  const { language, timeZone } = reader as { language?: unknown; timeZone?: unknown };
  const tag = typeof language === 'string' && language.length <= 35 && languageTag.test(language) ? language : '';
  const zone = realZone(timeZone);
  const facts = [tag && 'language ' + tag, zone && 'time zone ' + zone].filter(Boolean).join(' and ');
  const place = readerPlaceRule(reader);
  const connected = String((reader as { devices?: unknown }).devices ?? '').split(' ').filter(item => item === 'computer' || item === 'browser');
  const devices = connected.length ? `Their ${connected.join(' and ')} ${connected.length > 1 ? 'are' : 'is'} connected to Xroga right now, so never ask them to connect ${connected.length > 1 ? 'them' : 'it'}. This reply cannot use ${connected.length > 1 ? 'them' : 'it'}: when a correct answer needs anything read or done there, reply with exactly [[use-device]] and nothing else, and Xroga carries it out. ` : '';
  return devices + (facts && `${zone ? readerNow(reader, now) + ' ' : ''}${place ? place + ' ' : ''}The reader's browser reports ${facts}. When the request and the conversation do not say otherwise, use this to choose the local currency, units, date style, places and examples. The language of the request and any place the reader names always come first. Never mention these browser settings.`);
}
