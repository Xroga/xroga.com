/** Where a visit came from. Holds no identity; kept in this browser until the person signs in. */
export type FirstTouch = { referrer: string; utmSource: string; utmMedium: string; utmCampaign: string; landing: string };

export const FIRST_TOUCH_KEY = 'xroga-first-touch';

// A sign-in round trip is not where somebody came from.
const NOT_A_SOURCE = /(^|\.)(xroga\.com|supabase\.co|accounts\.google\.com|localhost)$/;

export function readTouch(href: string, referrer: string): FirstTouch {
  const url = new URL(href);
  let host = '';
  try { host = referrer ? new URL(referrer).hostname.replace(/^www\./, '').toLowerCase() : ''; } catch { host = ''; }
  if (host === url.hostname || NOT_A_SOURCE.test(host)) host = '';
  const tag = (name: string) => (url.searchParams.get(name) ?? '').slice(0, 120);
  return {
    referrer: host.slice(0, 120),
    utmSource: tag('utm_source'), utmMedium: tag('utm_medium'), utmCampaign: tag('utm_campaign'),
    // The path only: query strings can carry tokens and addresses.
    landing: url.pathname.slice(0, 200),
  };
}
