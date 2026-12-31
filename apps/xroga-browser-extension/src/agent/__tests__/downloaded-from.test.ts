import { describe, expect, it, vi } from 'vitest';
import { downloadedFrom } from '@src/extension/downloaded-from';

describe('a download asked for by a file path', () => {
  it('is read from the address it came from', async () => {
    vi.stubGlobal('chrome', { downloads: { search: async () => [{ filename: 'C:\\Users\\me\\Downloads\\a b.txt', url: 'https://x.test/a', finalUrl: 'https://x.test/final' }] } });
    expect(await downloadedFrom('file:///C:/Users/User/Downloads/a%20b.txt')).toBe('https://x.test/final');
    expect(await downloadedFrom('file:///C:/other.txt')).toBeUndefined();
    vi.unstubAllGlobals();
  });
});
