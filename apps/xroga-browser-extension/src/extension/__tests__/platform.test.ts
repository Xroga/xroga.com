import { describe, expect, it } from 'vitest';
import { detectPlatform } from '../platform';

describe('platform', () => {
  it('desktop Chrome can make windows and pick folders', () => {
    expect(detectPlatform({ navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/130', userAgentData: { mobile: false } }, chrome: { windows: { create() {} } }, showDirectoryPicker() {} }))
      .toEqual({ mobile: false, windows: true, folderPicker: true });
  });
  it('an Android browser gets tabs, not windows, and no folder picker', () => {
    expect(detectPlatform({ navigator: { userAgent: 'Mozilla/5.0 (Android 14; Mobile; rv:130.0) Gecko/130.0 Firefox/130.0' }, chrome: { windows: { create() {} } } }))
      .toEqual({ mobile: true, windows: false, folderPicker: false });
  });
  it('a browser without a windows API uses tabs', () => {
    expect(detectPlatform({ navigator: { userAgent: 'x', userAgentData: { mobile: false } }, chrome: {} }).windows).toBe(false);
  });
});
