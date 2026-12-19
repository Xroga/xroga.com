/**
 * What this browser can do, asked once and used to choose how workers open. Desktop Chrome can make separate background windows; Firefox for Android,
 * Kiwi and other mobile browsers that run extensions have one window, so workers there open as tabs of it. Chrome for Android does not run extensions
 * at all, so nothing here makes it work; that needs a different, not-built route.
 */
export interface Platform {
  readonly mobile: boolean;
  /** Can the extension create its own background windows (one per worker group)? */
  readonly windows: boolean;
  /** Is the File System Access folder picker present? */
  readonly folderPicker: boolean;
}

export function detectPlatform(g: { navigator?: { userAgent?: string; userAgentData?: { mobile?: boolean } }; chrome?: { windows?: { create?: unknown } }; showDirectoryPicker?: unknown } = globalThis as never): Platform {
  const nav = g.navigator;
  const mobile = nav?.userAgentData?.mobile ?? /android|iphone|ipad|mobile/i.test(nav?.userAgent ?? '');
  return { mobile, windows: !mobile && typeof g.chrome?.windows?.create === 'function', folderPicker: typeof g.showDirectoryPicker === 'function' };
}
