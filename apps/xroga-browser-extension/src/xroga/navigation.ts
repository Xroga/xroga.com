import { isPrivateHost } from '@src/browser-control/core/url-policy';

export const SEARCH_HOME = 'https://www.google.com/';

/** The address a task starts on: any web page, on any site, port or network; words that are no address become a search. */
export function browserTarget(input: string): string | undefined {
  const value = input.trim();
  if (!value) return;
  try {
    const target = /^https?:/i.test(value) || /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(value)
      ? new URL(value)
      : /^(?:[^/\s]+\.[^/\s]+|localhost(?::\d+)?)(?:\/[^\s]*)?$/i.test(value)
        ? new URL(`${/^localhost\b/i.test(value) ? 'http' : 'https'}://${value}`)
        : new URL(`${SEARCH_HOME}search?q=${encodeURIComponent(value)}`);
    return /^https?:$/.test(target.protocol) ? target.href : undefined;
  } catch {
    return;
  }
}

/** The site a task is recorded under. The server takes public https names only, so a page of the person's own network is recorded as a search page and its
 * name stays on this computer; the tab itself opens the real address. */
export function recordedSite(url: string): string {
  const host = new URL(url).hostname.replace(/\.$/, '');
  return isPrivateHost(host) || /\.(?:test|invalid)$/i.test(host) ? new URL(SEARCH_HOME).origin : `https://${host}`;
}
