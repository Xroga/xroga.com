// The extension's Chrome permissions, for the build config, the worker, the pages and the checks.
//
// Four permissions are optional in the product: each adds an install warning the old Nanobrowser did not have, and
// Chrome turns an extension off after an update that adds a warning until the user accepts it. Each feature that uses
// one works with less until the user allows it with a click. The autorun build keeps the four required, so the checks
// that save files or group tabs run without a click.

/** Tab group titles and colours, notifications, saving files, and Open on a saved file. */
export const OPTIONAL_PERMISSIONS = [
  'tabGroups',
  'notifications',
  'downloads',
  'downloads.open',
] as const satisfies readonly chrome.runtime.ManifestOptionalPermission[];

export type OptionalPermission = (typeof OPTIONAL_PERMISSIONS)[number];

/** Xroga's own two, for the browser_data tool: the person's history and bookmarks, each allowed with a click (a switch in Settings, Browser features). */
export const XROGA_DATA_PERMISSIONS = ['history', 'bookmarks'] as const satisfies readonly chrome.runtime.ManifestOptionalPermission[];

/** Always required. None of them adds a warning the old version did not have. */
export const REQUIRED_PERMISSIONS = [
  'debugger',
  'tabs',
  'sidePanel',
  'storage',
  'webNavigation',
  'unlimitedStorage',
  'alarms',
  // Keeps the computer from dozing off while a task runs, so a long job is not frozen halfway. No install warning.
  'power',
  'offscreen',
  'contextMenus',
  'scripting',
  // Location switching (extension/locations.ts). Chrome does not let `proxy` be optional; site access already covers the warning these would add.
  'proxy',
  'webRequest',
  'webRequestAuthProvider',
] as const satisfies readonly chrome.runtime.ManifestPermission[];

export interface PermissionLists {
  permissions: chrome.runtime.ManifestPermission[];
  optional_permissions: chrome.runtime.ManifestOptionalPermission[];
}

/** The manifest's two lists: the product asks for the four when the user allows them, the autorun build at install. */
export function permissionLists(build: 'product' | 'autorun' | 'xroga'): PermissionLists {
  if (build === 'xroga') {
    return {
      permissions: [...REQUIRED_PERMISSIONS, 'tabGroups', 'downloads'],
      optional_permissions: ['notifications', 'downloads.open', ...XROGA_DATA_PERMISSIONS],
    };
  }
  return build === 'product'
    ? { permissions: [...REQUIRED_PERMISSIONS], optional_permissions: [...OPTIONAL_PERMISSIONS] }
    : { permissions: [...REQUIRED_PERMISSIONS, ...OPTIONAL_PERMISSIONS, ...XROGA_DATA_PERMISSIONS], optional_permissions: [] };
}
