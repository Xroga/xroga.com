// When a command was given and when it ended: the date and the time, on the clock and in the time zone of the computer it is read on.
import type { Language } from '@src/ui/i18n';

export function messageTime(at: number, language: Language): string {
  return new Intl.DateTimeFormat(language.replace('_', '-'), { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(at);
}

/** The tooltip: the same with the time zone named. */
export function messageTimeFull(at: number, language: Language): string {
  return new Intl.DateTimeFormat(language.replace('_', '-'), { dateStyle: 'full', timeStyle: 'long' }).format(at);
}
