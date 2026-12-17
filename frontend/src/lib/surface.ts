// The answer renderer is shared with the browser extension, which has no website behind its relative addresses and no
// run frame. The extension's build defines the website's origin; on the website itself nothing is defined.
declare const __XROGA_WORKSPACE_ORIGIN__: string | undefined;

export const SITE_ORIGIN = typeof __XROGA_WORKSPACE_ORIGIN__ === 'string' ? __XROGA_WORKSPACE_ORIGIN__ : '';
export const IN_EXTENSION = SITE_ORIGIN !== '';
