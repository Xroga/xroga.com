// What each `diagnostics` kind answers, in one place: the tool schema's description for the model and the capability router (src/agent/capability-router.ts) both read it, so the
// words a request is matched against are the words the model is shown.
export const DIAGNOSTIC_KINDS: Record<string, string> = {
  tracking: 'the analytics and advertising pixels the page fired (Google Analytics 4, Google Ads, Meta, TikTok, LinkedIn, Pinterest) with problems: not delivered, fired twice, no page view, a purchase without value or currency',
  trace: 'one block per page the tab loaded, with its requests, failures and console problems, so you see which page caused an error',
  stack: 'what this page is built with (framework, platform or builder, UI library) and how that changes the way to work with it',
  places: 'every business in the Google Maps result batches this tab downloaded (name, category, address, phone, website, rating, hours, coordinates), clean, deduplicated',
  fetch: 'GET urlPattern with the signed-in session, secrets hidden',
  request: 'newest request whose address contains urlPattern, with headers and body',
  endpoints: 'API calls the page made',
  cookies: 'cookie names and flags, never values, with the ones that look wrong',
  storage: 'localStorage and sessionStorage key names and sizes',
  issues: 'problems the browser itself reports',
  weight: 'biggest and slowest requests',
  network: 'requests with status, failures and redirects',
  console: 'console errors and warnings',
};

/** The enum description the model sees for `kind`. */
export function diagnosticKindsDescription(): string {
  return Object.entries(DIAGNOSTIC_KINDS)
    .map(([kind, text]) => `${kind}: ${text}`)
    .join('. ');
}
