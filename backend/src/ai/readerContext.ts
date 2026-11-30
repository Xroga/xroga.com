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

export function readerInstruction(reader: unknown): string {
  if (!reader || typeof reader !== 'object') return '';
  const { language, timeZone } = reader as { language?: unknown; timeZone?: unknown };
  const tag = typeof language === 'string' && language.length <= 35 && languageTag.test(language) ? language : '';
  const zone = realZone(timeZone);
  const facts = [tag && 'language ' + tag, zone && 'time zone ' + zone].filter(Boolean).join(' and ');
  return facts && `The reader's browser reports ${facts}. When the request and the conversation do not say otherwise, use this to choose the local currency, units, date style, places and examples. The language of the request and any place the reader names always come first. Never mention these browser settings.`;
}
